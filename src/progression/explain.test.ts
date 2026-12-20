import { describe, expect, it } from '@jest/globals';

import en from '../locale/resources/en/screens.json';
import fr from '../locale/resources/fr/screens.json';

import { explain } from './explain';
import type { Reason } from './types';

const reasons: Reason[] = [
    { code: 'START' },
    { code: 'REP_UP', sets: 3, reps: 10, next: 11 },
    { code: 'LOAD_UP', reps: 8, stepMilli: 2500, next: 7 },
    { code: 'HOLD_RIR', rir: 1 },
    { code: 'HOLD_NO_RIR' },
    { code: 'MISS', misses: 1, limit: 4 },
    { code: 'DELOAD', misses: 4, loadMilli: 72500 },
    { code: 'COARSE_STEP', cost: 6, next: 16 },
    { code: 'COARSE_STEP_FORCED', next: 12 },
    { code: 'NO_DATA' },
    { code: 'NEEDS_CONFIRMATION', loggedMilli: 40000, plannedMilli: 80000 },
    { code: 'GAP_MINOR', days: 20, loadMilli: 75000 },
    { code: 'GAP_MAJOR', days: 30, loadMilli: 70000 },
];

const lookup = (resources: Record<string, unknown>, key: string) =>
    key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], resources);

describe('explain', () => {
    it('converts loads to the exercise unit', () => {
        expect(explain(reasons[2], 7)).toEqual({
            key: 'progression.reason.LOAD_UP',
            params: { reps: 8, step: 2.5, next: 7 },
        });
        expect(explain({ code: 'START' }, 6).params).toEqual({ next: 6 });
    });

    it.each([
        ['fr', fr],
        ['en', en],
    ])('has a %s text for every reason, using only the values it gets', (_lng, resources) => {
        for (const reason of reasons) {
            const { key, params } = explain(reason, 8);
            const text = lookup(resources, key);
            expect(typeof text).toBe('string');
            const used = Array.from((text as string).matchAll(/{{(\w+)}}/g), (m) => m[1]);
            for (const name of used) {
                expect(name === 'unit' || name in params).toBe(true);
            }
        }
    });
});
