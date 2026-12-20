import { fromMilli } from './loads';
import type { Reason } from './types';

/**
 * A reason as an i18n key (namespace `screens`, under `progression.reason`) with its values,
 * loads already in the exercise's unit. Format with t(key, { ns: 'screens', ...params, unit }).
 */
export const explain = (
    reason: Reason,
    /** The prescription's rep target, for texts that don't carry their own. */
    repTarget: number,
): { key: string; params: Record<string, number> } => {
    const key = `progression.reason.${reason.code}`;
    switch (reason.code) {
        case 'START':
            return { key, params: { next: repTarget } };
        case 'HOLD_NO_RIR':
        case 'NO_DATA':
            return { key, params: {} };
        case 'REP_UP':
            return { key, params: { sets: reason.sets, reps: reason.reps, next: reason.next } };
        case 'LOAD_UP':
            return {
                key,
                params: { reps: reason.reps, step: fromMilli(reason.stepMilli), next: reason.next },
            };
        case 'HOLD_RIR':
            return { key, params: { rir: reason.rir } };
        case 'MISS':
            return { key, params: { misses: reason.misses, limit: reason.limit } };
        case 'DELOAD':
            return { key, params: { misses: reason.misses, load: fromMilli(reason.loadMilli) } };
        case 'COARSE_STEP':
            return { key, params: { cost: reason.cost, next: reason.next } };
        case 'COARSE_STEP_FORCED':
            return { key, params: { next: reason.next } };
        case 'NEEDS_CONFIRMATION':
            return {
                key,
                params: {
                    logged: fromMilli(reason.loggedMilli),
                    planned: fromMilli(reason.plannedMilli),
                },
            };
        case 'GAP_MINOR':
        case 'GAP_MAJOR':
            return { key, params: { days: reason.days, load: fromMilli(reason.loadMilli) } };
    }
};
