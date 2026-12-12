import { describe, expect, it } from '@jest/globals';

import { ExerciseSetSelect } from '@/db/schema';

import {
    getCompletionRpe,
    getCompletionUpdates,
    getKeypadFields,
    getKeypadSetUpdates,
    getKeypadSetValue,
    getSetFields,
} from './set-entry';

const makeSet = (id: string, values: Partial<ExerciseSetSelect> = {}) =>
    ({
        id,
        type: 'working',
        weight: null,
        reps: null,
        rpe: null,
        ...values,
    }) as ExerciseSetSelect;

const bench = { tracking: ['weight', 'reps'] } as Parameters<typeof getSetFields>[0] & object;
const plank = { tracking: ['time'] } as typeof bench;
const noTarget = { rirMin: null, rirMax: null };

describe('set fields', () => {
    it('adds RIR after reps, only for exercises counted in reps', () => {
        expect(getSetFields(bench)).toEqual(['weight', 'reps', 'rir']);
        expect(getSetFields(plank)).toEqual(['time']);
        expect(getSetFields(null)).toEqual([]);
    });

    it('walks the number pad through weight, reps and RIR, skipping what is not editable', () => {
        const sets = [makeSet('w', { type: 'warmup' }), makeSet('a'), makeSet('b')];
        const walk = (lock: boolean) =>
            getKeypadFields(bench, sets, lock).map((f) => `${f.setId}.${f.field}`);
        expect(walk(true)).toEqual([
            'w.weight',
            'w.reps',
            'a.weight',
            'a.reps',
            'a.rir',
            'b.reps',
            'b.rir',
        ]);
        expect(walk(false)).toContain('b.weight');
    });

    it('keeps RIR 0 apart from blank', () => {
        expect(getKeypadSetUpdates('rir', 0)).toEqual({ rpe: 10 });
        expect(getKeypadSetUpdates('rir', null)).toEqual({ rpe: null });
        expect(getKeypadSetValue(makeSet('a', { rpe: 10 }), 'rir')).toBe(0);
        expect(getKeypadSetValue(makeSet('a'), 'rir')).toBeNull();
    });
});

describe('completing a set', () => {
    it('saves the top of the target RIR when none was entered', () => {
        const target = { rirMin: 1, rirMax: 2 };
        const rpe = (values: Partial<ExerciseSetSelect>, tracking: string[] = ['reps']) =>
            getCompletionRpe(makeSet('a', values), tracking, target);
        expect(rpe({})).toBe(8);
        expect(rpe({ rpe: 10 })).toBe(10);
        expect(rpe({ type: 'warmup' })).toBeNull();
        expect(rpe({}, ['time'])).toBeNull();
        expect(getCompletionRpe(makeSet('a'), ['reps'], noTarget)).toBeNull();
    });

    const complete = (extra: Partial<Parameters<typeof getCompletionUpdates>[0]>) =>
        getCompletionUpdates({
            setId: 'a',
            sets: [makeSet('a'), makeSet('b')],
            previousSets: [
                { weight: 60, reps: 9 },
                { weight: 55, reps: 8 },
            ],
            exercise: bench,
            repsFallback: null,
            ...extra,
        });

    it('takes the values shown in grey', () => {
        expect(complete({})).toEqual({ weight: 60, reps: 9 });
        expect(complete({ repsFallback: 12 }).reps).toBe(12);
        // The grey weight of a later set is the one of the first.
        expect(complete({ setId: 'b' })).toEqual({ weight: 60, reps: 8 });
    });

    it('takes the field being typed, for weight, reps and RIR', () => {
        expect(complete({ typed: { field: 'weight', value: 70 } }).weight).toBe(70);
        expect(complete({ typed: { field: 'reps', value: 5 } }).reps).toBe(5);
        expect(complete({ typed: { field: 'rir', value: 0 } }).rpe).toBe(10);
        expect(complete({ typed: { field: 'rir', value: null } }).rpe).toBeNull();
        expect(complete({})).not.toHaveProperty('rpe');
    });
});
