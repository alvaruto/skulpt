import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';

import { db } from '@/db';
import { exerciseSet } from '@/db/schema/exercise';
import { workout, workoutExercise } from '@/db/schema/workout';
import { rpeToRir } from '@/helpers/rir';
import { convertWeight } from '@/helpers/units';
import { isWeightLockedType } from '@/helpers/weight-lock';
import { toMilli } from '@/progression/loads';
import type { SessionLog } from '@/progression/types';

type WeightUnit = 'kg' | 'lb';

export interface HistoryRow {
    workoutExerciseId: string;
    exerciseId: string;
    date: Date;
    prescribedSets: number | null;
    prescribedLoad: number | null;
    rebaseConfirmed: boolean | null;
}

export interface HistorySetRow {
    workoutExerciseId: string;
    type: string;
    weight: number | null;
    weightUnits: WeightUnit | null;
    reps: number | null;
    rpe: number | null;
}

/**
 * Turns one exercise's completed workouts into engine sessions. Only working and failure sets
 * count (warm-ups and drop sets are ignored), with weights in the exercise's unit.
 *
 * A session the engine didn't prescribe (`prescribedLoad` null: workouts from before the
 * engine, imports, cold starts) counts as confirmed: there was no plan to deviate from.
 */
export const toSessionLogs = (
    rows: HistoryRow[],
    sets: HistorySetRow[],
    unit: WeightUnit,
): SessionLog[] => {
    const byWorkoutExercise = new Map<string, HistorySetRow[]>();
    for (const set of sets) {
        if (!isWeightLockedType(set.type)) continue;
        const list = byWorkoutExercise.get(set.workoutExerciseId) ?? [];
        list.push(set);
        byWorkoutExercise.set(set.workoutExerciseId, list);
    }

    return rows
        .map((row) => ({
            date: row.date,
            prescribedSets: row.prescribedSets,
            rebaseConfirmed: row.rebaseConfirmed === true || row.prescribedLoad == null,
            sets: (byWorkoutExercise.get(row.workoutExerciseId) ?? []).map((set) => ({
                weightMilli:
                    set.weight == null
                        ? null
                        : toMilli(convertWeight(set.weight, set.weightUnits ?? unit, unit)),
                reps: set.reps,
                rir: rpeToRir(set.rpe),
            })),
        }))
        .filter((session) => session.sets.length > 0)
        .sort((a, b) => a.date.getTime() - b.date.getTime());
};

/** Completed workouts of the given exercises, with their completed sets in order. */
export const getProgressionHistoryRows = async (
    exerciseIds: string[],
): Promise<{ rows: HistoryRow[]; sets: HistorySetRow[] }> => {
    if (exerciseIds.length === 0) return { rows: [], sets: [] };

    const completedOf = and(
        inArray(workoutExercise.exerciseId, exerciseIds),
        eq(workout.status, 'completed'),
        isNotNull(workout.completedAt),
    );

    const found = await db
        .select({
            workoutExerciseId: workoutExercise.id,
            exerciseId: workoutExercise.exerciseId,
            startedAt: workout.startedAt,
            completedAt: workout.completedAt,
            prescribedSets: workoutExercise.prescribedSets,
            prescribedLoad: workoutExercise.prescribedLoad,
            rebaseConfirmed: workoutExercise.rebaseConfirmed,
        })
        .from(workoutExercise)
        .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
        .where(completedOf);

    const rows: HistoryRow[] = found.map((row) => ({
        workoutExerciseId: row.workoutExerciseId,
        exerciseId: row.exerciseId,
        date: (row.startedAt ?? row.completedAt)!,
        prescribedSets: row.prescribedSets,
        prescribedLoad: row.prescribedLoad,
        rebaseConfirmed: row.rebaseConfirmed,
    }));
    if (rows.length === 0) return { rows, sets: [] };

    // Same filter as a join, not a list of ids: a long history would exceed SQLite's variable limit.
    const sets = await db
        .select({
            workoutExerciseId: exerciseSet.workoutExerciseId,
            type: exerciseSet.type,
            weight: exerciseSet.weight,
            weightUnits: exerciseSet.weightUnits,
            reps: exerciseSet.reps,
            rpe: exerciseSet.rpe,
        })
        .from(exerciseSet)
        .innerJoin(workoutExercise, eq(exerciseSet.workoutExerciseId, workoutExercise.id))
        .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
        .where(and(completedOf, isNotNull(exerciseSet.completedAt)))
        .orderBy(asc(exerciseSet.workoutExerciseId), asc(exerciseSet.order));

    return { rows, sets };
};
