import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
    getExerciseProgression,
    getExerciseProgressions,
    resetExerciseProgression,
    updateExerciseProgression,
} from './index';

// Real SQL against an in-memory database, with the table built by the real migration.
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

jest.mock('@/services/error-reporting', () => ({
    reportError: jest.fn(),
}));

// Not synced; crud/shared only pulls this in for its sync helpers.
jest.mock('@/crud/sync', () => ({
    queueSyncOperation: jest.fn(),
}));

const migration = (() => {
    const fs = jest.requireActual<any>('node:fs');
    const path = jest.requireActual<any>('node:path');
    const dir = path.join(__dirname, '../../../drizzle');
    const file = fs.readdirSync(dir).find((name: string) => name.startsWith('0026_'));
    return fs.readFileSync(path.join(dir, file), 'utf8') as string;
})();

describe('exercise progression crud', () => {
    beforeEach(() => {
        mockSqlite.exec('DROP TABLE IF EXISTS exercise_progression;');
        mockSqlite.exec(migration);
    });

    it('returns null when the user changed nothing', async () => {
        expect(await getExerciseProgression('bench')).toBeNull();
    });

    it('creates the row, then changes only the fields given', async () => {
        await updateExerciseProgression('bench', { exerciseClass: 'secondary', repMax: 10 });
        await updateExerciseProgression('bench', { sets: 4 });

        expect(await getExerciseProgression('bench')).toMatchObject({
            exerciseClass: 'secondary',
            repMax: 10,
            sets: 4,
            repMin: null,
        });
    });

    it('sets a field back to its default with null', async () => {
        await updateExerciseProgression('bench', { exerciseClass: 'secondary', repMax: 10 });
        await updateExerciseProgression('bench', { exerciseClass: null });

        expect(await getExerciseProgression('bench')).toMatchObject({
            exerciseClass: null,
            repMax: 10,
        });
    });

    it('loads several exercises at once and resets one', async () => {
        await updateExerciseProgression('bench', { sets: 4 });
        await updateExerciseProgression('curl', { sets: 2 });
        await resetExerciseProgression('bench');

        const rows = await getExerciseProgressions(['bench', 'curl', 'squat']);
        expect([...rows.keys()]).toEqual(['curl']);
        expect(rows.get('curl')?.sets).toBe(2);
    });
});
