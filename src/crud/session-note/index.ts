import { and, desc, eq, isNotNull, lte, ne, sql } from 'drizzle-orm';

import { db } from '@/db';
import { workout, workoutExercise } from '@/db/schema/workout';

export interface PreviousSessionNote {
    note: string;
    completedAt: Date;
}

interface PreviousSessionNoteParams {
    exerciseId: string;
    workoutId: string;
    /** Start of the workout being looked at: later workouts are ignored. null = not started. */
    before: Date | null;
}

/** Latest non-empty note written for an exercise in a workout completed before this one. */
export const getPreviousSessionNote = async ({
    exerciseId,
    workoutId,
    before,
}: PreviousSessionNoteParams): Promise<PreviousSessionNote | null> => {
    const rows = await db
        .select({ note: workoutExercise.notes, completedAt: workout.completedAt })
        .from(workoutExercise)
        .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
        .where(
            and(
                eq(workoutExercise.exerciseId, exerciseId),
                ne(workout.id, workoutId),
                eq(workout.status, 'completed'),
                isNotNull(workout.completedAt),
                before ? lte(workout.completedAt, before) : undefined,
                sql`trim(${workoutExercise.notes}, ' ' || char(9, 10, 13)) <> ''`,
            ),
        )
        .orderBy(desc(workout.completedAt))
        .limit(1);

    const row = rows[0];
    if (!row?.note || !row.completedAt) return null;
    return { note: row.note.trim(), completedAt: row.completedAt };
};
