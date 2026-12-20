import type { ExerciseSelect } from '@/db/schema/exercise';
import type { ExerciseProgressionSelect } from '@/db/schema/progression';

import overridesFile from '../../assets/data/exercise-class-overrides.json';

import { classify, type ClassifiableExercise } from './classify';
import {
    CLASS_DEFAULTS,
    COMMON_DEFAULTS,
    isExerciseClass,
    type ExerciseClass,
    type ProgressionConfig,
} from './defaults';

/**
 * Where an exercise's class came from:
 * - `user`: the user picked it (exercise_progression table);
 * - `curated`: assets/data/exercise-class-overrides.json, for catalogue exercises the rules get wrong;
 * - `auto`: the rules in classify.ts.
 */
export type ExerciseClassSource = 'user' | 'curated' | 'auto';

export interface ResolvedExerciseClass {
    exerciseClass: ExerciseClass;
    source: ExerciseClassSource;
}

export type ResolvableExercise = Pick<ExerciseSelect, 'id'> &
    ClassifiableExercise &
    Partial<Pick<ExerciseSelect, 'weightUnits'>>;

type UserProgression = Partial<Omit<ExerciseProgressionSelect, 'exerciseId'>> | null | undefined;

export interface CuratedOverride {
    class: ExerciseClass;
    name: string;
    reason: string;
}

export const CURATED_OVERRIDES = overridesFile.overrides as Record<string, CuratedOverride>;

/**
 * The one entry point for an exercise's class: user choice, then the curated patch, then the
 * rules. Returns null for exercises the engine can't progress (no weight tracked) unless the
 * user chose a class.
 */
export const resolveExerciseClass = (
    exercise: ResolvableExercise,
    user?: UserProgression,
): ResolvedExerciseClass | null => {
    if (isExerciseClass(user?.exerciseClass)) {
        return { exerciseClass: user.exerciseClass, source: 'user' };
    }

    const curated = CURATED_OVERRIDES[exercise.id];
    if (curated && isExerciseClass(curated.class)) {
        return { exerciseClass: curated.class, source: 'curated' };
    }

    const auto = classify(exercise);
    return auto ? { exerciseClass: auto, source: 'auto' } : null;
};

const pick = <T>(value: T | null | undefined, fallback: T): T => value ?? fallback;

/**
 * Full config for one exercise (SPEC §4): engine defaults ← class defaults ← user settings,
 * field by field. Null when the exercise has no class (see resolveExerciseClass).
 */
export const resolveProgressionConfig = (
    exercise: ResolvableExercise,
    user?: UserProgression,
): (ProgressionConfig & { classSource: ExerciseClassSource }) | null => {
    const resolved = resolveExerciseClass(exercise, user);
    if (!resolved) return null;

    const classDefaults = CLASS_DEFAULTS[resolved.exerciseClass];
    const base: ProgressionConfig = {
        ...COMMON_DEFAULTS,
        ...classDefaults,
        // Loads are in thousandths of the exercise's unit: 2.5 kg steps become 5 lb steps.
        loadStepG:
            exercise.weightUnits === 'lb' ? classDefaults.loadStepG * 2 : classDefaults.loadStepG,
        exerciseClass: resolved.exerciseClass,
    };
    const u = user ?? {};

    return {
        exerciseClass: resolved.exerciseClass,
        classSource: resolved.source,
        sets: pick(u.sets, base.sets),
        repMin: pick(u.repMin, base.repMin),
        repMax: pick(u.repMax, base.repMax),
        targetRir: pick(u.targetRir, base.targetRir),
        progressRir: pick(u.progressRir, base.progressRir),
        loadStepG: pick(u.loadStepG, base.loadStepG),
        rebaseConfirmPct: pick(u.rebaseConfirmPct, base.rebaseConfirmPct),
        landingTolerance: pick(u.landingTolerance, base.landingTolerance),
        repOverflow: pick(u.repOverflow, base.repOverflow),
        deloadPct: pick(u.deloadPct, base.deloadPct),
        gapDaysMinor: pick(u.gapDaysMinor, base.gapDaysMinor),
        gapPctMinor: pick(u.gapPctMinor, base.gapPctMinor),
        gapStepsMinor: pick(u.gapStepsMinor, base.gapStepsMinor),
        gapDaysMajor: pick(u.gapDaysMajor, base.gapDaysMajor),
        gapPctMajor: pick(u.gapPctMajor, base.gapPctMajor),
        gapStepsMajor: pick(u.gapStepsMajor, base.gapStepsMajor),
        kEpley: pick(u.kEpley, base.kEpley),
    };
};
