import { ExerciseSelect, ExerciseSetSelect, WorkoutExerciseSelect } from '@/db/schema';
import type { KeypadField, KeypadTarget } from '@/stores/keypad';

import { rirFallback, rirToRpe, rpeToRir } from './rir';
import { isWarmupSetType } from './set-type';
import { getWeightCell } from './weight-lock';

export type SetField = 'weight' | 'reps' | 'time' | 'distance' | 'rir';

type PreviousSets = { weight: number | null; reps: number | null }[] | null | undefined;

const getTracking = (exercise: Pick<ExerciseSelect, 'tracking'> | null | undefined): string[] =>
    Array.isArray(exercise?.tracking) ? exercise!.tracking : [];

/** Columns of the sets table. RIR comes last, for exercises counted in reps. */
export const getSetFields = (
    exercise: Pick<ExerciseSelect, 'tracking'> | null | undefined,
): SetField[] => {
    const fields = getTracking(exercise).filter((f): f is SetField =>
        ['weight', 'reps', 'time', 'distance'].includes(f),
    );
    return fields.includes('reps') ? [...fields, 'rir'] : fields;
};

/** Number pad fields of an exercise, in the order the → key walks through them. */
export const getKeypadFields = (
    exercise: Pick<ExerciseSelect, 'tracking'> | null | undefined,
    sets: ExerciseSetSelect[],
    lockActive: boolean,
): KeypadTarget[] => {
    const fields = getSetFields(exercise).filter(
        (f): f is KeypadField => f === 'weight' || f === 'reps' || f === 'rir',
    );
    return sets.flatMap((set, index) =>
        fields
            .filter((field) => {
                if (field === 'rir') return !isWarmupSetType(set.type);
                if (field === 'weight')
                    return !getWeightCell(sets, index, null, lockActive).readOnly;
                return true;
            })
            .map((field) => ({ setId: set.id, field })),
    );
};

export const getKeypadSetValue = (
    set: Pick<ExerciseSetSelect, 'weight' | 'reps' | 'rpe'>,
    field: KeypadField,
): number | null => (field === 'rir' ? rpeToRir(set.rpe) : set[field]);

export const getKeypadSetUpdates = (
    field: KeypadField,
    value: number | null,
): Partial<ExerciseSetSelect> => (field === 'rir' ? { rpe: rirToRpe(value) } : { [field]: value });

/** RPE to store when a set is completed: its own, else the target, or null to leave it blank. */
export const getCompletionRpe = (
    set: Pick<ExerciseSetSelect, 'type' | 'rpe'>,
    tracking: unknown,
    target: Pick<WorkoutExerciseSelect, 'rirMin' | 'rirMax'>,
): number | null => {
    if (set.rpe != null) return set.rpe;
    if (isWarmupSetType(set.type)) return null;
    if (!Array.isArray(tracking) || !tracking.includes('reps')) return null;
    return rirToRpe(rirFallback(target.rirMin, target.rirMax));
};

/**
 * Values saved when a set is checked. Fields left empty take what was shown in grey: last time's
 * value or the top of the rep range. `typed` is the field being edited, as typed (it may not be
 * stored yet). An empty RIR gets its target in `updateExerciseSet`, which every path goes through.
 */
export const getCompletionUpdates = ({
    setId,
    sets,
    previousSets,
    typed,
    exercise,
    repsFallback,
}: {
    setId: string;
    /** All sets of the exercise, in order, freshly read from the database. */
    sets: ExerciseSetSelect[];
    previousSets: PreviousSets;
    typed?: { field: KeypadField; value: number | null };
    exercise: Pick<ExerciseSelect, 'tracking'>;
    /** Top of the rep range, if any (`repRangeFallback`). */
    repsFallback: number | null;
}): Partial<ExerciseSetSelect> => {
    const tracking = getTracking(exercise);
    const index = sets.findIndex((s) => s.id === setId);
    const cell = getWeightCell(sets, index, previousSets, true);
    const typedValue = (field: KeypadField) => (typed?.field === field ? typed.value : null);

    const updates: Partial<ExerciseSetSelect> = {};
    if (tracking.includes('weight')) {
        updates.weight = typedValue('weight') ?? cell.value ?? cell.placeholder;
    }
    if (tracking.includes('reps')) {
        updates.reps =
            typedValue('reps') ??
            sets[index]?.reps ??
            repsFallback ??
            previousSets?.[index]?.reps ??
            null;
        if (typed?.field === 'rir') {
            updates.rpe = rirToRpe(typed.value);
        }
    }
    return updates;
};
