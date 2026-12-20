import { beforeAll, describe, expect, it, jest } from '@jest/globals';

import { getProgressionHistoryRows } from './history';

// Real SQL on an in-memory database built from every migration, as on a phone.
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

const migrate = () => {
    const fs = jest.requireActual<any>('node:fs');
    const path = jest.requireActual<any>('node:path');
    const dir = path.join(__dirname, '../../../drizzle');
    const files = (fs.readdirSync(dir) as string[]).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
        const sql = fs.readFileSync(path.join(dir, file), 'utf8') as string;
        for (const statement of sql.split('--> statement-breakpoint')) {
            if (statement.trim()) mockSqlite.exec(statement);
        }
    }
};

const at = (day: number) => new Date(2026, 0, day, 18).getTime();

const addWorkout = (id: string, status: string, day: number) =>
    mockSqlite
        .prepare(
            'INSERT INTO workout (id, name, status, started_at, completed_at, user_id) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(id, 'Push', status, at(day), status === 'completed' ? at(day) + 3600_000 : null, 'u');

const addWorkoutExercise = (
    id: string,
    workoutId: string,
    exerciseId: string,
    load: number | null,
) =>
    mockSqlite
        .prepare(
            'INSERT INTO workout_exercise (id, workout_id, exercise_id, prescribed_sets, prescribed_load, rebase_confirmed) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(id, workoutId, exerciseId, load == null ? null : 3, load, 0);

const addSet = (id: string, we: string, order: number, weight: number, completed = true) =>
    mockSqlite
        .prepare(
            'INSERT INTO exercise_set (id, workout_exercise_id, "order", type, weight, weight_units, reps, rpe, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(id, we, order, 'working', weight, 'kg', 8, 8, completed ? at(1) : null);

describe('getProgressionHistoryRows', () => {
    beforeAll(() => {
        migrate();
        addWorkout('w1', 'completed', 1);
        addWorkoutExercise('we1', 'w1', 'bench', null);
        addSet('s2', 'we1', 1, 80);
        addSet('s1', 'we1', 0, 80);
        addSet('s3', 'we1', 2, 80, false); // never completed
        addWorkout('w2', 'in_progress', 3);
        addWorkoutExercise('we2', 'w2', 'bench', 82.5);
        addSet('s4', 'we2', 0, 82.5);
        addWorkout('w3', 'completed', 2);
        addWorkoutExercise('we3', 'w3', 'squat', 100);
        addSet('s5', 'we3', 0, 100);
    });

    it('returns completed workouts of the asked exercises, with completed sets in order', async () => {
        const { rows, sets } = await getProgressionHistoryRows(['bench']);
        expect(rows).toEqual([
            {
                workoutExerciseId: 'we1',
                exerciseId: 'bench',
                date: new Date(at(1)),
                prescribedSets: null,
                prescribedLoad: null,
                rebaseConfirmed: false,
            },
        ]);
        expect(sets.map((s) => s.weight)).toEqual([80, 80]);
        expect(sets[0]).toMatchObject({ type: 'working', weightUnits: 'kg', reps: 8, rpe: 8 });
    });

    it('reads several exercises at once', async () => {
        const { rows } = await getProgressionHistoryRows(['bench', 'squat']);
        expect(rows.map((r) => r.exerciseId).sort()).toEqual(['bench', 'squat']);
        expect(rows.find((r) => r.exerciseId === 'squat')?.prescribedLoad).toBe(100);
    });

    it('returns nothing for no exercises', async () => {
        expect(await getProgressionHistoryRows([])).toEqual({ rows: [], sets: [] });
    });
});
