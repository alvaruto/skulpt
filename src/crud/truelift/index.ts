/**
 * Import a TrueLift backup: finished workouts, body weight and the current plan as routines.
 * Importing again only adds what is missing. Imported rows get ids starting with "tl".
 */
import { dbConnection } from '@/db';
import { nanoid } from '@/helpers/nanoid';
import { rirToRpe } from '@/helpers/rir';
import {
    musclesForGroup,
    normalizeExerciseName,
    parseTrueLiftBackup,
    TRUELIFT_CATALOG_IDS,
} from '@/helpers/truelift';

import { RoutineExerciseDraft, saveRoutine } from '../routine';
import { getCurrentUser } from '../user';

const PREFIX = 'tl';

export interface TrueLiftImportReport {
    workouts: number;
    skipped: number;
    sets: number;
    measurements: number;
    routines: number;
    exercisesCreated: number;
    exercisesReused: number;
}

interface CatalogRow {
    category: string;
    equipment: string | null;
    primary_muscle_groups: string | null;
    secondary_muscle_groups: string | null;
    instructions: string | null;
    image_uri: string | null;
}

const newId = () => PREFIX + nanoid(21 - PREFIX.length);

const insert = (table: string, values: Record<string, string | number | null>) => {
    const columns = Object.keys(values);
    return dbConnection.runAsync(
        `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns
            .map(() => '?')
            .join(', ')})`,
        Object.values(values),
    );
};

export const importTrueLiftBackup = async (content: string): Promise<TrueLiftImportReport> => {
    const backup = parseTrueLiftBackup(content);
    const user = await getCurrentUser();
    if (!user?.id) throw new Error('Current user not found');

    const report: TrueLiftImportReport = {
        workouts: 0,
        skipped: 0,
        sets: 0,
        measurements: 0,
        routines: 0,
        exercisesCreated: 0,
        exercisesReused: 0,
    };

    const exerciseRows = await dbConnection.getAllAsync<{ id: string; name: string }>(
        // The user's own exercises win over built-in ones with the same name.
        `SELECT id, name FROM "exercise" ORDER BY CASE source WHEN 'user' THEN 1 ELSE 0 END`,
    );
    const exercises = new Map(exerciseRows.map((e) => [normalizeExerciseName(e.name), e.id]));
    const preexisting = new Set(exercises.keys());
    const reused = new Set<string>();

    const existingWorkouts = new Set(
        (
            await dbConnection.getAllAsync<{ name: string; completed_at: number | null }>(
                'SELECT name, completed_at FROM "workout"',
            )
        ).map((w) => `${w.name}|${w.completed_at}`),
    );
    const existingWeighIns = new Set(
        (
            await dbConnection.getAllAsync<{ external_id: string }>(
                `SELECT external_id FROM "measurement"
                 WHERE user_id = ? AND metric = 'body_weight' AND external_id LIKE 'truelift:%'`,
                [user.id],
            )
        ).map((m) => m.external_id),
    );
    const existingRoutines = new Set(
        (await dbConnection.getAllAsync<{ name: string }>('SELECT name FROM "routine"')).map(
            (r) => r.name,
        ),
    );
    const newRoutines = backup.routines.filter((r) => !existingRoutines.has(r.name));

    const exerciseId = async (name: string, createdAt: number) => {
        const key = normalizeExerciseName(name);
        const known = exercises.get(key);
        if (known) {
            if (preexisting.has(key)) reused.add(key);
            return known;
        }

        const catalogId = TRUELIFT_CATALOG_IDS[key];
        const source = catalogId
            ? await dbConnection.getFirstAsync<CatalogRow>(
                  `SELECT category, equipment, primary_muscle_groups, secondary_muscle_groups,
                          instructions, image_uri
                   FROM "exercise" WHERE id = ?`,
                  [catalogId],
              )
            : null;
        const groupMuscles = musclesForGroup(backup.groups.get(key));
        const id = newId();
        await insert('exercise', {
            id,
            name,
            category: source?.category ?? 'strength',
            // Always with weight: pull-ups and dips can take added weight.
            tracking: JSON.stringify(['weight', 'reps']),
            weight_units: 'kg',
            weight_assisted: 0,
            weight_double_in_stats: 0,
            source: 'user',
            equipment: source?.equipment ?? null,
            primary_muscle_groups:
                source?.primary_muscle_groups ??
                (groupMuscles ? JSON.stringify(groupMuscles) : null),
            secondary_muscle_groups: source?.secondary_muscle_groups ?? null,
            instructions: source?.instructions ?? null,
            image_uri: source?.image_uri ?? null,
            user_id: user.id,
            created_at: createdAt,
            updated_at: createdAt,
        });
        exercises.set(key, id);
        report.exercisesCreated++;
        return id;
    };

    await dbConnection.withTransactionAsync(async () => {
        for (const workout of backup.workouts) {
            const started = workout.start.getTime();
            const ended = workout.end.getTime();
            const key = `${workout.name}|${ended}`;
            if (existingWorkouts.has(key)) {
                report.skipped++;
                continue;
            }

            const workoutId = newId();
            await insert('workout', {
                id: workoutId,
                name: workout.name,
                status: 'completed',
                start_at: started,
                started_at: started,
                completed_at: ended,
                duration: Math.round((ended - started) / 1000),
                user_id: user.id,
                created_at: started,
                updated_at: ended,
            });

            // TrueLift has no per-set timestamps: spread the sets evenly over the workout.
            const totalSets = workout.exercises.reduce((sum, e) => sum + e.sets.length, 0);
            let setCounter = 0;

            for (const [order, entry] of workout.exercises.entries()) {
                const groupId = newId();
                await insert('workout_group', {
                    id: groupId,
                    workout_id: workoutId,
                    type: 'single',
                    order,
                    notes: null,
                    created_at: started,
                    updated_at: started,
                });
                const workoutExerciseId = newId();
                await insert('workout_exercise', {
                    id: workoutExerciseId,
                    workout_id: workoutId,
                    exercise_id: await exerciseId(entry.name, started),
                    group_id: groupId,
                    order_in_group: 0,
                    rep_min: entry.reps.min,
                    rep_max: entry.reps.max,
                    rir_min: entry.rir.min,
                    rir_max: entry.rir.max,
                    notes: entry.note,
                    created_at: started,
                    updated_at: started,
                });

                for (const [setOrder, set] of entry.sets.entries()) {
                    setCounter++;
                    const done =
                        started + Math.floor(((ended - started) * setCounter) / (totalSets + 1));
                    await insert('exercise_set', {
                        id: newId(),
                        workout_exercise_id: workoutExerciseId,
                        order: setOrder,
                        type: 'working',
                        weight: set.weight,
                        weight_units: set.weight !== null ? 'kg' : null,
                        reps: set.reps,
                        rpe: rirToRpe(set.rir),
                        started_at: done,
                        completed_at: done,
                        created_at: started,
                        updated_at: started,
                    });
                    report.sets++;
                }
            }

            existingWorkouts.add(key);
            report.workouts++;
        }

        const now = Date.now();
        for (const weighIn of backup.weighIns) {
            const externalId = `truelift:${weighIn.day}`;
            if (existingWeighIns.has(externalId)) continue;
            await insert('measurement', {
                id: newId(),
                user_id: user.id,
                metric: 'body_weight',
                value: weighIn.kg,
                unit: 'kg',
                recorded_at: weighIn.recordedAt.getTime(),
                source: 'manual',
                source_platform: null,
                external_id: externalId,
                created_at: now,
                updated_at: now,
            });
            report.measurements++;
        }

        // Planned exercises that were never done still need to exist for the routines.
        for (const routine of newRoutines) {
            for (const planned of routine.exercises) await exerciseId(planned.name, now);
        }
    });

    // saveRoutine opens its own transaction, so routines come after the main one.
    for (const routine of newRoutines) {
        const drafts: RoutineExerciseDraft[] = routine.exercises.map((planned) => ({
            key: nanoid(),
            exerciseId: exercises.get(normalizeExerciseName(planned.name))!,
            restTime: planned.restTime,
            repMin: planned.reps.min,
            repMax: planned.reps.max,
            rirMin: planned.rir.min,
            rirMax: planned.rir.max,
            // No weight: last time's weight shows instead.
            sets: Array.from({ length: planned.sets }, () => ({
                key: nanoid(),
                type: 'working' as const,
                weight: null,
                reps: null,
                time: null,
                distance: null,
            })),
        }));
        await saveRoutine(null, routine.name, drafts);
        report.routines++;
    }

    report.exercisesReused = reused.size;
    return report;
};
