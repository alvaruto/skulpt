import { describe, expect, it } from '@jest/globals';

import catalog from '../../assets/data/exercise-catalog.json';

import { classify, type ClassifiableExercise } from './classify';
import { CLASS_DEFAULTS, COMMON_DEFAULTS, isExerciseClass } from './defaults';
import {
    CURATED_OVERRIDES,
    resolveExerciseClass,
    resolveProgressionConfig,
    type ResolvableExercise,
} from './exercise-class';

const catalogById = new Map(catalog.exercises.map((entry) => [entry.id, entry]));

const fromCatalog = (id: string): ResolvableExercise => {
    const entry = catalogById.get(id)!;
    return {
        id: entry.id,
        name: entry.name,
        equipment: entry.equipment,
        primaryMuscleGroups: entry.primary,
        tracking: entry.tracking as ClassifiableExercise['tracking'],
    };
};

const bench: ResolvableExercise = {
    id: 'user-bench',
    name: 'Bench Press',
    equipment: ['barbell'],
    primaryMuscleGroups: ['chest'],
    tracking: ['weight', 'reps'],
};

describe('curated overrides file', () => {
    const entries = Object.entries(CURATED_OVERRIDES);

    it.each(entries)('%s is a valid, needed exception', (id, override) => {
        const entry = catalogById.get(id);
        // The id exists in the catalogue…
        expect(entry).toBeDefined();
        // …and still names the same exercise (catches ids shifting when the catalogue is regenerated).
        expect(entry!.name).toBe(override.name);
        expect(isExerciseClass(override.class)).toBe(true);
        expect(override.reason.trim()).not.toBe('');
        // Only exceptions: an entry that agrees with the rules is noise and must be removed.
        expect(classify(fromCatalog(id))).not.toBe(override.class);
    });
});

describe('resolveExerciseClass', () => {
    it('falls back to the rules', () => {
        expect(resolveExerciseClass(bench)).toEqual({ exerciseClass: 'compound', source: 'auto' });
    });

    it('prefers the curated patch over the rules', () => {
        const [id, override] = Object.entries(CURATED_OVERRIDES)[0];
        expect(resolveExerciseClass(fromCatalog(id))).toEqual({
            exerciseClass: override.class,
            source: 'curated',
        });
    });

    it("prefers the user's choice over everything", () => {
        const [id] = Object.entries(CURATED_OVERRIDES)[0];
        expect(resolveExerciseClass(fromCatalog(id), { exerciseClass: 'isolation_small' })).toEqual(
            { exerciseClass: 'isolation_small', source: 'user' },
        );
        expect(resolveExerciseClass(bench, { exerciseClass: null })?.source).toBe('auto');
    });

    it('lets the user classify an exercise the rules skip', () => {
        const plank = {
            ...bench,
            name: 'Plank',
            tracking: ['time'] as ClassifiableExercise['tracking'],
        };
        expect(resolveExerciseClass(plank)).toBeNull();
        expect(resolveExerciseClass(plank, { exerciseClass: 'secondary' })?.source).toBe('user');
    });
});

describe('resolveProgressionConfig', () => {
    it('uses the class defaults', () => {
        expect(resolveProgressionConfig(bench)).toEqual({
            ...COMMON_DEFAULTS,
            ...CLASS_DEFAULTS.compound,
            exerciseClass: 'compound',
            classSource: 'auto',
        });
    });

    it('applies user settings field by field, on top of the chosen class', () => {
        const config = resolveProgressionConfig(bench, {
            exerciseClass: 'isolation_small',
            repMax: 20,
            sets: null,
        });
        expect(config).toMatchObject({
            exerciseClass: 'isolation_small',
            classSource: 'user',
            repMin: 12,
            repMax: 20,
            sets: 3,
            loadStepG: 1250,
            kEpley: 30,
        });
    });

    it('doubles the default step for pound exercises (2.5 kg → 5 lb)', () => {
        expect(resolveProgressionConfig({ ...bench, weightUnits: 'lb' })?.loadStepG).toBe(5000);
        expect(
            resolveProgressionConfig({ ...bench, weightUnits: 'lb' }, { loadStepG: 2500 })
                ?.loadStepG,
        ).toBe(2500);
    });
});
