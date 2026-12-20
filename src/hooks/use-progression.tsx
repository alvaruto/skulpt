import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
    getExerciseProgression,
    resetExerciseProgression,
    updateExerciseProgression,
    type ExerciseProgressionPatch,
} from '@/crud/progression';
import { updateWorkoutExercise } from '@/crud/workout';
import {
    getPrescriptions,
    getRebaseQuestion,
    type ProgressionExercise,
} from '@/services/progression';
import { appAlert } from '@/stores/dialog';

/** Every progression query starts with this key; invalidate it when logged sets change. */
export const PROGRESSION_KEY = ['progression'];

/** Today's prescriptions, by exercise id (exercises the engine doesn't manage are missing). */
export const usePrescriptions = (exerciseIds: string[]) => {
    const ids = Array.from(new Set(exerciseIds)).sort();
    return useQuery({
        queryKey: [...PROGRESSION_KEY, 'prescriptions', ids],
        queryFn: () => getPrescriptions(ids),
        enabled: ids.length > 0,
    });
};

export const usePrescription = (exerciseId: string | undefined) => {
    const query = usePrescriptions(exerciseId ? [exerciseId] : []);
    return { ...query, data: exerciseId ? (query.data?.get(exerciseId) ?? null) : null };
};

export const useExerciseProgression = (exerciseId: string | undefined) =>
    useQuery({
        queryKey: [...PROGRESSION_KEY, 'settings', exerciseId],
        queryFn: () => getExerciseProgression(exerciseId!),
        enabled: !!exerciseId,
    });

export const useUpdateExerciseProgression = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({
            exerciseId,
            patch,
        }: {
            exerciseId: string;
            patch: ExerciseProgressionPatch;
        }) => updateExerciseProgression(exerciseId, patch),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRESSION_KEY }),
    });
};

export const useResetExerciseProgression = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (exerciseId: string) => resetExerciseProgression(exerciseId),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRESSION_KEY }),
    });
};

/**
 * SPEC §6.1, live: before completing a working set whose weight is far from the plan, ask
 * whether it is the new working weight. Resolves true to go on (no question, or "yes", which
 * is remembered for the exercise in this workout), false to leave the set unchecked so the
 * weight can be fixed.
 */
export const useConfirmRebase = () => {
    const { t } = useTranslation(['screens']);
    const queryClient = useQueryClient();

    return useCallback(
        async ({
            workoutExerciseId,
            exercise,
            setType,
            weight,
        }: {
            workoutExerciseId: string;
            exercise: ProgressionExercise;
            setType: string | null | undefined;
            weight: number | null | undefined;
        }): Promise<boolean> => {
            const question = await getRebaseQuestion(workoutExerciseId, exercise, setType, weight);
            if (!question) return true;

            const params = { ns: 'screens', ...question };
            const confirmed = await new Promise<boolean>((resolve) => {
                appAlert(
                    t('progression.confirm.title', params),
                    t('progression.confirm.message', params),
                    [
                        {
                            text: t('progression.confirm.no', params),
                            style: 'cancel',
                            onPress: () => resolve(false),
                        },
                        {
                            text: t('progression.confirm.yes', params),
                            onPress: () => resolve(true),
                        },
                    ],
                    { cancelable: true, onDismiss: () => resolve(false) },
                );
            });
            if (!confirmed) return false;

            await updateWorkoutExercise(workoutExerciseId, { rebaseConfirmed: true });
            queryClient.invalidateQueries({ queryKey: ['workout-details'] });
            queryClient.invalidateQueries({ queryKey: PROGRESSION_KEY });
            return true;
        },
        [t, queryClient],
    );
};
