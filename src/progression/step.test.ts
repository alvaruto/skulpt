import { describe, expect, it } from '@jest/globals';

import { CLASS_DEFAULTS, COMMON_DEFAULTS, type ProgressionConfig } from './defaults';
import { applyGap } from './pre-session';
import { step } from './step';
import type { ExerciseState, SessionLog, SetLog } from './types';

// SPEC §11 common setup: 3 sets, target RIR 2, gate 2, k 30, tolerance 1, overflow 5.
const config = (over: Partial<ProgressionConfig> = {}): ProgressionConfig => ({
    ...COMMON_DEFAULTS,
    ...CLASS_DEFAULTS.compound,
    exerciseClass: 'compound',
    ...over,
});
const bench = config();
const benchLinear = config({ repMin: 8, repMax: 8 });
const lateral = config({
    ...CLASS_DEFAULTS.isolation_small,
    exerciseClass: 'isolation_small',
});

const kg = (x: number) => Math.round(x * 1000);
const day = (n: number) => new Date(2026, 0, n, 18);

const state = (loadKg: number, repTarget: number, over: Partial<ExerciseState> = {}) => ({
    loadMilli: kg(loadKg),
    repTarget,
    misses: 0,
    holds: 0,
    lastSessionDate: day(1),
    ...over,
});

/** "8@2" sets at one weight. */
const sets = (loadKg: number, ...specs: string[]): SetLog[] =>
    specs.map((spec) => {
        const [reps, rir] = spec.split('@');
        return {
            weightMilli: kg(loadKg),
            reps: Number(reps),
            rir: rir === 'null' ? null : Number(rir),
        };
    });

const session = (logged: SetLog[], over: Partial<SessionLog> = {}): SessionLog => ({
    date: day(3),
    sets: logged,
    prescribedSets: 3,
    rebaseConfirmed: false,
    ...over,
});

const out = (r: ReturnType<typeof step>) => ({
    load: r.state.loadMilli! / 1000,
    reps: r.state.repTarget,
    code: r.reason.code,
});

describe('SPEC §11 test vectors', () => {
    it('#1 bench at the top of the range jumps one step', () => {
        const r = step(state(80, 8), bench, session(sets(80, '8@3', '8@2', '8@2')));
        expect(out(r)).toEqual({ load: 82.5, reps: 7, code: 'LOAD_UP' });
    });

    it('#2 RIR below the gate holds', () => {
        const r = step(state(82.5, 7), bench, session(sets(82.5, '7@2', '7@2', '7@1')));
        expect(out(r)).toEqual({ load: 82.5, reps: 7, code: 'HOLD_RIR' });
    });

    it('#3 missed reps count a miss', () => {
        const r = step(state(82.5, 7), bench, session(sets(82.5, '7@2', '7@1', '6@0')));
        expect(out(r)).toEqual({ load: 82.5, reps: 7, code: 'MISS' });
        expect(r.state.misses).toBe(1);
    });

    it('#4 the fourth miss deloads 10 %', () => {
        const r = step(
            state(82.5, 7, { misses: 3 }),
            bench,
            session(sets(82.5, '7@1', '6@0', '6@0')),
        );
        expect(out(r)).toEqual({ load: 72.5, reps: 7, code: 'DELOAD' });
        expect(r.state.misses).toBe(0);
        expect(r.flags).toContain('DELOAD');
    });

    it('#5 linear progression accepts landing one rep low', () => {
        const r = step(state(80, 8), benchLinear, session(sets(80, '8@2', '8@2', '8@2')));
        expect(out(r)).toEqual({ load: 82.5, reps: 8, code: 'LOAD_UP' });
    });

    it('#6 inside the range adds a rep', () => {
        const r = step(state(8, 13), lateral, session(sets(8, '13@3', '13@2', '13@2')));
        expect(out(r)).toEqual({ load: 8, reps: 14, code: 'REP_UP' });
    });

    it('#7 a coarse step builds reps first', () => {
        const r = step(state(8, 15), lateral, session(sets(8, '15@2', '15@2', '15@2')));
        expect(out(r)).toEqual({ load: 8, reps: 16, code: 'COARSE_STEP' });
        expect(r.flags).toContain('COARSE_STEP');
    });

    it('#8 a missing RIR holds', () => {
        const r = step(state(80, 8), bench, session(sets(80, '8@2', '8@null', '8@2')));
        expect(out(r)).toEqual({ load: 80, reps: 8, code: 'HOLD_NO_RIR' });
    });

    it('#9 an incomplete session changes nothing', () => {
        const r = step(state(80, 8), bench, session(sets(80, '8@2', '8@2')));
        expect(out(r)).toEqual({ load: 80, reps: 8, code: 'NO_DATA' });
    });

    it('#10 a very easy session still moves one step only', () => {
        const r = step(state(80, 8), bench, session(sets(80, '8@5', '8@4', '8@4')));
        expect(out(r)).toEqual({ load: 82.5, reps: 8, code: 'LOAD_UP' });
    });

    it.each([
        ['#11 bench, 20 days', bench, 80, 21, 75, 'GAP_MINOR'],
        ['#15 bench, 30 days', bench, 80, 31, 70, 'GAP_MAJOR'],
        ['#16 lateral raise, 30 days', lateral, 8, 31, 5.5, 'GAP_MAJOR'],
    ])('%s', (_label, cfg, loadKg, today, expected, flag) => {
        const r = applyGap(state(loadKg, 8), cfg, day(today));
        expect(r.state.loadMilli! / 1000).toBe(expected);
        expect(r.flag).toBe(flag);
    });

    it('#11b lateral raise, 20 days: both rules give 6.75', () => {
        expect(applyGap(state(8, 13), lateral, day(21)).state.loadMilli).toBe(kg(6.75));
    });

    it('no break adjustment under 14 days', () => {
        expect(applyGap(state(80, 8), bench, day(14)).flag).toBeNull();
    });

    const warmupByMistake = [{ weightMilli: kg(40), reps: 10, rir: 0 }, ...sets(80, '8@2', '8@2')];

    it('#12 a weight far from the plan needs confirmation', () => {
        const before = state(80, 8);
        const r = step(before, bench, session(warmupByMistake));
        expect(r.outcome).toBe('NEEDS_CONFIRMATION');
        expect(r.state.loadMilli).toBe(before.loadMilli);
        expect(r.state.repTarget).toBe(8);
        expect(r.reason).toEqual({
            code: 'NEEDS_CONFIRMATION',
            loggedMilli: kg(40),
            plannedMilli: kg(80),
        });
    });

    it('#13 a small change rebases silently, then evaluates', () => {
        const r = step(state(80, 8), bench, session(sets(77.5, '8@2', '8@2', '8@2')));
        expect(out(r)).toEqual({ load: 80, reps: 7, code: 'LOAD_UP' });
        expect(r.flags).toContain('REBASED');
    });

    it('#14 once confirmed, the far weight is used', () => {
        const r = step(state(80, 8), bench, session(warmupByMistake, { rebaseConfirmed: true }));
        expect(out(r)).toEqual({ load: 40, reps: 8, code: 'HOLD_RIR' });
        expect(r.flags).toContain('REBASED');
    });
});

describe('step, beyond the SPEC vectors', () => {
    it('forces the jump once the overflow is used up', () => {
        // 4 → 5.25 kg is +31 %: even at 20 reps the jump lands at ~8.
        const r = step(state(4, 20), lateral, session(sets(4, '20@2', '20@2', '20@2')));
        expect(out(r)).toEqual({ load: 5.25, reps: 12, code: 'COARSE_STEP_FORCED' });
    });

    it('goes up once the coarse step lands within tolerance (SPEC §6.4.1 table)', () => {
        const r = step(state(8, 18), lateral, session(sets(8, '18@2', '18@2', '18@2')));
        expect(out(r)).toEqual({ load: 9.25, reps: 12, code: 'LOAD_UP' });
    });

    it('flags a stall after three holds', () => {
        const r = step(state(80, 8, { holds: 2 }), bench, session(sets(80, '8@1', '8@1', '8@1')));
        expect(r.flags).toContain('STALLED');
        expect(r.state.holds).toBe(3);
    });

    it('ignores sets beyond the prescription', () => {
        const r = step(state(80, 8), bench, session(sets(80, '8@2', '8@2', '8@2', '5@0')));
        expect(r.reason.code).toBe('LOAD_UP');
    });

    it('counts every set when the plan is unknown (older sessions)', () => {
        const r = step(
            state(80, 8),
            bench,
            session(sets(80, '8@2', '8@2'), { prescribedSets: null }),
        );
        expect(r.reason.code).toBe('LOAD_UP');
    });

    it('starts from the first logged weight', () => {
        const r = step(
            { loadMilli: null, repTarget: 6, misses: 0, holds: 0, lastSessionDate: null },
            bench,
            session(sets(60, '6@2', '6@2', '6@2')),
        );
        expect(out(r)).toEqual({ load: 60, reps: 7, code: 'REP_UP' });
    });

    it('keeps the target inside the range when the settings change', () => {
        const r = step(state(80, 14), bench, session(sets(80, '8@1', '8@1', '8@1')));
        expect(r.state.repTarget).toBe(bench.repMax + bench.repOverflow);
    });
});
