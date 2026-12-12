/**
 * Reps in reserve. The effort of a set is stored in `exercise_set.rpe` (RPE = 10 - RIR), so Hevy
 * imports and exports share the same column. Always convert with these helpers.
 */
export const MAX_RIR = 10;

export const clampRir = (rir: number): number => Math.min(MAX_RIR, Math.max(0, Math.round(rir)));

export const rirToRpe = (rir: number | null | undefined): number | null =>
    rir == null || !Number.isFinite(rir) ? null : 10 - clampRir(rir);

export const rpeToRir = (rpe: number | null | undefined): number | null =>
    rpe == null || !Number.isFinite(rpe) ? null : Math.min(MAX_RIR, Math.max(0, 10 - rpe));

/** "2", "1-2", or null without a target. */
export const formatRirRange = (
    min: number | null | undefined,
    max: number | null | undefined,
): string | null => {
    const lo = min ?? max ?? null;
    const hi = max ?? min ?? null;
    if (lo == null || hi == null) return null;
    return lo === hi ? `${lo}` : `${Math.min(lo, hi)}-${Math.max(lo, hi)}`;
};

/** RIR to record for a set completed without entering one: the top of the target. */
export const rirFallback = (
    min: number | null | undefined,
    max: number | null | undefined,
): number | null => {
    const values = [min, max].filter((v): v is number => v != null);
    return values.length > 0 ? Math.max(...values) : null;
};
