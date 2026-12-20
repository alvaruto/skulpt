import { describe, expect, it } from '@jest/globals';

import { CLASS_DEFAULTS, COMMON_DEFAULTS, type ProgressionConfig } from './defaults';
import { prescribe } from './replay';
import type { SessionLog } from './types';

const bench: ProgressionConfig = {
    ...COMMON_DEFAULTS,
    ...CLASS_DEFAULTS.compound,
    exerciseClass: 'compound',
};
const kg = (x: number) => Math.round(x * 1000);
const day = (n: number) => new Date(2026, 0, n, 18);

const s = (
    date: number,
    loadKg: number,
    reps: number[],
    rir: number | null = 2,
    over: Partial<SessionLog> = {},
): SessionLog => ({
    date: day(date),
    sets: reps.map((r) => ({ weightMilli: kg(loadKg), reps: r, rir })),
    prescribedSets: reps.length,
    rebaseConfirmed: false,
    ...over,
});

describe('prescribe', () => {
    it('without history, starts at the bottom of the range with no load', () => {
        const p = prescribe([], bench, day(1));
        expect(p).toMatchObject({ loadMilli: null, repTarget: 6, targetRir: 2 });
        expect(p.reason.code).toBe('START');
    });

    it('builds up through reps, then load', () => {
        const history = [s(1, 80, [6, 6, 6]), s(3, 80, [7, 7, 7]), s(5, 80, [8, 8, 8])];
        const p = prescribe(history, bench, day(7));
        expect(p.loadMilli).toBe(kg(82.5));
        expect(p.repTarget).toBe(7);
        expect(p.reason.code).toBe('LOAD_UP');
    });

    it('sorts sessions by date', () => {
        const history = [s(5, 80, [8, 8, 8]), s(1, 80, [6, 6, 6]), s(3, 80, [7, 7, 7])];
        expect(prescribe(history, bench, day(7)).loadMilli).toBe(kg(82.5));
    });

    it('follows edits to past sessions', () => {
        const history = [s(1, 80, [6, 6, 6]), s(3, 80, [7, 7, 5])];
        expect(prescribe(history, bench, day(5)).repTarget).toBe(7);
        history[1] = s(3, 80, [7, 7, 7]);
        expect(prescribe(history, bench, day(5)).repTarget).toBe(8);
    });

    it('skips an unconfirmed session far from the plan, and uses it once confirmed', () => {
        const history = [s(1, 80, [6, 6, 6]), s(3, 40, [7, 7, 7])];
        expect(prescribe(history, bench, day(5)).loadMilli).toBe(kg(80));
        history[1] = { ...history[1], rebaseConfirmed: true };
        expect(prescribe(history, bench, day(5)).loadMilli).toBe(kg(40));
    });

    it('applies a break before the session that followed it', () => {
        // 30 days off: shown 70 kg (SPEC #15); doing 70 kg is not a >10 % deviation.
        const history = [s(1, 80, [6, 6, 6], 1), s(31, 70, [6, 6, 6], 1)];
        const p = prescribe(history, bench, day(33));
        expect(p.loadMilli).toBe(kg(70));
        expect(p.reason.code).toBe('HOLD_RIR');
    });

    it('applies a break for today', () => {
        const p = prescribe([s(1, 80, [6, 6, 6], 1)], bench, day(21));
        expect(p.loadMilli).toBe(kg(75));
        expect(p.flags).toContain('GAP_MINOR');
        expect(p.reason.code).toBe('GAP_MINOR');
        expect(p.state.loadMilli).toBe(kg(80));
    });

    it('works the same in pounds (thousandths of a pound)', () => {
        const lb: ProgressionConfig = { ...bench, loadStepG: 5000 };
        const history = [s(1, 185, [6, 6, 6]), s(3, 185, [7, 7, 7]), s(5, 185, [8, 8, 8])];
        const p = prescribe(history, lb, day(7));
        expect(p.loadMilli).toBe(kg(190));
    });
});
