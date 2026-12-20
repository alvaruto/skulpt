import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { TrendingUp } from 'lucide-react-native';

import { HStack } from '@/components/primitives/hstack';
import { Text } from '@/components/primitives/text';
import { ExerciseSelect, WorkoutExerciseSelect } from '@/db/schema';
import { explain } from '@/progression/explain';

interface ProgressionReasonProps {
    exercise: Pick<ExerciseSelect, 'weightUnits'>;
    workoutExercise: Pick<WorkoutExerciseSelect, 'progressionReason' | 'repMax'>;
    /** In the workout list: no outer margins. */
    inList?: boolean;
}

const styles = StyleSheet.create((theme) => ({
    row: (inList: boolean) => ({
        alignItems: 'flex-start',
        gap: theme.space(1.5),
        marginHorizontal: inList ? 0 : theme.space(4),
        marginBottom: inList ? 0 : theme.space(3),
    }),
    icon: {
        marginTop: 2,
    },
    text: {
        flex: 1,
        fontSize: theme.fontSize.sm.fontSize,
        color: theme.colors.typography,
        opacity: 0.6,
    },
}));

/** Why the progression engine prescribed today's load and reps (SPEC §8). */
export const ProgressionReason: FC<ProgressionReasonProps> = ({
    exercise,
    workoutExercise,
    inList = false,
}) => {
    const { t } = useTranslation(['screens']);
    const { theme } = useUnistyles();
    const reason = workoutExercise.progressionReason;
    if (!reason) return null;

    const { key, params } = explain(reason, workoutExercise.repMax ?? 0);
    return (
        <HStack style={styles.row(inList)}>
            <TrendingUp size={14} color={theme.colors.accent} style={styles.icon} />
            <Text style={styles.text}>
                {t(key, { ns: 'screens', ...params, unit: exercise.weightUnits ?? 'kg' })}
            </Text>
        </HStack>
    );
};
