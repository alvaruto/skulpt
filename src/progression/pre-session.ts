import type { ProgressionConfig } from './defaults';
import { roundDownFrom, stepDown } from './loads';
import type { ExerciseState, Flag, Reason } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days between two dates (local time), so 23:00 → 08:00 counts as 1. */
export const daysBetween = (from: Date, to: Date): number => {
    const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
    const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
    return Math.round((b - a) / DAY_MS);
};

/**
 * SPEC §6.5: after a break, lower the load by whichever cuts more, the percentage or the
 * steps (D8). Applied to what is shown, not stored: the next log rebases on what was done.
 */
export const applyGap = (
    state: ExerciseState,
    config: ProgressionConfig,
    today: Date,
): { state: ExerciseState; flag: Flag | null; reason: Reason | null } => {
    if (state.loadMilli == null || state.lastSessionDate == null) {
        return { state, flag: null, reason: null };
    }
    const days = daysBetween(state.lastSessionDate, today);
    const major = days >= config.gapDaysMajor;
    const minor = !major && days >= config.gapDaysMinor;
    if (!major && !minor) return { state, flag: null, reason: null };

    const pct = major ? config.gapPctMajor : config.gapPctMinor;
    const steps = major ? config.gapStepsMajor : config.gapStepsMinor;
    const load = state.loadMilli;
    const reduced = Math.min(
        roundDownFrom(load, load * (1 - pct), config.loadStepG),
        stepDown(load, steps, config.loadStepG),
    );
    const code = major ? 'GAP_MAJOR' : 'GAP_MINOR';
    return {
        state: { ...state, loadMilli: reduced },
        flag: code,
        reason: { code, days, loadMilli: reduced },
    };
};
