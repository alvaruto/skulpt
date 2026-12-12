import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { getPreviousSessionNote } from '@/crud/session-note';
import { WorkoutExerciseSelect } from '@/db/schema';

import { useUpdateWorkoutExercise, useWorkout } from './use-workouts';

type DraftState = {
    drafts: Record<string, string>;
    setDraft: (id: string, text: string) => void;
    clearDraft: (id: string) => void;
};

/**
 * Notes being written, by workout exercise. Kept outside the component so a text isn't lost when
 * its block is remounted, and is shared by the workout list and the exercise screen.
 */
const useDraftStore = create<DraftState>()((set) => ({
    drafts: {},
    setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text } })),
    clearDraft: (id) =>
        set((s) => {
            const drafts = { ...s.drafts };
            delete drafts[id];
            return { drafts };
        }),
}));

export const useSessionNote = (workoutExercise: WorkoutExerciseSelect) => {
    const { id, workoutId, exerciseId } = workoutExercise;
    const queryClient = useQueryClient();
    const { mutateAsync: updateWorkoutExercise } = useUpdateWorkoutExercise();
    const [isSaving, setIsSaving] = useState(false);

    const { data: workout } = useWorkout(workoutId);
    const isFinished = workout?.status === 'completed' || workout?.status === 'cancelled';
    const before = workout?.startedAt ?? null;

    const { data: previous = null } = useQuery({
        queryKey: ['session-note', 'previous', exerciseId, workoutId, before?.getTime() ?? null],
        queryFn: () => getPreviousSessionNote({ exerciseId, workoutId, before }),
        enabled: !!workout && !isFinished,
    });

    const draft = useDraftStore((s) => s.drafts[id]);
    const setStoredDraft = useDraftStore((s) => s.setDraft);
    const clearStoredDraft = useDraftStore((s) => s.clearDraft);

    const setDraft = useCallback((text: string) => setStoredDraft(id, text), [id, setStoredDraft]);
    const cancel = useCallback(() => clearStoredDraft(id), [id, clearStoredDraft]);

    /** On failure the editor stays open with its text (the error is reported by the CRUD). */
    const save = async () => {
        if (isSaving || draft === undefined) return;
        setIsSaving(true);
        try {
            await updateWorkoutExercise({ id, updates: { notes: draft.trim() || null } });
            // Wait for the new text, so the old one doesn't flash when the editor closes.
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['workout-details', workoutId] }),
                queryClient.invalidateQueries({ queryKey: ['workout-exercises', workoutId] }),
                queryClient.invalidateQueries({ queryKey: ['exercise-history', exerciseId] }),
                queryClient.invalidateQueries({ queryKey: ['session-note'] }),
            ]);
            clearStoredDraft(id);
        } catch {
            // Keep the draft.
        } finally {
            setIsSaving(false);
        }
    };

    return {
        note: workoutExercise.notes?.trim() ?? '',
        previous: isFinished ? null : previous,
        isReady: !!workout,
        isFinished,
        /** undefined while not editing. */
        draft,
        setDraft,
        cancel,
        save,
        isSaving,
    };
};
