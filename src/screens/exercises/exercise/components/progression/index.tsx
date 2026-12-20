import { FC } from 'react';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react-native';

import type { ExerciseSelect } from '@/db/schema';
import type { ExerciseProgressionSelect } from '@/db/schema/progression';
import type { ExerciseProgressionPatch } from '@/crud/progression';
import { Box } from '@/components/primitives/box';
import { HStack } from '@/components/primitives/hstack';
import { Pressable } from '@/components/primitives/pressable';
import { Text } from '@/components/primitives/text';
import { VStack } from '@/components/primitives/vstack';
import {
    useExerciseProgression,
    usePrescription,
    useResetExerciseProgression,
    useUpdateExerciseProgression,
} from '@/hooks/use-progression';
import { EXERCISE_CLASSES, MAX_RIR_SETTING } from '@/progression/defaults';
import { explain } from '@/progression/explain';
import { fromMilli, toMilli } from '@/progression/loads';

interface ProgressionProps {
    exercise: ExerciseSelect;
}

type NumericField = 'repMin' | 'repMax' | 'targetRir' | 'progressRir' | 'loadStepG';

const styles = StyleSheet.create((theme) => ({
    container: {
        paddingHorizontal: theme.space(4),
    },
    card: {
        borderRadius: theme.space(5),
        backgroundColor: theme.colors.foreground,
        padding: theme.space(4),
        gap: theme.space(3),
    },
    label: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: theme.fontWeight.semibold.fontWeight,
        color: theme.colors.typography,
        opacity: 0.65,
    },
    next: {
        fontSize: 22,
        lineHeight: 28,
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: theme.colors.typography,
    },
    reason: {
        fontSize: theme.fontSize.sm.fontSize,
        color: theme.colors.typography,
        opacity: 0.65,
    },
    divider: {
        height: 1,
        backgroundColor: theme.colors.background,
        marginVertical: theme.space(1),
    },
    segmented: {
        height: theme.space(9),
        padding: 2,
        borderRadius: theme.space(2.5),
        backgroundColor: theme.colors.background,
        gap: 2,
    },
    segment: (active: boolean) => ({
        flex: 1,
        height: '100%',
        borderRadius: theme.space(2),
        backgroundColor: active ? theme.colors.neutral[700] : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    }),
    segmentText: (active: boolean) => ({
        fontSize: 13,
        fontWeight: theme.fontWeight.semibold.fontWeight,
        color: theme.colors.typography,
        opacity: active ? 1 : 0.65,
    }),
    row: {
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: theme.space(11),
    },
    rowLabel: {
        flex: 1,
        fontSize: theme.fontSize.default.fontSize,
        color: theme.colors.typography,
    },
    stepper: {
        alignItems: 'center',
        gap: theme.space(2),
    },
    stepButton: (disabled: boolean) => ({
        width: theme.space(9),
        height: theme.space(9),
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.background,
        opacity: disabled ? 0.35 : 1,
    }),
    value: (custom: boolean) => ({
        minWidth: theme.space(14),
        textAlign: 'center',
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: custom ? theme.colors.accent : theme.colors.typography,
    }),
    reset: {
        alignSelf: 'flex-start',
        paddingVertical: theme.space(1),
    },
    resetText: {
        fontSize: theme.fontSize.sm.fontSize,
        fontWeight: theme.fontWeight.semibold.fontWeight,
        color: theme.colors.accent,
    },
}));

const formatNumber = (value: number) => String(Math.round(value * 100) / 100);

/**
 * The progression engine for one exercise: what comes next and why, and the settings it
 * uses (SPEC §3, §4). A value the user changed shows in the accent colour; "Reset" goes
 * back to the class defaults.
 */
export const Progression: FC<ProgressionProps> = ({ exercise }) => {
    const { t } = useTranslation(['screens']);
    const { theme } = useUnistyles();
    const { data: prescription } = usePrescription(exercise.id);
    const { data: settings } = useExerciseProgression(exercise.id);
    const { mutate: update } = useUpdateExerciseProgression();
    const { mutate: reset } = useResetExerciseProgression();

    if (!prescription) return null;

    const { config } = prescription;
    const unit = exercise.weightUnits ?? 'kg';
    const reason = explain(prescription.reason, prescription.repTarget);
    const isCustom = (field: keyof ExerciseProgressionSelect) => settings?.[field] != null;
    const hasCustom =
        !!settings &&
        Object.entries(settings).some(
            ([key, value]) =>
                !['exerciseId', 'createdAt', 'updatedAt'].includes(key) && value != null,
        );

    const set = (patch: ExerciseProgressionPatch) => update({ exerciseId: exercise.id, patch });

    const rows: {
        field: NumericField;
        label: string;
        value: number;
        display: string;
        step: number;
        min: number;
        max: number;
    }[] = [
        {
            field: 'repMin',
            label: t('progression.card.repMin', { ns: 'screens' }),
            value: config.repMin,
            display: String(config.repMin),
            step: 1,
            min: 1,
            max: config.repMax,
        },
        {
            field: 'repMax',
            label: t('progression.card.repMax', { ns: 'screens' }),
            value: config.repMax,
            display: String(config.repMax),
            step: 1,
            min: config.repMin,
            max: 50,
        },
        {
            field: 'targetRir',
            label: t('progression.card.targetRir', { ns: 'screens' }),
            value: config.targetRir,
            display: String(config.targetRir),
            step: 1,
            min: 0,
            max: MAX_RIR_SETTING,
        },
        {
            field: 'progressRir',
            label: t('progression.card.progressRir', { ns: 'screens' }),
            value: config.progressRir,
            display: `≥ ${config.progressRir}`,
            step: 1,
            min: 0,
            max: MAX_RIR_SETTING,
        },
        {
            field: 'loadStepG',
            label: t('progression.card.loadStep', { ns: 'screens' }),
            value: config.loadStepG,
            display: `${formatNumber(fromMilli(config.loadStepG))} ${unit}`,
            step: toMilli(unit === 'lb' ? 0.5 : 0.25),
            min: toMilli(unit === 'lb' ? 0.5 : 0.25),
            max: toMilli(unit === 'lb' ? 20 : 10),
        },
    ];

    return (
        <Box style={styles.container}>
            <VStack style={styles.card}>
                <Text style={styles.label}>{t('progression.card.next', { ns: 'screens' })}</Text>
                <Text style={styles.next}>
                    {prescription.load != null
                        ? t('progression.card.prescription', {
                              ns: 'screens',
                              load: formatNumber(prescription.load),
                              unit,
                              reps: prescription.repTarget,
                              rir: prescription.targetRir,
                          })
                        : t('progression.card.prescriptionNoLoad', {
                              ns: 'screens',
                              reps: prescription.repTarget,
                              rir: prescription.targetRir,
                          })}
                </Text>
                <Text style={styles.reason}>
                    {t(reason.key, { ns: 'screens', ...reason.params, unit })}
                </Text>

                <Box style={styles.divider} />

                <Text style={styles.label}>
                    {t('progression.card.class', {
                        ns: 'screens',
                        source: t(`progression.card.source.${config.classSource}`, {
                            ns: 'screens',
                        }),
                    })}
                </Text>
                <HStack style={styles.segmented}>
                    {EXERCISE_CLASSES.map((cls) => {
                        const active = config.exerciseClass === cls;
                        return (
                            <Pressable
                                key={cls}
                                style={styles.segment(active)}
                                onPress={() => !active && set({ exerciseClass: cls })}
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={styles.segmentText(active)} numberOfLines={1}>
                                    {t(`progression.card.classes.${cls}`, { ns: 'screens' })}
                                </Text>
                            </Pressable>
                        );
                    })}
                </HStack>

                <VStack>
                    {rows.map((row) => {
                        const down = Math.max(row.min, row.value - row.step);
                        const up = Math.min(row.max, row.value + row.step);
                        return (
                            <HStack key={row.field} style={styles.row}>
                                <Text style={styles.rowLabel}>{row.label}</Text>
                                <HStack style={styles.stepper}>
                                    <Pressable
                                        style={styles.stepButton(down === row.value)}
                                        disabled={down === row.value}
                                        onPress={() =>
                                            set({ [row.field]: down } as ExerciseProgressionPatch)
                                        }
                                        accessibilityLabel={`${row.label} −`}
                                    >
                                        <Minus size={16} color={theme.colors.typography} />
                                    </Pressable>
                                    <Text style={styles.value(isCustom(row.field))}>
                                        {row.display}
                                    </Text>
                                    <Pressable
                                        style={styles.stepButton(up === row.value)}
                                        disabled={up === row.value}
                                        onPress={() =>
                                            set({ [row.field]: up } as ExerciseProgressionPatch)
                                        }
                                        accessibilityLabel={`${row.label} +`}
                                    >
                                        <Plus size={16} color={theme.colors.typography} />
                                    </Pressable>
                                </HStack>
                            </HStack>
                        );
                    })}
                </VStack>

                {hasCustom && (
                    <Pressable style={styles.reset} onPress={() => reset(exercise.id)}>
                        <Text style={styles.resetText}>
                            {t('progression.card.reset', { ns: 'screens' })}
                        </Text>
                    </Pressable>
                )}
            </VStack>
        </Box>
    );
};
