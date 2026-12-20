import type { ProgressionConfig } from './defaults';
import { applyGap } from './pre-session';
import { initialState, step } from './step';
import type { Flag, Prescription, Reason, SessionLog } from './types';

/**
 * Today's prescription for one exercise: the state is the fold of `step` over every logged
 * session, oldest first (SPEC D15), so editing or deleting a past workout fixes everything
 * after it. The break adjustment (§6.5) is applied before each session, as it was shown
 * then, and once more for today.
 */
export const prescribe = (
    history: SessionLog[],
    config: ProgressionConfig,
    today: Date,
): Prescription => {
    const sessions = history.slice().sort((a, b) => a.date.getTime() - b.date.getTime());

    let state = initialState(config);
    let reason: Reason = { code: 'START' };
    let flags: Flag[] = [];

    for (const session of sessions) {
        const gapped = applyGap(state, config, session.date).state;
        const result = step(gapped, config, session);
        state = result.state;
        reason = result.reason;
        flags = result.flags;
    }

    const gap = applyGap(state, config, today);
    return {
        loadMilli: gap.state.loadMilli,
        repTarget: Math.max(
            config.repMin,
            Math.min(state.repTarget, config.repMax + config.repOverflow),
        ),
        targetRir: config.targetRir,
        reason: gap.reason ?? reason,
        flags: gap.flag ? [...flags, gap.flag] : flags,
        state,
    };
};
