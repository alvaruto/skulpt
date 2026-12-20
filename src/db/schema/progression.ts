import { sql } from 'drizzle-orm';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export type ExerciseProgressionSelect = typeof exerciseProgression.$inferSelect;
export type ExerciseProgressionInsert = typeof exerciseProgression.$inferInsert;

/**
 * The user's own progression settings for one exercise (SPEC §4). Every setting is
 * nullable: null means "use the default" (class defaults, then engine defaults), so a
 * row only holds what the user changed. The catalogue seed never touches this table, so
 * choices survive catalogue refreshes. Local only, like routines: not synced.
 */
export const exerciseProgression = sqliteTable('exercise_progression', {
    exerciseId: text('exercise_id', { length: 21 }).primaryKey(),
    exerciseClass: text('exercise_class', {
        enum: ['compound', 'secondary', 'isolation_small'],
    }),
    sets: integer('sets'),
    repMin: integer('rep_min'),
    repMax: integer('rep_max'),
    targetRir: integer('target_rir'),
    progressRir: integer('progress_rir'),
    /** Thousandths of the exercise's weight unit: grams for kg, milli-pounds for lb (SPEC §5). */
    loadStepG: integer('load_step_g'),
    rebaseConfirmPct: real('rebase_confirm_pct'),
    landingTolerance: integer('landing_tolerance'),
    repOverflow: integer('rep_overflow'),
    deloadPct: real('deload_pct'),
    gapDaysMinor: integer('gap_days_minor'),
    gapPctMinor: real('gap_pct_minor'),
    gapStepsMinor: integer('gap_steps_minor'),
    gapDaysMajor: integer('gap_days_major'),
    gapPctMajor: real('gap_pct_major'),
    gapStepsMajor: integer('gap_steps_major'),
    kEpley: real('k_epley'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
        .notNull()
        .default(sql`(strftime('%s','now') * 1000)`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
        .notNull()
        .default(sql`(strftime('%s','now') * 1000)`)
        .$onUpdate(() => new Date()),
});
