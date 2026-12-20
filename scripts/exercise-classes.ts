/**
 * Prints every weighted catalogue exercise with its progression class, as CSV, for
 * reviewing the rules and curating assets/data/exercise-class-overrides.json.
 *
 *   bun run exercise-classes > classes.csv
 */
import catalog from '../assets/data/exercise-catalog.json';
import type { ClassifiableExercise } from '../src/progression/classify';
import { resolveExerciseClass } from '../src/progression/exercise-class';

const csv = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

console.log('id,name,equipment,primary,class,source');
for (const entry of catalog.exercises) {
    const resolved = resolveExerciseClass({
        id: entry.id,
        name: entry.name,
        equipment: entry.equipment,
        primaryMuscleGroups: entry.primary,
        tracking: entry.tracking as ClassifiableExercise['tracking'],
    });
    if (!resolved) continue;
    console.log(
        [
            entry.id,
            entry.name,
            entry.equipment.join(' + '),
            entry.primary.join(' + '),
            resolved.exerciseClass,
            resolved.source,
        ]
            .map(csv)
            .join(','),
    );
}
