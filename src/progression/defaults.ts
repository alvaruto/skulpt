/**
 * Exercise classes and their defaults (SPEC §3, §4). All loads are integer grams (SPEC §5).
 */

export const EXERCISE_CLASSES = ['compound', 'secondary', 'isolation_small'] as const;
export type ExerciseClass = (typeof EXERCISE_CLASSES)[number];

export const isExerciseClass = (value: unknown): value is ExerciseClass =>
    typeof value === 'string' && (EXERCISE_CLASSES as readonly string[]).includes(value);

/** Every per-exercise setting of SPEC §4, fully resolved. */
export interface ProgressionConfig {
    exerciseClass: ExerciseClass;
    sets: number;
    repMin: number;
    repMax: number;
    targetRir: number;
    progressRir: number;
    /** Thousandths of the exercise's unit (grams for kg). Defaults below are for kg. */
    loadStepG: number;
    rebaseConfirmPct: number;
    landingTolerance: number;
    repOverflow: number;
    deloadPct: number;
    gapDaysMinor: number;
    gapPctMinor: number;
    gapStepsMinor: number;
    gapDaysMajor: number;
    gapPctMajor: number;
    gapStepsMajor: number;
    kEpley: number;
}

type ClassDefaults = Pick<
    ProgressionConfig,
    'sets' | 'repMin' | 'repMax' | 'targetRir' | 'progressRir' | 'loadStepG'
>;

/** SPEC §3 table. */
export const CLASS_DEFAULTS: Record<ExerciseClass, ClassDefaults> = {
    compound: { sets: 3, repMin: 6, repMax: 8, targetRir: 2, progressRir: 2, loadStepG: 2500 },
    secondary: { sets: 3, repMin: 8, repMax: 12, targetRir: 2, progressRir: 2, loadStepG: 2500 },
    isolation_small: {
        sets: 3,
        repMin: 12,
        repMax: 15,
        targetRir: 2,
        progressRir: 2,
        loadStepG: 1250,
    },
};

/** SPEC §4 defaults that don't depend on the class. */
export const COMMON_DEFAULTS: Omit<ProgressionConfig, 'exerciseClass' | keyof ClassDefaults> = {
    rebaseConfirmPct: 0.1,
    landingTolerance: 1,
    repOverflow: 5,
    deloadPct: 0.1,
    gapDaysMinor: 14,
    gapPctMinor: 0.05,
    gapStepsMinor: 1,
    gapDaysMajor: 28,
    gapPctMajor: 0.1,
    gapStepsMajor: 2,
    kEpley: 30,
};

/** Highest RIR a setting can take (SPEC §2: RIR is 0–5, "5+" stored as 5). */
export const MAX_RIR_SETTING = 5;

/** Engine constants (SPEC §4.1): not user settings. */
export const MISS_LIMIT = 4;
