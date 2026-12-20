import type { ExerciseSelect } from '@/db/schema/exercise';
import { getSecondLevelMuscleValue, getTopLevelMuscleValue } from '@/constants/muscles';

import type { ExerciseClass } from './defaults';

export type ClassifiableExercise = Pick<
    ExerciseSelect,
    'name' | 'equipment' | 'primaryMuscleGroups' | 'tracking'
>;

/**
 * Rule-based default class (the "auto" layer). It covers catalogue, user and imported
 * exercises alike. Where it is wrong for a catalogue exercise, add an entry to
 * assets/data/exercise-class-overrides.json instead of a special case here.
 *
 * Returns null for exercises without a weight: the engine needs a load to progress.
 */

/** Free weights and the like, loaded heavily enough for 6–8 reps with 2.5 kg steps. */
const COMPOUND_EQUIPMENT = new Set([
    'barbell',
    'olympic barbell',
    'trap bar',
    'smith machine',
    'dumbbell',
    'weighted',
]);

const COMPOUND_MOVEMENT =
    /\b(squats?|deadlifts?|bench press|(?:overhead|military|shoulder|push|incline|decline|floor|chest|hammer|arnold|neck|alternate|palms? in|one arm) press|rows?|lunges?|hip thrusts?|good mornings?|pull-?ups?|chin-?ups?|dips?|clean|snatch|step-?ups?|thrusters?)\b/;

/** Movement words that make an exercise single-joint, whatever the equipment. */
const NOT_COMPOUND =
    /\b(calf|calves|curl|extension|raise|fly|flye|kickback|shrug|wrist|jump|plyo|sissy|upright|exercise ball)\b/;

const SMALL_MOVEMENT =
    /\b(lateral raise|side raise|front raise|y-?raise|rear delt|rear deltoid|reverse fly|reverse flye|face pull|wrist|(?:external|internal) rotation)\b/;

const hasWord = (name: string, pattern: RegExp) => pattern.test(name);

export const classify = (ex: ClassifiableExercise): ExerciseClass | null => {
    if (!ex.tracking.includes('weight')) return null;

    const name = ex.name.toLowerCase();
    const equipment = (ex.equipment ?? []).map((item) => item.toLowerCase());
    const primary = ex.primaryMuscleGroups ?? [];

    if (hasWord(name, SMALL_MOVEMENT)) return 'isolation_small';
    if (primary.some((muscle) => getSecondLevelMuscleValue(muscle) === 'forearms')) {
        return 'isolation_small';
    }
    if (
        /\braise\b/.test(name) &&
        primary.length > 0 &&
        primary.every((muscle) => getTopLevelMuscleValue(muscle) === 'shoulders')
    ) {
        return 'isolation_small';
    }

    if (
        hasWord(name, COMPOUND_MOVEMENT) &&
        !hasWord(name, NOT_COMPOUND) &&
        equipment.some((item) => COMPOUND_EQUIPMENT.has(item))
    ) {
        return 'compound';
    }

    return 'secondary';
};
