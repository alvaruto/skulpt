import { eq, inArray } from 'drizzle-orm';

import { db } from '@/db';
import {
    exerciseProgression,
    ExerciseProgressionInsert,
    ExerciseProgressionSelect,
} from '@/db/schema/progression';

import { handleCrudError } from '../shared';

/** Settings to change; a field set to null goes back to its default. */
export type ExerciseProgressionPatch = Partial<
    Omit<ExerciseProgressionInsert, 'exerciseId' | 'createdAt' | 'updatedAt'>
>;

export const getExerciseProgression = async (
    exerciseId: string,
): Promise<ExerciseProgressionSelect | null> => {
    const rows = await db
        .select()
        .from(exerciseProgression)
        .where(eq(exerciseProgression.exerciseId, exerciseId))
        .limit(1);
    return rows[0] ?? null;
};

export const getExerciseProgressions = async (
    exerciseIds: string[],
): Promise<Map<string, ExerciseProgressionSelect>> => {
    if (exerciseIds.length === 0) return new Map();
    const rows = await db
        .select()
        .from(exerciseProgression)
        .where(inArray(exerciseProgression.exerciseId, exerciseIds));
    return new Map(rows.map((row) => [row.exerciseId, row]));
};

/** Creates the row if needed and changes only the fields given. */
export const updateExerciseProgression = async (
    exerciseId: string,
    patch: ExerciseProgressionPatch,
): Promise<ExerciseProgressionSelect> => {
    try {
        const now = new Date();
        const rows = await db
            .insert(exerciseProgression)
            .values({ ...patch, exerciseId, createdAt: now, updatedAt: now })
            .onConflictDoUpdate({
                target: exerciseProgression.exerciseId,
                set: { ...patch, updatedAt: now },
            })
            .returning();
        return rows[0];
    } catch (error) {
        handleCrudError('update', 'exercise progression', error);
    }
};

/** Back to every default, class included. */
export const resetExerciseProgression = async (exerciseId: string): Promise<void> => {
    try {
        await db.delete(exerciseProgression).where(eq(exerciseProgression.exerciseId, exerciseId));
    } catch (error) {
        handleCrudError('reset', 'exercise progression', error);
    }
};
