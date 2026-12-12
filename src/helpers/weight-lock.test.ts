import { describe, expect, it } from '@jest/globals';

import {
    getLockedWeight,
    getWeightCell,
    getWeightLeaderIndex,
    lockSetWeights,
} from './weight-lock';

const set = (type: string, weight: number | null) => ({ type, weight });

describe('locked weight', () => {
    it('is driven by the first working or failure set', () => {
        const sets = [set('warmup', 20), set('working', 60), set('dropset', 40)];
        expect(getWeightLeaderIndex(sets)).toBe(1);
        expect(getLockedWeight(sets)).toBe(60);
        expect(getWeightLeaderIndex([set('warmup', 20), set('failure', 50)])).toBe(1);
        expect(getWeightLeaderIndex([set('warmup', 20)])).toBe(-1);
        expect(getLockedWeight([set('warmup', 20)])).toBeNull();
    });

    it('uses the first known weight when the first set has none', () => {
        expect(getLockedWeight([set('working', null), set('working', 55)])).toBe(55);
        expect(getLockedWeight([set('working', 0), set('working', 55)])).toBe(0);
    });

    it('levels working and failure sets only', () => {
        const sets = [
            set('warmup', 20),
            set('working', 60),
            set('working', 62.5),
            set('failure', null),
            set('dropset', 40),
        ];
        expect(lockSetWeights(sets).map((s) => s.weight)).toEqual([20, 60, 60, 60, 40]);
        const blank = [set('working', null), set('working', null)];
        expect(lockSetWeights(blank)).toBe(blank);
    });

    it('shows later sets read-only with the weight, or grey weight, of the first', () => {
        const previous = [{ weight: 20 }, { weight: 58 }, { weight: 50 }];
        const blank = [set('warmup', null), set('working', null), set('working', null)];
        expect(getWeightCell(blank, 0, previous, true)).toEqual({
            readOnly: false,
            value: null,
            placeholder: 20,
        });
        expect(getWeightCell(blank, 1, previous, true).readOnly).toBe(false);
        expect(getWeightCell(blank, 2, previous, true)).toEqual({
            readOnly: true,
            value: null,
            placeholder: 58,
        });
    });

    it('moves to the next set when the first is deleted, moved or becomes a warm-up', () => {
        const sets = [set('working', 60), set('working', 60), set('working', 60)];
        expect(getWeightCell(sets.slice(1), 0, null, true).readOnly).toBe(false);
        const warmupFirst = [set('warmup', 60), ...sets.slice(1)];
        expect(getWeightCell(warmupFirst, 0, null, true).readOnly).toBe(false);
        expect(getWeightCell(warmupFirst, 1, null, true).readOnly).toBe(false);
        expect(getWeightCell(warmupFirst, 2, null, true).readOnly).toBe(true);
    });

    it('leaves every weight editable outside a running workout', () => {
        const sets = [set('working', 60), set('working', 65)];
        expect(getWeightCell(sets, 1, null, false)).toEqual({
            readOnly: false,
            value: 65,
            placeholder: null,
        });
    });
});
