import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { Reason } from '../../progression/types';

export type WorkoutSelect = typeof workout.$inferSelect;
export type WorkoutInsert = typeof workout.$inferInsert;

export type WorkoutExerciseSelect = typeof workoutExercise.$inferSelect;
export type WorkoutExerciseInsert = typeof workoutExercise.$inferInsert;

export type WorkoutGroupSelect = typeof workoutGroup.$inferSelect;
export type WorkoutGroupInsert = typeof workoutGroup.$inferInsert;

export const workout = sqliteTable(
    'workout',
    {
        id: text('id', { length: 21 }).primaryKey(),
        name: text('name').notNull(),
        status: text('status', {
            enum: ['planned', 'in_progress', 'completed', 'cancelled'],
        })
            .notNull()
            .default('planned'),
        startAt: integer('start_at', { mode: 'timestamp_ms' }),
        startedAt: integer('started_at', { mode: 'timestamp_ms' }),
        completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
        duration: integer('duration'),
        remind: text('remind', {
            enum: ['start', '5m', '10m', '15m', '30m', '1h', '2h'],
        }),
        userId: text('user_id', { length: 21 }).notNull(),
        createdAt: integer('created_at', { mode: 'timestamp_ms' })
            .notNull()
            .default(sql`(strftime('%s','now') * 1000)`),
        updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
            .notNull()
            .default(sql`(strftime('%s','now') * 1000)`)
            .$onUpdate(() => new Date()),
    },
    (table) => [
        index('workout_user_status_idx').on(table.userId, table.status),
        index('workout_user_created_at_idx').on(table.userId, table.createdAt),
        index('workout_status_idx').on(table.status),
    ],
);

export const workoutGroup = sqliteTable('workout_group', {
    id: text('id', { length: 21 }).primaryKey(),
    workoutId: text('workout_id', { length: 21 }).notNull(),
    type: text('type', { enum: ['single', 'superset', 'triset', 'circuit'] })
        .notNull()
        .default('single'),
    order: integer('order').notNull(),
    notes: text('notes'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
        .notNull()
        .default(sql`(strftime('%s','now') * 1000)`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
        .notNull()
        .default(sql`(strftime('%s','now') * 1000)`)
        .$onUpdate(() => new Date()),
});

export const workoutExercise = sqliteTable(
    'workout_exercise',
    {
        id: text('id', { length: 21 }).primaryKey(),
        workoutId: text('workout_id', { length: 21 }).notNull(),
        exerciseId: text('exercise_id', { length: 21 }).notNull(),
        groupId: text('group_id', { length: 21 }),
        orderInGroup: integer('order_in_group'),
        /**
         * Target rep range shown during the workout ("8-10"); the progression engine sets both
         * to its rep target. Both null = no range.
         */
        repMin: integer('rep_min'),
        repMax: integer('rep_max'),
        /** Target reps in reserve ("1-2"); the engine sets both to its target. Both null = none. */
        rirMin: integer('rir_min'),
        rirMax: integer('rir_max'),
        /** Working sets planned by the routine: what the engine evaluates against. null = all logged sets count. */
        prescribedSets: integer('prescribed_sets'),
        /** Load the engine prescribed, in the exercise's unit. null = not engine-managed. */
        prescribedLoad: real('prescribed_load'),
        /** Why the engine prescribed this (a progression Reason), for the line under the header. */
        progressionReason: text('progression_reason', { mode: 'json' }).$type<Reason>(),
        /** The user confirmed a weight more than 10 % from the plan (SPEC §6.1). */
        rebaseConfirmed: integer('rebase_confirmed', { mode: 'boolean' }),
        /** Note about this exercise in this workout only (exercise.userNotes is the general one). */
        notes: text('notes'),
        createdAt: integer('created_at', { mode: 'timestamp_ms' })
            .notNull()
            .default(sql`(strftime('%s','now') * 1000)`),
        updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
            .notNull()
            .default(sql`(strftime('%s','now') * 1000)`)
            .$onUpdate(() => new Date()),
    },
    (table) => [index('workout_exercise_workout_idx').on(table.workoutId)],
);
