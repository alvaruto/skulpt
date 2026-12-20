import { MISS_LIMIT, type ProgressionConfig } from './defaults';
import { predictedReps, roundHalfUp } from './epley';
import { checkRebase, evaluate, requiredSets, workingSets } from './evaluate';
import { nextLoad, roundDownFrom } from './loads';
import type { ExerciseState, Flag, Reason, StepResult, SessionLog } from './types';

export const initialState = (config: Pick<ProgressionConfig, 'repMin'>): ExerciseState => ({
    loadMilli: null,
    repTarget: config.repMin,
    misses: 0,
    holds: 0,
    lastSessionDate: null,
});

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * One logged session → the next state (SPEC §6.1–6.4). Pure: same inputs, same output.
 * `config.loadStepG` is in thousandths of the exercise's unit, like every load here.
 */
export const step = (
    prev: ExerciseState,
    config: ProgressionConfig,
    session: SessionLog,
): StepResult => {
    const sets = workingSets(session);
    const flags: Flag[] = [];
    // Settings may have changed since the last session: keep the target in its allowed band.
    let state: ExerciseState = {
        ...prev,
        repTarget: clamp(prev.repTarget, config.repMin, config.repMax + config.repOverflow),
        lastSessionDate: session.date,
    };

    if (state.loadMilli == null) {
        if (sets.length === 0)
            return { state, outcome: 'NO_DATA', flags, reason: { code: 'NO_DATA' } };
        // Cold start (SPEC §6.7): the first session's weight is the starting load.
        state = {
            ...state,
            loadMilli: Math.min(...sets.map((s) => s.weightMilli ?? 0)),
            repTarget: config.repMin,
        };
    }

    const rebase = checkRebase(sets, state.loadMilli!, config, session.rebaseConfirmed);
    if (rebase.kind === 'confirm') {
        // Paused until the user confirms or fixes the log: nothing changes but the date.
        return {
            state: { ...prev, lastSessionDate: session.date },
            outcome: 'NEEDS_CONFIRMATION',
            flags,
            reason: {
                code: 'NEEDS_CONFIRMATION',
                loggedMilli: rebase.loggedMilli,
                plannedMilli: state.loadMilli!,
            },
        };
    }
    if (rebase.kind === 'rebase') {
        state = { ...state, loadMilli: rebase.loadMilli };
        flags.push('REBASED');
    }

    const load = state.loadMilli!;
    const target = state.repTarget;
    const { outcome, minRir } = evaluate(sets, requiredSets(session), state, config);

    switch (outcome) {
        case 'NO_DATA':
            return { state, outcome, flags, reason: { code: 'NO_DATA' } };

        case 'HOLD': {
            const holds = state.holds + 1;
            if (holds >= 3) flags.push('STALLED');
            const reason: Reason =
                minRir == null ? { code: 'HOLD_NO_RIR' } : { code: 'HOLD_RIR', rir: minRir };
            return { state: { ...state, holds }, outcome, flags, reason };
        }

        case 'MISS': {
            const misses = state.misses + 1;
            if (misses >= MISS_LIMIT) {
                flags.push('DELOAD');
                const deloaded = roundDownFrom(
                    load,
                    load * (1 - config.deloadPct),
                    config.loadStepG,
                );
                return {
                    state: { ...state, loadMilli: deloaded, misses: 0, holds: 0 },
                    outcome,
                    flags,
                    reason: { code: 'DELOAD', misses, loadMilli: deloaded },
                };
            }
            return {
                state: { ...state, misses },
                outcome,
                flags,
                reason: { code: 'MISS', misses, limit: MISS_LIMIT },
            };
        }

        case 'PROGRESS': {
            const reset = { ...state, misses: 0, holds: 0 };
            if (target < config.repMax) {
                return {
                    state: { ...reset, repTarget: target + 1 },
                    outcome,
                    flags,
                    reason: { code: 'REP_UP', sets: sets.length, reps: target, next: target + 1 },
                };
            }

            // Always exactly one step up (SPEC principle 5, D4).
            const heavier = nextLoad(load, config.loadStepG);
            const predicted = predictedReps(
                load,
                target + (minRir as number),
                heavier,
                config.targetRir,
                config.kEpley,
            );
            const landing = roundHalfUp(predicted);

            if (landing >= config.repMin - config.landingTolerance) {
                const next = clamp(landing, config.repMin, config.repMax);
                return {
                    state: { ...reset, loadMilli: heavier, repTarget: next },
                    outcome,
                    flags,
                    reason: { code: 'LOAD_UP', reps: target, stepMilli: config.loadStepG, next },
                };
            }
            if (target < config.repMax + config.repOverflow) {
                flags.push('COARSE_STEP');
                return {
                    state: { ...reset, repTarget: target + 1 },
                    outcome,
                    flags,
                    reason: {
                        code: 'COARSE_STEP',
                        // Reps lost to one step at the same effort: RTF_old − RTF_new.
                        cost: Math.max(
                            0,
                            roundHalfUp(
                                target + (minRir as number) - (predicted + config.targetRir),
                            ),
                        ),
                        next: target + 1,
                    },
                };
            }
            flags.push('COARSE_STEP_FORCED');
            return {
                state: { ...reset, loadMilli: heavier, repTarget: config.repMin },
                outcome,
                flags,
                reason: { code: 'COARSE_STEP_FORCED', next: config.repMin },
            };
        }
    }
};
