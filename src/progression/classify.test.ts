import { describe, expect, it } from '@jest/globals';

import catalog from '../../assets/data/exercise-catalog.json';

import { classify, type ClassifiableExercise } from './classify';

const ex = (
    name: string,
    equipment: string[],
    primary: string[] = [],
    tracking: ClassifiableExercise['tracking'] = ['weight', 'reps'],
): ClassifiableExercise => ({ name, equipment, primaryMuscleGroups: primary, tracking });

describe('classify', () => {
    it.each([
        ['Barbell Bench Press', ['barbell'], 'compound'],
        ['Barbell Full Squat', ['barbell'], 'compound'],
        ['Barbell Deadlift', ['barbell'], 'compound'],
        ['Barbell Standing Wide Military Press', ['barbell'], 'compound'],
        ['Barbell Bent Over Row', ['barbell'], 'compound'],
        ['Dumbbell Incline Bench Press', ['dumbbell'], 'compound'],
        ['Weighted Pull-Up', ['weighted'], 'compound'],
        ['Trap Bar Deadlift', ['trap bar'], 'compound'],
        ['Cable Seated Row', ['cable'], 'secondary'],
        ['Lever Chest Press', ['leverage machine'], 'secondary'],
        ['Sled 45° Leg Press', ['sled machine'], 'secondary'],
        ['Cable Curl', ['cable'], 'secondary'],
        ['Barbell Upright Row', ['barbell'], 'secondary'],
        ['Barbell Standing Calf Raise', ['barbell'], 'secondary'],
        ['Barbell Jump Squat', ['barbell'], 'secondary'],
        ['Kettlebell Goblet Squat', ['kettlebell'], 'secondary'],
        ['Dumbbell Lateral Raise', ['dumbbell'], 'isolation_small'],
        ['Cable Lateral Raise', ['cable'], 'isolation_small'],
        ['Dumbbell Reverse Fly', ['dumbbell'], 'isolation_small'],
        ['Cable Standing Rear Delt Row (With Rope)', ['cable'], 'isolation_small'],
        ['Barbell Wrist Curl', ['barbell'], 'isolation_small'],
    ])('%s → %s', (name, equipment, expected) => {
        expect(classify(ex(name, equipment as string[]))).toBe(expected);
    });

    it('uses muscles when the name says nothing', () => {
        expect(classify(ex('Dumbbell Raise', ['dumbbell'], ['shoulders']))).toBe('isolation_small');
        expect(classify(ex('Dumbbell Raise', ['dumbbell'], []))).toBe('secondary');
        expect(classify(ex('My Grip Thing', ['dumbbell'], ['forearms']))).toBe('isolation_small');
    });

    it('is case-insensitive, for user-typed names', () => {
        expect(classify(ex('back squat', ['Barbell']))).toBe('compound');
    });

    it('returns null without a weight to progress', () => {
        expect(classify(ex('Pull-Up', ['body weight'], ['lats'], ['reps']))).toBeNull();
        expect(classify(ex('Plank', ['body weight'], ['abs'], ['time']))).toBeNull();
    });

    /**
     * Every catalogue exercise and its rule-based class, sorted by id. A rule change shows
     * up here as the list of exercises it reclassifies: review it before updating the
     * snapshot (`bun run test -u`).
     */
    it('classifies the catalogue (snapshot)', () => {
        const lines = catalog.exercises
            .map((entry) => ({
                id: entry.id,
                name: entry.name,
                cls: classify({
                    name: entry.name,
                    equipment: entry.equipment,
                    primaryMuscleGroups: entry.primary,
                    tracking: entry.tracking as ClassifiableExercise['tracking'],
                }),
            }))
            .filter((row) => row.cls !== null)
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((row) => `${row.id}  ${row.cls}  ${row.name}`);

        expect(lines).toMatchSnapshot();
    });
});
