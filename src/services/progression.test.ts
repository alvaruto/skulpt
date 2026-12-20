import { describe, expect, it, jest } from '@jest/globals';

import type { HistoryRow, HistorySetRow } from '@/crud/progression/history';

import {
    computePrescriptions,
    needsRebaseConfirmation,
    prescribedSetWeight,
    prescriptionFields,
    type ProgressionExercise,
} from './progression';

// Only the pure functions are tested here: the database is never reached.
jest.mock('@/db', () => ({ db: {} }));
jest.mock('@/crud/progression', () => ({ getExerciseProgressions: jest.fn() }));

const day = (n: number) => new Date(2026, 0, n, 18);

const bench: ProgressionExercise = {
    id: 'bench',
    name: 'Barbell Bench Press',
    equipment: ['barbell'],
    primaryMuscleGroups: ['chest'],
    tracking: ['weight', 'reps'],
    weightUnits: 'kg',
};
const plank: ProgressionExercise = {
    ...bench,
    id: 'plank',
    name: 'Plank',
    tracking: ['time'],
    weightUnits: null,
};

const row = (id: string, date: number, over: Partial<HistoryRow> = {}): HistoryRow => ({
    workoutExerciseId: id,
    exerciseId: 'bench',
    date: day(date),
    prescribedSets: null,
    prescribedLoad: null,
    rebaseConfirmed: null,
    ...over,
});

const set = (id: string, weight: number, reps: number, over: Partial<HistorySetRow> = {}) => ({
    workoutExerciseId: id,
    type: 'working',
    weight,
    weightUnits: 'kg' as const,
    reps,
    rpe: 8, // RIR 2
    ...over,
});

describe('computePrescriptions', () => {
    it('leaves out exercises the engine does not manage', () => {
        const result = computePrescriptions(
            [bench, plank],
            new Map(),
            { rows: [], sets: [] },
            day(1),
        );
        expect([...result.keys()]).toEqual(['bench']);
        expect(result.get('bench')).toMatchObject({ load: null, repTarget: 6, defaultSets: 3 });
    });

    it('replays logged sessions, ignoring warm-ups, in the exercise unit', () => {
        const history = {
            rows: [row('a', 1), row('b', 3)],
            sets: [
                set('a', 20, 10, { type: 'warmup' }),
                set('a', 80, 6),
                set('a', 80, 6),
                set('a', 80, 6),
                set('b', 80, 7),
                set('b', 80, 7),
                set('b', 80, 7),
                set('b', 80, 7),
            ],
        };
        const p = computePrescriptions([bench], new Map(), history, day(5)).get('bench')!;
        expect(p.load).toBe(80);
        expect(p.repTarget).toBe(8);
        expect(p.defaultSets).toBe(4);
        expect(p.reason.code).toBe('REP_UP');
    });

    it('converts sets logged in another unit', () => {
        const history = {
            rows: [row('a', 1)],
            sets: [1, 2, 3].map(() => set('a', 176.37, 6, { weightUnits: 'lb' })),
        };
        expect(computePrescriptions([bench], new Map(), history, day(3)).get('bench')!.load).toBe(
            80,
        );
    });

    it('trusts sessions the engine did not prescribe, but not unconfirmed ones it did', () => {
        const sets = [
            ...[1, 2, 3].map(() => set('a', 80, 6)),
            ...[1, 2, 3].map(() => set('b', 40, 7)),
        ];
        const unconfirmed = {
            rows: [row('a', 1), row('b', 3, { prescribedLoad: 80, prescribedSets: 3 })],
            sets,
        };
        expect(
            computePrescriptions([bench], new Map(), unconfirmed, day(5)).get('bench')!.load,
        ).toBe(80);

        const preEngine = { rows: [row('a', 1), row('b', 3)], sets };
        expect(computePrescriptions([bench], new Map(), preEngine, day(5)).get('bench')!.load).toBe(
            40,
        );
    });

    it('uses the user settings', () => {
        const settings = new Map([
            ['bench', { exerciseId: 'bench', exerciseClass: 'isolation_small' } as never],
        ]);
        const p = computePrescriptions([bench], settings, { rows: [], sets: [] }, day(1)).get(
            'bench',
        )!;
        expect(p.config.classSource).toBe('user');
        expect(p.repTarget).toBe(12);
    });
});

describe('workout fields', () => {
    const p = computePrescriptions(
        [bench],
        new Map(),
        { rows: [row('a', 1)], sets: [1, 2, 3].map(() => set('a', 80, 6)) },
        day(3),
    ).get('bench')!;

    it('fills the range, RIR and snapshot of the prescription', () => {
        expect(prescriptionFields(p, 4)).toEqual({
            repMin: 7,
            repMax: 7,
            rirMin: 2,
            rirMax: 2,
            prescribedSets: 4,
            prescribedLoad: 80,
            progressionReason: p.reason,
            rebaseConfirmed: false,
        });
    });

    it('puts the load on working and failure sets only', () => {
        expect(prescribedSetWeight(p, 'working')).toBe(80);
        expect(prescribedSetWeight(p, 'failure')).toBe(80);
        expect(prescribedSetWeight(p, 'warmup')).toBeNull();
        expect(prescribedSetWeight(p, 'dropset')).toBeNull();
    });
});

describe('needsRebaseConfirmation', () => {
    const planned = { prescribedLoad: 80, rebaseConfirmed: false };

    it('asks beyond the threshold, in either direction', () => {
        expect(needsRebaseConfirmation(40, planned, 0.1)).toBe(true);
        expect(needsRebaseConfirmation(90, planned, 0.1)).toBe(true);
        expect(needsRebaseConfirmation(77.5, planned, 0.1)).toBe(false);
        expect(needsRebaseConfirmation(88, planned, 0.1)).toBe(false);
    });

    it('does not ask without a plan, once confirmed, or without a weight', () => {
        expect(
            needsRebaseConfirmation(40, { prescribedLoad: null, rebaseConfirmed: false }, 0.1),
        ).toBe(false);
        expect(
            needsRebaseConfirmation(40, { prescribedLoad: 80, rebaseConfirmed: true }, 0.1),
        ).toBe(false);
        expect(needsRebaseConfirmation(null, planned, 0.1)).toBe(false);
    });
});
