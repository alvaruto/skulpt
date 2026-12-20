import { eq, inArray } from 'drizzle-orm';

import { db } from '@/db';
import { exercise, type ExerciseSelect } from '@/db/schema/exercise';
import type { ExerciseProgressionSelect } from '@/db/schema/progression';
import {
    workoutExercise as workoutExerciseTable,
    type WorkoutExerciseInsert,
    type WorkoutExerciseSelect,
} from '@/db/schema/workout';
import { getExerciseProgression, getExerciseProgressions } from '@/crud/progression';
import {
    getProgressionHistoryRows,
    toSessionLogs,
    type HistoryRow,
    type HistorySetRow,
} from '@/crud/progression/history';
import { isWeightLockedType } from '@/helpers/weight-lock';
import type { ProgressionConfig } from '@/progression/defaults';
import {
    resolveProgressionConfig,
    type ExerciseClassSource,
    type ResolvableExercise,
} from '@/progression/exercise-class';
import { fromMilli, toMilli } from '@/progression/loads';
import { prescribe } from '@/progression/replay';
import type { Flag, Reason } from '@/progression/types';

export type ProgressionExercise = ResolvableExercise & Pick<ExerciseSelect, 'weightUnits'>;

/** Today's prescription for one exercise, loads in the exercise's unit. */
export interface ExercisePrescription {
    exerciseId: string;
    config: ProgressionConfig & { classSource: ExerciseClassSource };
    /** null = no weight known yet (first time): the user picks one. */
    load: number | null;
    repTarget: number;
    targetRir: number;
    reason: Reason;
    flags: Flag[];
    /** Working sets when no routine says how many: last session's count, else the config's. */
    defaultSets: number;
}

/**
 * Pure part of getPrescriptions: exercises the engine can't manage (no weight tracked and no
 * class chosen) are left out, and keep the app's usual behaviour.
 */
export const computePrescriptions = (
    exercises: ProgressionExercise[],
    progressions: Map<string, ExerciseProgressionSelect>,
    history: { rows: HistoryRow[]; sets: HistorySetRow[] },
    today: Date,
): Map<string, ExercisePrescription> => {
    const result = new Map<string, ExercisePrescription>();

    for (const ex of exercises) {
        const config = resolveProgressionConfig(ex, progressions.get(ex.id));
        if (!config) continue;
        const unit = ex.weightUnits ?? 'kg';
        const rows = history.rows.filter((row) => row.exerciseId === ex.id);
        const ids = new Set(rows.map((row) => row.workoutExerciseId));
        const sessions = toSessionLogs(
            rows,
            history.sets.filter((set) => ids.has(set.workoutExerciseId)),
            unit,
        );
        const p = prescribe(sessions, config, today);
        const last = sessions[sessions.length - 1];

        result.set(ex.id, {
            exerciseId: ex.id,
            config,
            load: p.loadMilli == null ? null : fromMilli(p.loadMilli),
            repTarget: p.repTarget,
            targetRir: p.targetRir,
            reason: p.reason,
            flags: p.flags,
            defaultSets: last ? (last.prescribedSets ?? last.sets.length) : config.sets,
        });
    }

    return result;
};

export const getPrescriptions = async (
    exerciseIds: string[],
    today: Date = new Date(),
): Promise<Map<string, ExercisePrescription>> => {
    const ids = Array.from(new Set(exerciseIds));
    if (ids.length === 0) return new Map();

    const [exercises, progressions, history] = await Promise.all([
        db
            .select({
                id: exercise.id,
                name: exercise.name,
                equipment: exercise.equipment,
                primaryMuscleGroups: exercise.primaryMuscleGroups,
                tracking: exercise.tracking,
                weightUnits: exercise.weightUnits,
            })
            .from(exercise)
            .where(inArray(exercise.id, ids)),
        getExerciseProgressions(ids),
        getProgressionHistoryRows(ids),
    ]);

    return computePrescriptions(exercises, progressions, history, today);
};

export const getPrescription = async (
    exerciseId: string,
    today: Date = new Date(),
): Promise<ExercisePrescription | null> =>
    (await getPrescriptions([exerciseId], today)).get(exerciseId) ?? null;

/** What a workout exercise stores of its prescription (SPEC D11). */
export const prescriptionFields = (
    p: ExercisePrescription,
    prescribedSets: number,
): Pick<
    WorkoutExerciseInsert,
    | 'repMin'
    | 'repMax'
    | 'rirMin'
    | 'rirMax'
    | 'prescribedSets'
    | 'prescribedLoad'
    | 'progressionReason'
    | 'rebaseConfirmed'
> => ({
    repMin: p.repTarget,
    repMax: p.repTarget,
    rirMin: p.targetRir,
    rirMax: p.targetRir,
    prescribedSets,
    prescribedLoad: p.load,
    progressionReason: p.reason,
    rebaseConfirmed: false,
});

/** Weight a new set starts with: the prescribed load on working sets, nothing on the others. */
export const prescribedSetWeight = (p: ExercisePrescription, type: string | null | undefined) =>
    isWeightLockedType(type ?? 'working') ? p.load : null;

/**
 * SPEC §6.1, live: the weight of a working set is far enough from the prescription that the
 * user must confirm it as the new working weight. Returns the planned load when so.
 */
export const needsRebaseConfirmation = (
    weight: number | null,
    workoutExercise: Pick<WorkoutExerciseSelect, 'prescribedLoad' | 'rebaseConfirmed'>,
    rebaseConfirmPct: number,
): boolean => {
    const planned = workoutExercise.prescribedLoad;
    if (planned == null || workoutExercise.rebaseConfirmed || weight == null) return false;
    const plannedMilli = toMilli(planned);
    if (plannedMilli === 0) return toMilli(weight) !== 0;
    return Math.abs(toMilli(weight) - plannedMilli) / plannedMilli > rebaseConfirmPct;
};

export interface RebaseQuestion {
    logged: number;
    planned: number;
    unit: 'kg' | 'lb';
}

/**
 * Before a working set is completed: should the user confirm its weight as the new working
 * weight (SPEC §6.1)? Reads the workout exercise fresh, so a confirmation just given counts.
 */
export const getRebaseQuestion = async (
    workoutExerciseId: string,
    exercise: ProgressionExercise,
    setType: string | null | undefined,
    weight: number | null | undefined,
): Promise<RebaseQuestion | null> => {
    if (weight == null || !isWeightLockedType(setType ?? 'working')) return null;
    const [row] = await db
        .select({
            prescribedLoad: workoutExerciseTable.prescribedLoad,
            rebaseConfirmed: workoutExerciseTable.rebaseConfirmed,
        })
        .from(workoutExerciseTable)
        .where(eq(workoutExerciseTable.id, workoutExerciseId))
        .limit(1);
    if (!row || row.prescribedLoad == null || row.rebaseConfirmed) return null;

    const config = resolveProgressionConfig(exercise, await getExerciseProgression(exercise.id));
    if (!config || !needsRebaseConfirmation(weight, row, config.rebaseConfirmPct)) return null;
    return { logged: weight, planned: row.prescribedLoad, unit: exercise.weightUnits ?? 'kg' };
};
