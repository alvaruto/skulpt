/**
 * Reads a TrueLift backup (JSON, Spanish keys) into plain workouts, routines and weigh-ins.
 * Pure: no database access, see crud/truelift for the import itself.
 */

export interface NumberRange {
    min: number | null;
    max: number | null;
}

export interface TrueLiftSet {
    weight: number | null;
    reps: number;
    rir: number | null;
}

export interface TrueLiftExercise {
    name: string;
    /** Target of that day; both ends null when TrueLift did not save one. */
    reps: NumberRange;
    rir: NumberRange;
    note: string | null;
    sets: TrueLiftSet[];
}

export interface TrueLiftWorkout {
    name: string;
    start: Date;
    end: Date;
    exercises: TrueLiftExercise[];
}

export interface TrueLiftRoutineExercise {
    name: string;
    sets: number;
    reps: NumberRange;
    rir: NumberRange;
    /** Seconds, null = the app's default. */
    restTime: number | null;
}

export interface TrueLiftRoutine {
    name: string;
    exercises: TrueLiftRoutineExercise[];
}

export interface TrueLiftWeighIn {
    /** "YYYY-MM-DD", also used to recognise a weigh-in that was already imported. */
    day: string;
    recordedAt: Date;
    kg: number;
}

export interface TrueLiftBackup {
    /** Oldest first. */
    workouts: TrueLiftWorkout[];
    routines: TrueLiftRoutine[];
    weighIns: TrueLiftWeighIn[];
    /** TrueLift muscle group ("Pectoral") by normalised exercise name, from the plan. */
    groups: Map<string, string>;
}

type Json = Record<string, unknown>;

const DEFAULT_DURATION_MIN = 60;
const DEFAULT_SETS = 3;
const WEIGH_IN_HOUR = 8;

const isObject = (value: unknown): value is Json =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const number = (value: unknown): number | null => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const raw = text(value).replace(',', '.');
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
};

export const normalizeExerciseName = (name: string): string =>
    name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** "2", "1–2", "8-10" or a number. */
export const parseRange = (value: unknown): NumberRange => {
    const single = number(value);
    if (single !== null) {
        const rounded = single >= 0 ? Math.round(single) : null;
        return { min: rounded, max: rounded };
    }
    const match = text(value).match(/^(\d+)\s*[-‐‑‒–—]\s*(\d+)$/);
    if (!match) return { min: null, max: null };
    const ends = [Number(match[1]), Number(match[2])];
    return { min: Math.min(...ends), max: Math.max(...ends) };
};

/** TrueLift dates are local time with microseconds, which not every JS engine parses. */
export const parseTrueLiftDate = (value: unknown): Date | null => {
    const match = text(value).match(
        /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?/,
    );
    if (!match) return null;
    const [, y, mo, d, h = '0', mi = '0', s = '0', fraction = ''] = match;
    const ms = Number(fraction.slice(0, 3).padEnd(3, '0'));
    const date = new Date(+y, +mo - 1, +d, +h, +mi, +s, ms);
    // Rejects dates that don't exist, such as 2026-02-31.
    return date.getMonth() === +mo - 1 && date.getDate() === +d ? date : null;
};

const median = (values: number[]): number | null => {
    if (values.length === 0) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const parseEntry = (entry: Json): TrueLiftExercise | null => {
    const name = text(entry.ejercicio);
    // "noDisponible" entries were planned but not done: they hold no sets.
    if (!name || entry.noDisponible === true) return null;

    const weight = number(entry.kg);
    const rirs = Array.isArray(entry.rir) ? entry.rir : [];
    const sets = (Array.isArray(entry.reps) ? entry.reps : []).flatMap((value, index) => {
        const reps = number(value);
        if (reps === null || reps < 0) return [];
        const rir = number(rirs[index]);
        return [{ weight, reps: Math.round(reps), rir: rir !== null && rir >= 0 ? rir : null }];
    });
    if (sets.length === 0) return null;

    const target = isObject(entry.objetivoDia)
        ? entry.objetivoDia
        : isObject(entry.prescripcion)
          ? entry.prescripcion
          : {};
    return {
        name,
        reps: parseRange(target.reps),
        rir: parseRange(target.rir),
        note: text(entry.obs) || null,
        sets,
    };
};

const parseWorkouts = (logs: Json[]): TrueLiftWorkout[] => {
    const parsed = logs.flatMap((log) => {
        const end = parseTrueLiftDate(log.fecha);
        const exercises = objects(log.entradas).flatMap((entry) => parseEntry(entry) ?? []);
        if (!end || exercises.length === 0) return [];
        const minutes = number(log.duracionMin);
        return [
            {
                name: text(log.dia) || 'TrueLift',
                end,
                minutes: minutes !== null && minutes > 0 ? minutes : null,
                exercises,
            },
        ];
    });

    const durations = (name?: string) =>
        parsed.flatMap((w) =>
            w.minutes !== null && (name === undefined || w.name === name) ? [w.minutes] : [],
        );

    return parsed
        .map(({ name, end, minutes, exercises }) => {
            const length =
                minutes ?? median(durations(name)) ?? median(durations()) ?? DEFAULT_DURATION_MIN;
            // The date is the moment the workout was saved, so the start is counted back from it.
            const start = new Date(end.getTime() - Math.round(length * 60_000));
            return { name, start, end, exercises };
        })
        .sort((a, b) => a.end.getTime() - b.end.getTime());
};

const parseRoutines = (plan: Json[]): TrueLiftRoutine[] => {
    const days = new Map<string, { order: number; exercise: TrueLiftRoutineExercise }[]>();
    plan.forEach((row, index) => {
        const day = text(row.dia);
        const name = text(row.ejercicio);
        if (!day || !name) return;
        const sets = number(row.series);
        const restMinutes = number(row.descansoMin);
        const list = days.get(day) ?? [];
        list.push({
            order: number(row.orden) ?? index,
            exercise: {
                name,
                sets: sets !== null && sets >= 1 ? Math.round(sets) : DEFAULT_SETS,
                reps: parseRange(row.reps),
                rir: parseRange(row.rir),
                restTime:
                    restMinutes !== null && restMinutes >= 0 ? Math.round(restMinutes * 60) : null,
            },
        });
        days.set(day, list);
    });

    return [...days].map(([name, rows]) => ({
        name,
        exercises: rows.sort((a, b) => a.order - b.order).map((row) => row.exercise),
    }));
};

const parseWeighIns = (rows: Json[]): TrueLiftWeighIn[] => {
    const byDay = new Map<string, TrueLiftWeighIn>();
    for (const row of rows) {
        const recordedAt = parseTrueLiftDate(row.fecha);
        const kg = number(row.pesoKg);
        if (!recordedAt || kg === null || kg <= 0) continue;
        const day = text(row.fecha).slice(0, 10);
        // Weigh-ins only have a day: file them in the morning.
        recordedAt.setHours(WEIGH_IN_HOUR, 0, 0, 0);
        byDay.set(day, { day, recordedAt, kg });
    }
    return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
};

/** Throws when the text is not a TrueLift backup. */
export const parseTrueLiftBackup = (content: string): TrueLiftBackup => {
    const data: unknown = JSON.parse(content.replace(/^﻿/, ''));
    if (
        !isObject(data) ||
        !Array.isArray(data.logs) ||
        !(Array.isArray(data.planMod) || isObject(data.nutricion)) ||
        (data.logs.length > 0 &&
            !data.logs.some((log) => isObject(log) && Array.isArray(log.entradas)))
    ) {
        throw new Error('Not a TrueLift backup');
    }

    const plan = objects(data.planMod);
    const groups = new Map<string, string>();
    for (const row of plan) {
        const name = text(row.ejercicio);
        const group = text(row.grupo);
        if (name && group) groups.set(normalizeExerciseName(name), group);
    }

    return {
        workouts: parseWorkouts(objects(data.logs)),
        routines: parseRoutines(plan),
        weighIns: parseWeighIns(
            objects(isObject(data.nutricion) ? data.nutricion.pesajes : undefined),
        ),
        groups,
    };
};

/**
 * Built-in exercise whose muscles, equipment, picture and instructions describe a TrueLift
 * exercise best. Keys are normalised names; the imported exercise keeps its own name.
 */
export const TRUELIFT_CATALOG_IDS: Record<string, string> = {
    'prensa 45°': 'exds00000000000000739',
    'remo con barra inclinado': 'exds00000000000000027',
    'press banca con barra': 'exds00000000000000025',
    'curl femoral sentado': 'exds00000000000000599',
    'dominada agarre neutro': 'exds00000000000000651',
    'elevacion lateral con mancuernas': 'exds00000000000000334',
    'gemelo de pie': 'exds00000000000000605',
    'crunch en polea': 'exds00000000000000175',
    'peso muerto rumano con barra': 'exds00000000000000085',
    'press inclinado con mancuernas': 'exds00000000000000314',
    'jalon al pecho agarre prono': 'exds00000000000000198',
    'jalon al pecho agarre neutro': 'exds00000000000000818',
    'sentadilla bulgara en smith': 'exds00000000000000768',
    'press militar de pie con barra': 'exds00000000000001457',
    'face pull con cuerda alto': 'exds00000000000000233',
    'fondos en paralelas': 'exds00000000000000251',
    'pallof press': 'exds00000000000000979',
    'sentadilla en smith': 'exds00000000000000770',
    'remo con mancuerna apoyado': 'exds00000000000000292',
    'press banca con mancuernas': 'exds00000000000000289',
    'hip thrust en smith': 'exds00000000000003562',
    'extension de cuadriceps': 'exds00000000000000585',
    'curl inclinado con mancuernas': 'exds00000000000000318',
    'peso muerto en smith': 'exds00000000000000752',
    'press de pecho en polea': 'exds00000000000002144',
    'remo sentado en polea': 'exds00000000000000861',
    'extension en cuerda en polea': 'exds00000000000000200',
    flexiones: 'exds00000000000000662',
};

const GROUP_MUSCLES: Record<string, string[]> = {
    pectoral: ['chest'],
    espalda: ['back'],
    hombro: ['shoulders'],
    biceps: ['biceps'],
    triceps: ['triceps'],
    cuadriceps: ['quads'],
    isquios: ['hamstrings'],
    gluteo: ['glutes'],
    gemelo: ['calves'],
    core: ['abs'],
};

/** "Isquios/glúteo" -> hamstrings, glutes. For exercises missing from the table above. */
export const musclesForGroup = (group: string | undefined): string[] | null => {
    if (!group) return null;
    const muscles = normalizeExerciseName(group)
        .split('/')
        .flatMap((part) => GROUP_MUSCLES[part.trim()] ?? []);
    return muscles.length > 0 ? muscles : null;
};
