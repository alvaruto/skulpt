import type { ProgressionConfig } from './defaults';
import type { ExerciseState, Outcome, SessionLog, SetLog } from './types';

/** The sets that count: the first `prescribedSets` working sets (extra back-off sets ignored). */
export const workingSets = (session: SessionLog): SetLog[] =>
    session.sets.slice(0, session.prescribedSets ?? session.sets.length);

/** Sets needed for a complete session. */
export const requiredSets = (session: SessionLog): number =>
    Math.max(1, session.prescribedSets ?? session.sets.length);

export type RebaseCheck =
    | { kind: 'none' }
    | { kind: 'rebase'; loadMilli: number }
    | { kind: 'confirm'; loggedMilli: number };

/** SPEC §6.1: compare the lowest logged weight with the load that was prescribed. */
export const checkRebase = (
    sets: SetLog[],
    loadMilli: number,
    config: Pick<ProgressionConfig, 'rebaseConfirmPct'>,
    confirmed: boolean,
): RebaseCheck => {
    if (sets.length === 0) return { kind: 'none' };
    const logged = Math.min(...sets.map((s) => s.weightMilli ?? 0));
    if (logged === loadMilli) return { kind: 'none' };
    const dev = loadMilli === 0 ? Infinity : Math.abs(logged - loadMilli) / loadMilli;
    if (dev > config.rebaseConfirmPct && !confirmed)
        return { kind: 'confirm', loggedMilli: logged };
    return { kind: 'rebase', loadMilli: logged };
};

/** SPEC §6.2. `minRir` is set when every set has a RIR. */
export const evaluate = (
    sets: SetLog[],
    required: number,
    state: Pick<ExerciseState, 'repTarget'>,
    config: Pick<ProgressionConfig, 'progressRir'>,
): { outcome: Exclude<Outcome, 'NEEDS_CONFIRMATION'>; minRir: number | null } => {
    if (sets.length < required) return { outcome: 'NO_DATA', minRir: null };
    if (sets.some((s) => (s.reps ?? 0) < state.repTarget)) return { outcome: 'MISS', minRir: null };
    if (sets.some((s) => s.rir == null)) return { outcome: 'HOLD', minRir: null };
    const minRir = Math.min(...sets.map((s) => s.rir as number));
    return { outcome: minRir >= config.progressRir ? 'PROGRESS' : 'HOLD', minRir };
};
