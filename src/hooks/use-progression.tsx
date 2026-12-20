import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
    getExerciseProgression,
    resetExerciseProgression,
    updateExerciseProgression,
    type ExerciseProgressionPatch,
} from '@/crud/progression';
import { getPrescriptions } from '@/services/progression';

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
