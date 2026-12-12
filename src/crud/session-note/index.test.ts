import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { getPreviousSessionNote } from './index';

// Real SQL against an in-memory database: the query is all this module does.
const mockSqlite = (() => {
    const { DatabaseSync } = jest.requireActual<any>('node:sqlite');
    return new DatabaseSync(':memory:');
})();

jest.mock('@/db', () => {
    const { drizzle } = jest.requireActual<any>('drizzle-orm/sqlite-proxy');
    return {
        db: drizzle(async (query: string, params: unknown[]) => ({
            rows: mockSqlite
                .prepare(query)
                .all(...params)
                .map((row: Record<string, unknown>) => Object.values(row)),
        })),
    };
});

const day = (n: number) => new Date(2026, 0, n, 18, 0);

const addWorkout = (
    id: string,
    completedAt: Date | null,
    notes: string | null,
    { status = 'completed', exerciseId = 'bench' } = {},
) => {
    mockSqlite
        .prepare(
            'INSERT INTO workout (id, name, status, completed_at, user_id) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, id, status, completedAt?.getTime() ?? null, 'user');
    mockSqlite
        .prepare(
            'INSERT INTO workout_exercise (id, workout_id, exercise_id, notes) VALUES (?, ?, ?, ?)',
        )
        .run(`we-${id}`, id, exerciseId, notes);
};

const previous = (before: Date | null, workoutId = 'current') =>
    getPreviousSessionNote({ exerciseId: 'bench', workoutId, before });

describe('getPreviousSessionNote', () => {
    beforeEach(() => {
        mockSqlite.exec(`
            DROP TABLE IF EXISTS workout;
            DROP TABLE IF EXISTS workout_exercise;
            CREATE TABLE workout (id TEXT, name TEXT, status TEXT, completed_at INTEGER, user_id TEXT);
            CREATE TABLE workout_exercise (id TEXT, workout_id TEXT, exercise_id TEXT, notes TEXT);
        `);
    });

    it('returns the latest note, skipping sessions without one', async () => {
        addWorkout('a', day(1), 'old');
        addWorkout('b', day(3), ' 65kg al final ');
        addWorkout('c', day(5), null);
        addWorkout('d', day(6), ' \n ');
        expect(await previous(day(10))).toEqual({ note: '65kg al final', completedAt: day(3) });
    });

    it('never returns a note from a later workout', async () => {
        addWorkout('a', day(1), 'earlier');
        addWorkout('b', day(8), 'later');
        expect((await previous(day(5)))?.note).toBe('earlier');
        expect((await previous(null))?.note).toBe('later');
    });

    it('ignores this workout, unfinished workouts and other exercises', async () => {
        addWorkout('current', day(2), 'this one');
        addWorkout('b', day(3), 'cancelled', { status: 'cancelled' });
        addWorkout('c', null, 'running', { status: 'in_progress' });
        addWorkout('d', day(4), 'squat', { exerciseId: 'squat' });
        expect(await previous(day(10))).toBeNull();
    });
});
