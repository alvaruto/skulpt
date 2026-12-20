/** Rep cost of a load change (SPEC §6.3). */

/** Half-up rounding (SPEC §6.4 notes): Math.round would also do, but say it explicitly. */
export const roundHalfUp = (x: number): number => Math.floor(x + 0.5);

/** Reps predicted at `newLoad` and `targetRir`, keeping Epley's e1RM constant. */
export const predictedReps = (
    oldLoad: number,
    rtfOld: number,
    newLoad: number,
    targetRir: number,
    k: number,
): number => {
    const rtfNew = (oldLoad / newLoad) * (k + rtfOld) - k;
    return rtfNew - targetRir;
};
