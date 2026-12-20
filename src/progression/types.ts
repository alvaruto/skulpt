/**
 * Progression engine types (SPEC §5). Loads are integer thousandths of the exercise's weight
 * unit: grams for kg exercises, milli-pounds for lb exercises. The engine never mixes units.
 */

export type Outcome = 'PROGRESS' | 'HOLD' | 'MISS' | 'NO_DATA' | 'NEEDS_CONFIRMATION';

export type Flag =
    | 'REBASED'
    | 'COARSE_STEP'
    | 'COARSE_STEP_FORCED'
    | 'DELOAD'
    | 'STALLED'
    | 'GAP_MINOR'
    | 'GAP_MAJOR';

/** What the prescription says and why (SPEC §8). Turned into text by explain.ts. */
export type Reason =
    | { code: 'START' }
    | { code: 'REP_UP'; sets: number; reps: number; next: number }
    | { code: 'LOAD_UP'; reps: number; stepMilli: number; next: number }
    | { code: 'HOLD_RIR'; rir: number }
    | { code: 'HOLD_NO_RIR' }
    | { code: 'MISS'; misses: number; limit: number }
    | { code: 'DELOAD'; misses: number; loadMilli: number }
    | { code: 'COARSE_STEP'; cost: number; next: number }
    | { code: 'COARSE_STEP_FORCED'; next: number }
    | { code: 'NO_DATA' }
    | { code: 'NEEDS_CONFIRMATION'; loggedMilli: number; plannedMilli: number }
    | { code: 'GAP_MINOR' | 'GAP_MAJOR'; days: number; loadMilli: number };

export type ReasonCode = Reason['code'];

/** One completed working (or failure) set. Warm-ups and drop sets never reach the engine. */
export interface SetLog {
    /** null = no weight entered (counts as 0). */
    weightMilli: number | null;
    reps: number | null;
    rir: number | null;
}

export interface SessionLog {
    date: Date;
    /** Completed working sets, in the order they were done. */
    sets: SetLog[];
    /** Working sets planned for this session; null (older sessions) = every logged set counts. */
    prescribedSets: number | null;
    /** The user confirmed a weight far from the plan (SPEC §6.1), or the session predates the engine. */
    rebaseConfirmed: boolean;
}

export interface ExerciseState {
    /** null until the first session gives a weight (cold start, SPEC §6.7). */
    loadMilli: number | null;
    repTarget: number;
    misses: number;
    holds: number;
    lastSessionDate: Date | null;
}

export interface StepResult {
    state: ExerciseState;
    outcome: Outcome;
    flags: Flag[];
    reason: Reason;
}

export interface Prescription {
    /** null = no weight known yet: the user picks one. */
    loadMilli: number | null;
    repTarget: number;
    targetRir: number;
    reason: Reason;
    flags: Flag[];
    /** State after the last session, before the break adjustment. */
    state: ExerciseState;
}
