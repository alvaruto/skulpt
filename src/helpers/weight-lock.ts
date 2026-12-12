import { normalizeSetType } from './set-type';

/**
 * Locked weight: in a running workout, all working and failure sets of an exercise share one
 * weight, edited on the first of them (the "leader"). Warm-ups and drop sets keep their own.
 */
type LockableSet = { type?: string | null; weight: number | null };

export const isWeightLockedType = (type: unknown): boolean => {
    const normalized = normalizeSetType(type);
    return normalized === 'working' || normalized === 'failure';
};

/** Index of the set whose weight drives the others, -1 without any. `sets` must be in order. */
export const getWeightLeaderIndex = (sets: LockableSet[]): number =>
    sets.findIndex((set) => isWeightLockedType(set.type));

/** The shared weight: the leader's, or the first one known while the leader has none. */
export const getLockedWeight = (sets: LockableSet[]): number | null =>
    sets.find((set) => isWeightLockedType(set.type) && set.weight != null)?.weight ?? null;

/** Gives every locked set the shared weight (used when sets are created together). */
export const lockSetWeights = <T extends LockableSet>(sets: T[]): T[] => {
    const weight = getLockedWeight(sets);
    if (weight == null) return sets;
    return sets.map((set) =>
        isWeightLockedType(set.type) && set.weight !== weight ? { ...set, weight } : set,
    );
};

export type WeightCell = {
    /** True for locked sets after the leader: the weight is shown but edited on the leader. */
    readOnly: boolean;
    value: number | null;
    /** Last time's weight, shown in grey while there is no value. */
    placeholder: number | null;
};

export const getWeightCell = (
    sets: LockableSet[],
    index: number,
    previousSets: { weight: number | null }[] | null | undefined,
    lockActive: boolean,
): WeightCell => {
    const set = sets[index];
    const own: WeightCell = {
        readOnly: false,
        value: set?.weight ?? null,
        placeholder: previousSets?.[index]?.weight ?? null,
    };
    if (!lockActive || !set || !isWeightLockedType(set.type)) return own;

    const leader = getWeightLeaderIndex(sets);
    return {
        readOnly: index !== leader,
        value: getLockedWeight(sets),
        placeholder: previousSets?.[leader]?.weight ?? null,
    };
};
