import { describe, expect, it } from '@jest/globals';

import catalog from '../../assets/data/exercise-catalog.json';

import {
    musclesForGroup,
    normalizeExerciseName,
    parseRange,
    parseTrueLiftBackup,
    parseTrueLiftDate,
    TRUELIFT_CATALOG_IDS,
} from './truelift';

const entry = (over: object = {}) => ({
    ejercicio: 'Press inventado',
    kg: 40,
    reps: [10, 9],
    rir: [2, 0],
    obs: '',
    ...over,
});

const backup = (over: object = {}) =>
    JSON.stringify({ logs: [], planMod: [], nutricion: { pesajes: [] }, ...over });

describe('truelift', () => {
    it('reads single values and ranges with any dash', () => {
        expect(parseRange('2')).toEqual({ min: 2, max: 2 });
        expect(parseRange(0)).toEqual({ min: 0, max: 0 });
        expect(parseRange('1–2')).toEqual({ min: 1, max: 2 });
        expect(parseRange('1 — 2')).toEqual({ min: 1, max: 2 });
        expect(parseRange('10-8')).toEqual({ min: 8, max: 10 });
        for (const bad of ['', 'AMRAP', null, undefined]) {
            expect(parseRange(bad)).toEqual({ min: null, max: null });
        }
    });

    it('reads dates with microseconds as local time', () => {
        expect(parseTrueLiftDate('2026-01-02T18:30:15.123456')).toEqual(
            new Date(2026, 0, 2, 18, 30, 15, 123),
        );
        expect(parseTrueLiftDate('2026-01-02')).toEqual(new Date(2026, 0, 2));
        expect(parseTrueLiftDate('2026-02-31')).toBeNull();
        expect(parseTrueLiftDate('soon')).toBeNull();
    });

    it('counts the start back from the save time and keeps sets, RIR, targets and notes', () => {
        const { workouts } = parseTrueLiftBackup(
            backup({
                logs: [
                    {
                        fecha: '2026-01-02T18:30:00.000000',
                        dia: 'Día X',
                        duracionMin: 45,
                        entradas: [
                            entry({
                                kg: '12,5',
                                obs: ' bien ',
                                reps: ['10', null, 8],
                                rir: [0, null, 1],
                                prescripcion: { reps: '12', rir: '3' },
                                objetivoDia: { reps: '10', rir: '1–2' },
                            }),
                            entry({ prescripcion: { reps: '8-10', rir: '2' } }),
                            entry({ kg: 0 }),
                        ],
                    },
                ],
            }),
        );
        expect(workouts).toHaveLength(1);
        expect(workouts[0].start).toEqual(new Date(2026, 0, 2, 17, 45));
        expect(workouts[0].end).toEqual(new Date(2026, 0, 2, 18, 30));
        const [first, second, third] = workouts[0].exercises;
        expect(first).toEqual({
            name: 'Press inventado',
            note: 'bien',
            reps: { min: 10, max: 10 },
            rir: { min: 1, max: 2 },
            sets: [
                { weight: 12.5, reps: 10, rir: 0 },
                { weight: 12.5, reps: 8, rir: 1 },
            ],
        });
        expect(second.reps).toEqual({ min: 8, max: 10 });
        expect(second.note).toBeNull();
        expect(third.rir).toEqual({ min: null, max: null });
        expect(third.sets[0].weight).toBe(0);
    });

    it('leaves out unavailable exercises and workouts without sets', () => {
        const { workouts } = parseTrueLiftBackup(
            backup({
                logs: [
                    {
                        fecha: '2026-01-02T18:00:00',
                        entradas: [
                            entry({ noDisponible: true, kg: null, reps: [null], rir: [null] }),
                            entry({ ejercicio: 'Vacío', reps: [null] }),
                            entry(),
                        ],
                    },
                    { fecha: '2026-01-03T18:00:00', entradas: [entry({ reps: [] })] },
                    { fecha: 'bad', entradas: [entry()] },
                ],
            }),
        );
        expect(workouts.map((w) => w.exercises.map((e) => e.name))).toEqual([['Press inventado']]);
    });

    it('estimates a missing duration from workouts of the same day type', () => {
        const log = (day: number, dia: string, duracionMin?: number) => ({
            fecha: `2026-01-0${day}T18:00:00`,
            dia,
            duracionMin,
            entradas: [entry()],
        });
        const { workouts } = parseTrueLiftBackup(
            backup({
                logs: [
                    log(5, 'A'),
                    log(1, 'A', 40),
                    log(2, 'A', 50),
                    log(3, 'A', 90),
                    log(4, 'B', 10),
                ],
            }),
        );
        const last = workouts[workouts.length - 1];
        expect(last.end.getTime() - last.start.getTime()).toBe(50 * 60_000);
    });

    it('builds ordered routines and weigh-ins', () => {
        const { routines, weighIns, groups } = parseTrueLiftBackup(
            backup({
                planMod: [
                    { dia: 'A', orden: 2, ejercicio: 'Dos', grupo: 'Core', series: 2, rir: '1–2' },
                    { dia: 'A', orden: 1, ejercicio: 'Uno', series: '3', reps: '10' },
                    { dia: 'B', orden: 1, ejercicio: 'Tres', descansoMin: 1.5 },
                ],
                nutricion: {
                    pesajes: [
                        { fecha: '2026-01-03', pesoKg: '70,5' },
                        { fecha: '2026-01-01', pesoKg: 71 },
                        { fecha: '2026-01-02', pesoKg: null },
                    ],
                },
            }),
        );
        expect(routines.map((r) => [r.name, r.exercises.map((e) => e.name)])).toEqual([
            ['A', ['Uno', 'Dos']],
            ['B', ['Tres']],
        ]);
        expect(routines[0].exercises[0]).toMatchObject({ sets: 3, reps: { min: 10, max: 10 } });
        expect(routines[0].exercises[0].restTime).toBeNull();
        expect(routines[1].exercises[0].restTime).toBe(90);
        expect(groups.get('dos')).toBe('Core');
        expect(weighIns).toEqual([
            { day: '2026-01-01', recordedAt: new Date(2026, 0, 1, 8), kg: 71 },
            { day: '2026-01-03', recordedAt: new Date(2026, 0, 3, 8), kg: 70.5 },
        ]);
    });

    it('refuses other files', () => {
        for (const bad of [
            'title,start_time',
            '[]',
            '{}',
            '{"logs":[]}',
            '{"logs":[{"a":1}],"planMod":[]}',
        ]) {
            expect(() => parseTrueLiftBackup(bad)).toThrow();
        }
    });

    it('maps exercises to existing built-in ones, with normalised keys', () => {
        const ids = new Set(catalog.exercises.map((e) => e.id));
        for (const [name, id] of Object.entries(TRUELIFT_CATALOG_IDS)) {
            expect([name, ids.has(id)]).toEqual([name, true]);
            expect(normalizeExerciseName(name)).toBe(name);
        }
        expect(normalizeExerciseName('  Elevación  Lateral ')).toBe('elevacion lateral');
        expect(musclesForGroup('Isquios/glúteo')).toEqual(['hamstrings', 'glutes']);
        expect(musclesForGroup('Otro')).toBeNull();
    });
});
