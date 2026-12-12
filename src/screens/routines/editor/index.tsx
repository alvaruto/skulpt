import { FC, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Modal, Pressable as RNPressable, TextInput } from 'react-native';
import { appAlert } from '@/stores/dialog';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Target, Timer, Trash2, X } from 'lucide-react-native';

import { ScrollView } from '@/components/primitives/scrollview';
import { Box } from '@/components/primitives/box';
import { VStack } from '@/components/primitives/vstack';
import { HStack } from '@/components/primitives/hstack';
import { Text } from '@/components/primitives/text';
import { Pressable } from '@/components/primitives/pressable';
import { ExerciseNotes } from '@/components/layout/exercise-notes';
import { ExerciseSelect, ExerciseSetSelect } from '@/db/schema';
import {
    getExercisesByIds,
    getLastTimeSets,
    RoutineExerciseDraft,
    RoutineSetDraft,
    toRoutineDrafts,
} from '@/crud/routine';
import { useRoutine, useSaveRoutine, useStartRoutine } from '@/hooks/use-routines';
import { useUpdateExercise } from '@/hooks/use-exercises';
import { useRunningWorkoutStatic } from '@/hooks/use-running-workout';
import { useRoutineDraftStore } from '@/stores/routine-draft';
import { useRestSettingsStore } from '@/stores/rest-settings';
import { nanoid } from '@/helpers/nanoid';
import { formatRepRange } from '@/helpers/workouts';
import { clampRir, formatRirRange } from '@/helpers/rir';
import {
    getLockedWeight,
    getWeightLeaderIndex,
    isWeightLockedType,
    lockSetWeights,
} from '@/helpers/weight-lock';

const REST_OPTIONS: (number | null)[] = [null, 60, 90, 120, 150, 180, 240, 0];
const RANGE_OPTIONS: [number, number][] = [
    [5, 8],
    [6, 8],
    [6, 10],
    [8, 10],
    [8, 12],
    [10, 12],
    [12, 15],
    [15, 20],
];
const RIR_OPTIONS: [number, number][] = [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
    [2, 2],
    [2, 3],
    [3, 3],
    [3, 4],
];

/** Working and failure sets follow the rep range; warm-ups and drop sets keep their own reps. */
const followsRange = (set: RoutineSetDraft) => set.type === 'working' || set.type === 'failure';

const formatClock = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const formatNumber = (value: number | null | undefined) => {
    if (value === null || value === undefined) return '';
    return String(Math.round(value * 100) / 100);
};

const styles = StyleSheet.create((theme, rt) => ({
    container: {
        flex: 1,
        backgroundColor: theme.colors.background,
    },
    header: {
        paddingTop: rt.insets.top + theme.space(2),
        paddingHorizontal: theme.space(4),
        paddingBottom: theme.space(3),
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: theme.space(2),
    },
    headerTitle: {
        flex: 1,
        textAlign: 'center',
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: theme.colors.typography,
    },
    pill: (accent: boolean) => ({
        height: theme.space(11),
        paddingHorizontal: theme.space(3.5),
        borderRadius: theme.radius.full,
        backgroundColor: accent ? theme.colors.accent : theme.colors.foreground,
        alignItems: 'center',
        justifyContent: 'center',
    }),
    pillText: (accent: boolean) => ({
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: accent ? theme.colors.onAccent : theme.colors.typography,
    }),
    content: {
        paddingHorizontal: theme.space(4),
        paddingTop: theme.space(2),
        paddingBottom: rt.insets.bottom + theme.space(30),
        gap: theme.space(3.5),
    },
    label: {
        fontSize: theme.fontSize.xs.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        letterSpacing: 1,
        color: theme.colors.typography,
        opacity: 0.6,
    },
    nameInput: {
        height: theme.space(13),
        paddingHorizontal: theme.space(4),
        borderRadius: theme.radius['2xl'],
        borderWidth: 2,
        borderColor: theme.colors.surfaceRaised,
        backgroundColor: theme.colors.foreground,
        color: theme.colors.typography,
        fontSize: theme.fontSize.xl.fontSize,
        fontWeight: theme.fontWeight.extrabold.fontWeight,
    },
    card: {
        backgroundColor: theme.colors.foreground,
        borderRadius: theme.radius['3xl'],
        padding: theme.space(3.5),
        gap: theme.space(2.5),
    },
    cardHeader: {
        alignItems: 'flex-start',
        gap: theme.space(1),
    },
    cardTitleBlock: {
        flex: 1,
        gap: theme.space(1.5),
    },
    exerciseName: {
        fontSize: theme.fontSize.lg.fontSize,
        fontWeight: theme.fontWeight.extrabold.fontWeight,
        color: theme.colors.typography,
    },
    exerciseNameInput: {
        minHeight: theme.space(12),
        paddingHorizontal: theme.space(3.5),
        paddingVertical: theme.space(2),
        textAlignVertical: 'center',
        borderRadius: theme.radius.xl,
        borderWidth: 2,
        borderColor: theme.colors.surfaceRaised,
        backgroundColor: theme.colors.background,
        color: theme.colors.typography,
        fontSize: theme.fontSize.lg.fontSize,
        fontWeight: theme.fontWeight.extrabold.fontWeight,
    },
    restChip: (custom: boolean) => ({
        alignSelf: 'flex-start',
        height: theme.space(7.5),
        paddingHorizontal: theme.space(2.5),
        borderRadius: theme.radius.full,
        backgroundColor: custom ? theme.colors.accentMuted : theme.colors.surfaceRaised,
        alignItems: 'center',
        gap: theme.space(1.5),
    }),
    chips: {
        flexWrap: 'wrap',
        gap: theme.space(1.5),
    },
    rangeCell: {
        height: theme.space(9),
        borderRadius: theme.radius.xl,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: theme.colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rangeCellText: {
        fontWeight: theme.fontWeight.semibold.fontWeight,
        color: theme.colors.typography,
        opacity: 0.55,
    },
    customRow: {
        alignItems: 'center',
        gap: theme.space(2),
    },
    customInput: {
        flex: 1,
        height: theme.space(12),
        borderRadius: theme.radius['2xl'],
        backgroundColor: theme.colors.surfaceRaised,
        color: theme.colors.typography,
        textAlign: 'center',
        fontSize: theme.fontSize.lg.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        paddingVertical: 0,
    },
    customDash: {
        fontSize: theme.fontSize.lg.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: theme.colors.typography,
    },
    customApply: {
        height: theme.space(12),
        paddingHorizontal: theme.space(5),
        borderRadius: theme.radius['2xl'],
        backgroundColor: theme.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
    },
    restChipText: (custom: boolean) => ({
        fontSize: theme.fontSize.sm.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: custom ? theme.colors.accent : theme.colors.typography,
    }),
    iconButton: {
        width: theme.space(9),
        height: theme.space(9),
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    gridRow: {
        alignItems: 'center',
        gap: theme.space(2),
    },
    colSet: { width: theme.space(9) },
    colPrev: { flex: 1 },
    colKg: { width: theme.space(16) },
    colReps: { width: theme.space(13) },
    colRemove: { width: theme.space(7) },
    gridHead: {
        fontSize: theme.fontSize['2xs'].fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        letterSpacing: 0.6,
        color: theme.colors.typography,
        opacity: 0.6,
        textAlign: 'center',
    },
    setBadge: {
        height: theme.space(8.5),
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
    },
    setBadgeText: {
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: theme.colors.typography,
    },
    prevText: {
        fontSize: theme.fontSize.sm.fontSize,
        color: theme.colors.typography,
        opacity: 0.5,
    },
    cell: {
        height: theme.space(9),
        borderRadius: theme.radius.xl,
        borderWidth: 2,
        borderColor: theme.colors.surfaceRaised,
        backgroundColor: theme.colors.background,
        color: theme.colors.typography,
        textAlign: 'center',
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.semibold.fontWeight,
        paddingVertical: 0,
    },
    repsCell: {
        // Same Pressable as the dashed range cell: Android keeps the dash unless it's reset.
        borderStyle: 'solid',
        alignItems: 'center',
        justifyContent: 'center',
    },
    lockedWeight: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    lockedWeightText: {
        color: theme.colors.typography,
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.semibold.fontWeight,
        opacity: 0.6,
    },
    repsCellText: {
        color: theme.colors.typography,
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.semibold.fontWeight,
    },
    addSet: {
        height: theme.space(10),
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
    },
    addSetText: {
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: theme.colors.typography,
    },
    addExercise: {
        height: theme.space(13),
        borderRadius: theme.radius.full,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: theme.colors.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyText: {
        textAlign: 'center',
        color: theme.colors.typography,
        opacity: 0.6,
    },
    footer: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: theme.space(4),
        paddingTop: theme.space(3),
        paddingBottom: rt.insets.bottom + theme.space(4),
        backgroundColor: theme.colors.background,
    },
    startButton: {
        height: theme.space(13),
        borderRadius: theme.radius['2xl'],
        backgroundColor: theme.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
    },
    startButtonText: {
        fontSize: theme.fontSize.default.fontSize,
        fontWeight: theme.fontWeight.extrabold.fontWeight,
        color: theme.colors.onAccent,
    },
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        justifyContent: 'flex-end',
    },
    sheet: {
        backgroundColor: theme.colors.foreground,
        borderTopLeftRadius: theme.radius['3xl'],
        borderTopRightRadius: theme.radius['3xl'],
        paddingTop: theme.space(2.5),
        paddingHorizontal: theme.space(4),
        paddingBottom: rt.insets.bottom + theme.space(6),
        gap: theme.space(3),
    },
    sheetHandle: {
        alignSelf: 'center',
        width: theme.space(10),
        height: theme.space(1),
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.border,
    },
    sheetTitle: {
        fontSize: theme.fontSize.lg.fontSize,
        fontWeight: theme.fontWeight.extrabold.fontWeight,
        color: theme.colors.typography,
    },
    sheetHint: {
        fontSize: theme.fontSize.sm.fontSize,
        color: theme.colors.typography,
        opacity: 0.6,
    },
    optionGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: theme.space(2),
    },
    option: (selected: boolean) => ({
        width: '23%',
        flexGrow: 1,
        height: theme.space(13),
        borderRadius: theme.radius['2xl'],
        backgroundColor: selected ? theme.colors.accent : theme.colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
    }),
    optionText: (selected: boolean) => ({
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: selected ? theme.colors.onAccent : theme.colors.typography,
    }),
    optionSub: (selected: boolean) => ({
        fontSize: theme.fontSize['2xs'].fontSize,
        color: selected ? theme.colors.onAccent : theme.colors.typography,
        opacity: 0.75,
    }),
}));

type NumberCellProps = {
    value: number | null;
    decimal: boolean;
    onChange: (value: number | null) => void;
    style: object;
    accessibilityLabel: string;
    autoFocus?: boolean;
    onBlur?: () => void;
};

const NumberCell: FC<NumberCellProps> = memo(
    ({ value, decimal, onChange, style, accessibilityLabel, autoFocus, onBlur }) => {
        const [text, setText] = useState(formatNumber(value));
        const lastValue = useRef(value);

        useEffect(() => {
            if (value !== lastValue.current) {
                lastValue.current = value;
                setText(formatNumber(value));
            }
        }, [value]);

        const handleChange = (next: string) => {
            const cleaned = next.replace(',', '.').replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '');
            setText(cleaned);
            const parsed =
                cleaned === '' ? null : decimal ? parseFloat(cleaned) : parseInt(cleaned, 10);
            const finalValue = parsed === null || Number.isNaN(parsed) ? null : parsed;
            lastValue.current = finalValue;
            onChange(finalValue);
        };

        return (
            <TextInput
                value={text}
                onChangeText={handleChange}
                keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
                selectTextOnFocus
                autoFocus={autoFocus}
                onBlur={onBlur}
                style={style}
                accessibilityLabel={accessibilityLabel}
            />
        );
    },
);
NumberCell.displayName = 'NumberCell';

const setLabel = (set: RoutineSetDraft, index: number, t: (k: string, o?: any) => string) => {
    if (set.type === 'warmup') return t('routines.editor.warmup', { ns: 'screens' });
    if (set.type === 'dropset') return t('routines.editor.dropset', { ns: 'screens' });
    if (set.type === 'failure') return t('routines.editor.failure', { ns: 'screens' });
    return String(index + 1);
};

const RoutineEditorScreen: FC = () => {
    const { t } = useTranslation(['screens', 'common']);
    const { theme } = useUnistyles();
    const { routineId } = useLocalSearchParams<{ routineId: string }>();
    const isNew = !routineId || routineId === 'new';

    const { data: details, isLoading } = useRoutine(isNew ? undefined : routineId);
    const saveRoutine = useSaveRoutine();
    const startRoutine = useStartRoutine();
    const { runningWorkout } = useRunningWorkoutStatic();
    const defaultRest = useRestSettingsStore((s) => s.defaultSeconds);
    const takePending = useRoutineDraftStore((s) => s.takePending);
    const { mutateAsync: updateExercise } = useUpdateExercise();

    const [name, setName] = useState('');
    const [drafts, setDrafts] = useState<RoutineExerciseDraft[]>([]);
    const [initialized, setInitialized] = useState(isNew);
    const [dirty, setDirty] = useState(false);
    const [restFor, setRestFor] = useState<string | null>(null);
    const [rangeFor, setRangeFor] = useState<string | null>(null);
    // Set whose reps cell opened the range sheet, and the set being typed as exact reps.
    const [rangeSetKey, setRangeSetKey] = useState<string | null>(null);
    const [exactFor, setExactFor] = useState<string | null>(null);
    // Closing the keyboard with Back doesn't blur the input on Android: end the typing there too.
    useEffect(() => {
        if (!exactFor) return;
        const sub = Keyboard.addListener('keyboardDidHide', () => setExactFor(null));
        return () => sub.remove();
    }, [exactFor]);
    const [rirFor, setRirFor] = useState<string | null>(null);
    // Typed in the rep range or the RIR sheet; only one of them is open at a time.
    const [customMin, setCustomMin] = useState('');
    const [customMax, setCustomMax] = useState('');
    // Edited exercise names (by exercise id), applied to the exercises on save.
    const [names, setNames] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    // Copy the saved routine into the editable draft once, during render (no effect needed).
    if (!initialized && details) {
        setName(details.routine.name);
        setDrafts(toRoutineDrafts(details));
        setInitialized(true);
    }

    const exerciseIds = useMemo(
        () => Array.from(new Set(drafts.map((d) => d.exerciseId))).sort(),
        [drafts],
    );
    const { data: exercises } = useQuery({
        queryKey: ['exercise', 'routine-editor', exerciseIds],
        queryFn: () => getExercisesByIds(exerciseIds),
        enabled: exerciseIds.length > 0,
    });
    const { data: lastTime } = useQuery({
        queryKey: ['exercise', 'routine-editor-last', exerciseIds],
        queryFn: () => getLastTimeSets(exerciseIds),
        enabled: exerciseIds.length > 0,
    });
    const exerciseMap = useMemo(
        () => new Map<string, ExerciseSelect>((exercises ?? []).map((e) => [e.id, e])),
        [exercises],
    );

    // Exercises picked in /select are appended when the editor regains focus.
    useFocusEffect(
        useCallback(() => {
            const ids = takePending();
            if (ids.length === 0) return;
            (async () => {
                const last = await getLastTimeSets(ids);
                const added: RoutineExerciseDraft[] = ids.map((id) => {
                    const prev = (last[id] ?? []) as ExerciseSetSelect[];
                    const sets: RoutineSetDraft[] =
                        prev.length > 0
                            ? prev.map((s) => ({
                                  key: nanoid(),
                                  type: s.type,
                                  weight: s.weight,
                                  reps: s.reps,
                                  time: s.time,
                                  distance: s.distance,
                              }))
                            : [0, 1, 2].map(() => ({
                                  key: nanoid(),
                                  type: 'working' as const,
                                  weight: null,
                                  reps: null,
                                  time: null,
                                  distance: null,
                              }));
                    return {
                        key: nanoid(),
                        exerciseId: id,
                        restTime: null,
                        repMin: null,
                        repMax: null,
                        rirMin: null,
                        rirMax: null,
                        sets: lockSetWeights(sets),
                    };
                });
                setDrafts((prevDrafts) => [...prevDrafts, ...added]);
                setDirty(true);
            })();
        }, [takePending]),
    );

    const updateDraft = useCallback(
        (key: string, fn: (draft: RoutineExerciseDraft) => RoutineExerciseDraft) => {
            setDrafts((prev) => prev.map((d) => (d.key === key ? fn(d) : d)));
            setDirty(true);
        },
        [],
    );

    const moveDraft = useCallback((key: string, dir: -1 | 1) => {
        setDrafts((prev) => {
            const index = prev.findIndex((d) => d.key === key);
            const target = index + dir;
            if (index < 0 || target < 0 || target >= prev.length) return prev;
            const next = prev.slice();
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
        setDirty(true);
    }, []);

    const removeDraft = useCallback((key: string) => {
        setDrafts((prev) => prev.filter((d) => d.key !== key));
        setDirty(true);
    }, []);

    const leave = useCallback(() => {
        if (router.canGoBack()) router.back();
        else router.replace('/routines' as any);
    }, []);

    const confirmLeave = useCallback(() => {
        if (!dirty) {
            leave();
            return true;
        }
        appAlert(
            t('routines.editor.discardTitle', { ns: 'screens' }),
            t('routines.editor.discardDescription', { ns: 'screens' }),
            [
                { text: t('routines.editor.keep', { ns: 'screens' }), style: 'cancel' },
                {
                    text: t('routines.editor.discard', { ns: 'screens' }),
                    style: 'destructive',
                    onPress: leave,
                },
            ],
        );
        return true;
    }, [dirty, leave, t]);

    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', confirmLeave);
        return () => sub.remove();
    }, [confirmLeave]);

    const persist = useCallback(async () => {
        // A renamed exercise is renamed everywhere (history, other routines, library).
        const remap = new Map<string, string>();
        for (const [exerciseId, value] of Object.entries(names)) {
            const next = value.trim();
            const current = exerciseMap.get(exerciseId);
            if (!current || next.length === 0 || next === current.name) continue;
            const updated = await updateExercise({ id: exerciseId, updates: { name: next } });
            // A built-in exercise is copied on edit: point the routine at the copy.
            if (updated && updated.id !== exerciseId) remap.set(exerciseId, updated.id);
        }
        const exercisesToSave =
            remap.size > 0
                ? drafts.map((d) => {
                      const copyId = remap.get(d.exerciseId);
                      return copyId ? { ...d, exerciseId: copyId } : d;
                  })
                : drafts;
        const id = await saveRoutine.mutateAsync({
            routineId: isNew ? null : routineId!,
            name,
            exercises: exercisesToSave,
        });
        setNames({});
        setDirty(false);
        return id;
    }, [names, exerciseMap, updateExercise, saveRoutine, isNew, routineId, name, drafts]);

    const handleSave = useCallback(async () => {
        if (busy) return;
        try {
            setBusy(true);
            await persist();
            leave();
        } finally {
            setBusy(false);
        }
    }, [busy, persist, leave]);

    const handleStart = useCallback(async () => {
        if (busy) return;
        if (runningWorkout) {
            appAlert(
                t('routines.running.title', { ns: 'screens' }),
                t('routines.running.description', { ns: 'screens' }),
            );
            return;
        }
        try {
            setBusy(true);
            const id = await persist();
            const workoutId = await startRoutine.mutateAsync(id);
            router.replace(`/workout/${workoutId}`);
        } finally {
            setBusy(false);
        }
    }, [busy, runningWorkout, persist, startRoutine, t]);

    if (!isNew && (isLoading || !initialized)) return <Box style={styles.container} />;

    const restDraft = drafts.find((d) => d.key === restFor) ?? null;
    const restExerciseName = restDraft ? (exerciseMap.get(restDraft.exerciseId)?.name ?? '') : '';
    const rangeDraft = drafts.find((d) => d.key === rangeFor) ?? null;
    const rangeExerciseName = rangeDraft
        ? (exerciseMap.get(rangeDraft.exerciseId)?.name ?? '')
        : '';

    const rirDraft = drafts.find((d) => d.key === rirFor) ?? null;
    const rirExerciseName = rirDraft ? (exerciseMap.get(rirDraft.exerciseId)?.name ?? '') : '';

    const openRange = (draft: RoutineExerciseDraft, setKey: string | null = null) => {
        setCustomMin(draft.repMin != null ? String(draft.repMin) : '');
        setCustomMax(draft.repMax != null ? String(draft.repMax) : '');
        setRangeSetKey(setKey);
        setRangeFor(draft.key);
    };

    // "Exact reps": drop the range and open the keyboard on the reps cell that was tapped
    // (after the sheet has faded out, otherwise Android doesn't show the keyboard).
    const chooseExactReps = () => {
        const setKey = rangeSetKey;
        applyRange(null, null);
        if (setKey) setTimeout(() => setExactFor(setKey), 300);
    };

    const applyRange = (min: number | null, max: number | null) => {
        if (rangeDraft) {
            const lo = min ?? max;
            const hi = max ?? min;
            updateDraft(rangeDraft.key, (d) => ({
                ...d,
                repMin: lo != null && hi != null ? Math.min(lo, hi) : null,
                repMax: lo != null && hi != null ? Math.max(lo, hi) : null,
            }));
        }
        setRangeFor(null);
    };

    const parseCustom = (value: string) => {
        const n = parseInt(value, 10);
        return Number.isFinite(n) && n > 0 ? n : null;
    };

    const openRir = (draft: RoutineExerciseDraft) => {
        setCustomMin(draft.rirMin != null ? String(draft.rirMin) : '');
        setCustomMax(draft.rirMax != null ? String(draft.rirMax) : '');
        setRirFor(draft.key);
    };

    const applyRir = (min: number | null, max: number | null) => {
        if (rirDraft) {
            const lo = min ?? max;
            const hi = max ?? min;
            updateDraft(rirDraft.key, (d) => ({
                ...d,
                rirMin: lo != null && hi != null ? Math.min(lo, hi) : null,
                rirMax: lo != null && hi != null ? Math.max(lo, hi) : null,
            }));
        }
        setRirFor(null);
    };

    // Unlike reps, 0 is a real target.
    const parseRir = (value: string) => {
        const n = parseInt(value, 10);
        return Number.isFinite(n) ? clampRir(n) : null;
    };

    return (
        <Box style={styles.container}>
            <HStack style={styles.header}>
                <Pressable style={styles.pill(false)} onPress={confirmLeave}>
                    <Text style={styles.pillText(false)}>
                        {t('routines.editor.cancel', { ns: 'screens' })}
                    </Text>
                </Pressable>
                <Box style={{ flex: 1 }} />
                <Pressable style={styles.pill(true)} onPress={handleSave} disabled={busy}>
                    <Text style={styles.pillText(true)}>
                        {t('routines.editor.save', { ns: 'screens' })}
                    </Text>
                </Pressable>
            </HStack>

            <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
            >
                <VStack style={{ gap: theme.space(1.5) }}>
                    <Text style={styles.label}>{t('routines.editor.name', { ns: 'screens' })}</Text>
                    <TextInput
                        value={name}
                        onChangeText={(value) => {
                            setName(value);
                            setDirty(true);
                        }}
                        placeholder={t('routines.editor.namePlaceholder', { ns: 'screens' })}
                        placeholderTextColor={theme.colors.neutral[500]}
                        style={styles.nameInput}
                    />
                </VStack>

                {drafts.length === 0 && (
                    <Text style={styles.emptyText}>
                        {t('routines.editor.emptyExercises', { ns: 'screens' })}
                    </Text>
                )}

                {drafts.map((draft, index) => {
                    const info = exerciseMap.get(draft.exerciseId);
                    const custom = draft.restTime !== null;
                    const restSeconds = custom ? draft.restTime! : defaultRest;
                    const restText =
                        restSeconds > 0
                            ? t('routines.editor.rest', {
                                  ns: 'screens',
                                  time: formatClock(restSeconds),
                              })
                            : t('routines.editor.restNone', { ns: 'screens' });
                    const prevSets = (lastTime?.[draft.exerciseId] ?? []) as ExerciseSetSelect[];
                    const range = formatRepRange(draft.repMin, draft.repMax);
                    const rirRange = formatRirRange(draft.rirMin, draft.rirMax);
                    const tracksReps = !info || info.tracking?.includes('reps');
                    const weightLeader = getWeightLeaderIndex(draft.sets);
                    const lockedWeight = getLockedWeight(draft.sets);

                    return (
                        <VStack key={draft.key} style={styles.card}>
                            {info ? (
                                <TextInput
                                    value={names[info.id] ?? info.name}
                                    onChangeText={(value) => {
                                        // Multiline only to wrap long names: no line breaks.
                                        const clean = value.replace(/\n/g, ' ');
                                        setNames((prev) => ({ ...prev, [info.id]: clean }));
                                        setDirty(true);
                                    }}
                                    multiline
                                    submitBehavior="blurAndSubmit"
                                    autoCapitalize="sentences"
                                    returnKeyType="done"
                                    placeholder={t('routines.editor.renamePlaceholder', {
                                        ns: 'screens',
                                    })}
                                    placeholderTextColor={theme.colors.neutral[500]}
                                    accessibilityLabel={t('routines.editor.renamePlaceholder', {
                                        ns: 'screens',
                                    })}
                                    style={styles.exerciseNameInput}
                                />
                            ) : (
                                <Text style={styles.exerciseName}>…</Text>
                            )}
                            <HStack style={styles.cardHeader}>
                                <VStack style={styles.cardTitleBlock}>
                                    <HStack style={styles.chips}>
                                        <Pressable onPress={() => setRestFor(draft.key)}>
                                            <HStack style={styles.restChip(custom)}>
                                                <Timer
                                                    size={theme.space(3.5)}
                                                    color={
                                                        custom
                                                            ? theme.colors.accent
                                                            : theme.colors.typography
                                                    }
                                                />
                                                <Text style={styles.restChipText(custom)}>
                                                    {restText}
                                                </Text>
                                            </HStack>
                                        </Pressable>
                                        <Pressable onPress={() => openRange(draft)}>
                                            <HStack style={styles.restChip(!!range)}>
                                                <Target
                                                    size={theme.space(3.5)}
                                                    color={
                                                        range
                                                            ? theme.colors.accent
                                                            : theme.colors.typography
                                                    }
                                                />
                                                <Text style={styles.restChipText(!!range)}>
                                                    {range
                                                        ? t('routines.editor.range', {
                                                              ns: 'screens',
                                                              range,
                                                          })
                                                        : t('routines.editor.rangeNone', {
                                                              ns: 'screens',
                                                          })}
                                                </Text>
                                            </HStack>
                                        </Pressable>
                                        {tracksReps && (
                                            <Pressable onPress={() => openRir(draft)}>
                                                <HStack style={styles.restChip(!!rirRange)}>
                                                    <Target
                                                        size={theme.space(3.5)}
                                                        color={
                                                            rirRange
                                                                ? theme.colors.accent
                                                                : theme.colors.typography
                                                        }
                                                    />
                                                    <Text style={styles.restChipText(!!rirRange)}>
                                                        {rirRange
                                                            ? t('routines.editor.rir', {
                                                                  ns: 'screens',
                                                                  range: rirRange,
                                                              })
                                                            : t('routines.editor.rirNone', {
                                                                  ns: 'screens',
                                                              })}
                                                    </Text>
                                                </HStack>
                                            </Pressable>
                                        )}
                                    </HStack>
                                </VStack>
                                <Pressable
                                    style={styles.iconButton}
                                    onPress={() => moveDraft(draft.key, -1)}
                                    disabled={index === 0}
                                    accessibilityLabel={t('routines.editor.moveUp', {
                                        ns: 'screens',
                                    })}
                                >
                                    <ArrowUp
                                        size={theme.space(4.5)}
                                        color={theme.colors.typography}
                                        opacity={index === 0 ? 0.25 : 0.8}
                                    />
                                </Pressable>
                                <Pressable
                                    style={styles.iconButton}
                                    onPress={() => moveDraft(draft.key, 1)}
                                    disabled={index === drafts.length - 1}
                                    accessibilityLabel={t('routines.editor.moveDown', {
                                        ns: 'screens',
                                    })}
                                >
                                    <ArrowDown
                                        size={theme.space(4.5)}
                                        color={theme.colors.typography}
                                        opacity={index === drafts.length - 1 ? 0.25 : 0.8}
                                    />
                                </Pressable>
                                <Pressable
                                    style={styles.iconButton}
                                    onPress={() => removeDraft(draft.key)}
                                    accessibilityLabel={t('routines.editor.removeExercise', {
                                        ns: 'screens',
                                    })}
                                >
                                    <Trash2 size={theme.space(4.5)} color={theme.colors.red[400]} />
                                </Pressable>
                            </HStack>

                            {info && <ExerciseNotes exercise={info} />}

                            <HStack style={styles.gridRow}>
                                <Text style={[styles.gridHead, styles.colSet]}>
                                    {t('routines.editor.set', { ns: 'screens' })}
                                </Text>
                                <Text
                                    style={[styles.gridHead, styles.colPrev, { textAlign: 'left' }]}
                                    numberOfLines={1}
                                >
                                    {t('routines.editor.lastTime', { ns: 'screens' })}
                                </Text>
                                <Text style={[styles.gridHead, styles.colKg]}>
                                    {t('routines.editor.kg', { ns: 'screens' })}
                                </Text>
                                <Text style={[styles.gridHead, styles.colReps]}>
                                    {t('routines.editor.reps', { ns: 'screens' })}
                                </Text>
                                <Box style={styles.colRemove} />
                            </HStack>

                            {draft.sets.map((set, setIndex) => {
                                const prev = prevSets[setIndex];
                                const locked = isWeightLockedType(set.type);
                                const weightLabel = `${t('routines.editor.kg', { ns: 'screens' })} ${setIndex + 1}`;
                                const prevText = prev
                                    ? `${formatNumber(prev.weight) || '0'} × ${prev.reps ?? 0}`
                                    : '—';
                                return (
                                    <HStack key={set.key} style={styles.gridRow}>
                                        <Box style={[styles.setBadge, styles.colSet]}>
                                            <Text style={styles.setBadgeText}>
                                                {setLabel(set, setIndex, t)}
                                            </Text>
                                        </Box>
                                        <Text
                                            style={[styles.prevText, styles.colPrev]}
                                            numberOfLines={1}
                                        >
                                            {prevText}
                                        </Text>
                                        {locked && setIndex !== weightLeader ? (
                                            // Same weight as the first working set, edited there.
                                            <Box
                                                style={[styles.colKg, styles.lockedWeight]}
                                                accessible
                                                accessibilityLabel={`${weightLabel}: ${formatNumber(lockedWeight)}. ${t('training.weightLocked', { ns: 'screens' })}`}
                                            >
                                                <Text style={styles.lockedWeightText}>
                                                    {formatNumber(lockedWeight)}
                                                </Text>
                                            </Box>
                                        ) : (
                                            <NumberCell
                                                value={locked ? lockedWeight : set.weight}
                                                decimal
                                                style={[styles.cell, styles.colKg]}
                                                accessibilityLabel={weightLabel}
                                                onChange={(value) =>
                                                    updateDraft(draft.key, (d) => ({
                                                        ...d,
                                                        sets: d.sets.map((s) =>
                                                            s.key === set.key ||
                                                            (locked && isWeightLockedType(s.type))
                                                                ? { ...s, weight: value }
                                                                : s,
                                                        ),
                                                    }))
                                                }
                                            />
                                        )}
                                        {range && followsRange(set) ? (
                                            <Pressable
                                                style={[styles.rangeCell, styles.colReps]}
                                                onPress={() => openRange(draft, set.key)}
                                            >
                                                <Text style={styles.rangeCellText}>{range}</Text>
                                            </Pressable>
                                        ) : followsRange(set) && exactFor !== set.key ? (
                                            // No range: the tap opens the same sheet (range or
                                            // exact reps) instead of going straight to the keyboard.
                                            <Pressable
                                                style={[
                                                    styles.cell,
                                                    styles.colReps,
                                                    styles.repsCell,
                                                ]}
                                                onPress={() => openRange(draft, set.key)}
                                                accessibilityLabel={`${t('routines.editor.reps', { ns: 'screens' })} ${setIndex + 1}`}
                                            >
                                                <Text style={styles.repsCellText}>
                                                    {formatNumber(set.reps)}
                                                </Text>
                                            </Pressable>
                                        ) : (
                                            <NumberCell
                                                value={set.reps}
                                                decimal={false}
                                                autoFocus={exactFor === set.key}
                                                onBlur={
                                                    exactFor === set.key
                                                        ? () => setExactFor(null)
                                                        : undefined
                                                }
                                                style={[styles.cell, styles.colReps]}
                                                accessibilityLabel={`${t('routines.editor.reps', { ns: 'screens' })} ${setIndex + 1}`}
                                                onChange={(value) =>
                                                    updateDraft(draft.key, (d) => ({
                                                        ...d,
                                                        sets: d.sets.map((s) =>
                                                            s.key === set.key
                                                                ? { ...s, reps: value }
                                                                : s,
                                                        ),
                                                    }))
                                                }
                                            />
                                        )}
                                        <Pressable
                                            style={[styles.iconButton, styles.colRemove]}
                                            onPress={() =>
                                                updateDraft(draft.key, (d) => ({
                                                    ...d,
                                                    sets: d.sets.filter((s) => s.key !== set.key),
                                                }))
                                            }
                                            accessibilityLabel={t('routines.editor.removeSet', {
                                                ns: 'screens',
                                                n: setIndex + 1,
                                            })}
                                        >
                                            <X
                                                size={theme.space(4)}
                                                color={theme.colors.typography}
                                                opacity={0.5}
                                            />
                                        </Pressable>
                                    </HStack>
                                );
                            })}

                            <Pressable
                                style={styles.addSet}
                                onPress={() =>
                                    updateDraft(draft.key, (d) => {
                                        const last = d.sets[d.sets.length - 1];
                                        return {
                                            ...d,
                                            sets: [
                                                ...d.sets,
                                                {
                                                    key: nanoid(),
                                                    type: 'working',
                                                    weight:
                                                        getLockedWeight(d.sets) ??
                                                        last?.weight ??
                                                        null,
                                                    reps: last?.reps ?? null,
                                                    time: last?.time ?? null,
                                                    distance: last?.distance ?? null,
                                                },
                                            ],
                                        };
                                    })
                                }
                            >
                                <Text style={styles.addSetText}>
                                    {t('routines.editor.addSet', { ns: 'screens' })}
                                </Text>
                            </Pressable>
                        </VStack>
                    );
                })}

                <Pressable
                    style={styles.addExercise}
                    onPress={() =>
                        router.navigate({ pathname: '/select', params: { routine: '1' } })
                    }
                >
                    <Text style={styles.addSetText}>
                        {t('routines.editor.addExercise', { ns: 'screens' })}
                    </Text>
                </Pressable>
            </ScrollView>

            {drafts.length > 0 && (
                <Box style={styles.footer}>
                    <Pressable style={styles.startButton} onPress={handleStart} disabled={busy}>
                        <Text style={styles.startButtonText}>
                            {t('routines.editor.start', { ns: 'screens' })}
                        </Text>
                    </Pressable>
                </Box>
            )}

            <Modal
                visible={!!restDraft}
                transparent
                animationType="fade"
                onRequestClose={() => setRestFor(null)}
            >
                <RNPressable style={styles.backdrop} onPress={() => setRestFor(null)}>
                    <RNPressable style={styles.sheet} onPress={() => undefined}>
                        <Box style={styles.sheetHandle} />
                        <VStack style={{ gap: theme.space(0.5) }}>
                            <Text style={styles.sheetTitle}>
                                {t('routines.editor.restTitle', {
                                    ns: 'screens',
                                    name: restExerciseName,
                                })}
                            </Text>
                            <Text style={styles.sheetHint}>
                                {t('routines.editor.restHint', { ns: 'screens' })}
                            </Text>
                        </VStack>
                        <Box style={styles.optionGrid}>
                            {REST_OPTIONS.map((option) => {
                                const selected = restDraft?.restTime === option;
                                const text =
                                    option === null
                                        ? formatClock(defaultRest)
                                        : option === 0
                                          ? t('routines.editor.restNoneOption', { ns: 'screens' })
                                          : formatClock(option);
                                return (
                                    <Pressable
                                        key={String(option)}
                                        style={styles.option(selected)}
                                        onPress={() => {
                                            if (restDraft) {
                                                updateDraft(restDraft.key, (d) => ({
                                                    ...d,
                                                    restTime: option,
                                                }));
                                            }
                                            setRestFor(null);
                                        }}
                                    >
                                        <Text style={styles.optionText(selected)}>{text}</Text>
                                        {option === null && (
                                            <Text style={styles.optionSub(selected)}>
                                                {t('routines.editor.restDefault', {
                                                    ns: 'screens',
                                                })}
                                            </Text>
                                        )}
                                    </Pressable>
                                );
                            })}
                        </Box>
                    </RNPressable>
                </RNPressable>
            </Modal>

            <Modal
                visible={!!rangeDraft}
                transparent
                animationType="fade"
                onRequestClose={() => setRangeFor(null)}
            >
                <RNPressable style={styles.backdrop} onPress={() => setRangeFor(null)}>
                    <RNPressable style={styles.sheet} onPress={() => undefined}>
                        <Box style={styles.sheetHandle} />
                        <VStack style={{ gap: theme.space(0.5) }}>
                            <Text style={styles.sheetTitle}>
                                {t('routines.editor.rangeTitle', {
                                    ns: 'screens',
                                    name: rangeExerciseName,
                                })}
                            </Text>
                            <Text style={styles.sheetHint}>
                                {t('routines.editor.rangeHint', { ns: 'screens' })}
                            </Text>
                        </VStack>
                        <Box style={styles.optionGrid}>
                            {RANGE_OPTIONS.map(([min, max]) => {
                                const selected =
                                    rangeDraft?.repMin === min && rangeDraft?.repMax === max;
                                return (
                                    <Pressable
                                        key={`${min}-${max}`}
                                        style={styles.option(selected)}
                                        onPress={() => applyRange(min, max)}
                                    >
                                        <Text style={styles.optionText(selected)}>
                                            {min}-{max}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </Box>
                        <Text style={styles.sheetHint}>
                            {t('routines.editor.rangeCustom', { ns: 'screens' })}
                        </Text>
                        <HStack style={styles.customRow}>
                            <TextInput
                                value={customMin}
                                onChangeText={(v) => setCustomMin(v.replace(/[^0-9]/g, ''))}
                                keyboardType="number-pad"
                                placeholder="8"
                                placeholderTextColor={theme.colors.neutral[500]}
                                style={styles.customInput}
                                accessibilityLabel={t('routines.editor.rangeMin', {
                                    ns: 'screens',
                                })}
                            />
                            <Text style={styles.customDash}>–</Text>
                            <TextInput
                                value={customMax}
                                onChangeText={(v) => setCustomMax(v.replace(/[^0-9]/g, ''))}
                                keyboardType="number-pad"
                                placeholder="10"
                                placeholderTextColor={theme.colors.neutral[500]}
                                style={styles.customInput}
                                accessibilityLabel={t('routines.editor.rangeMax', {
                                    ns: 'screens',
                                })}
                            />
                            <Pressable
                                style={styles.customApply}
                                onPress={() =>
                                    applyRange(parseCustom(customMin), parseCustom(customMax))
                                }
                            >
                                <Text style={styles.optionText(true)}>
                                    {t('routines.editor.rangeApply', { ns: 'screens' })}
                                </Text>
                            </Pressable>
                        </HStack>
                        <Pressable style={styles.addSet} onPress={chooseExactReps}>
                            <Text style={styles.addSetText}>
                                {t(
                                    rangeDraft &&
                                        formatRepRange(rangeDraft.repMin, rangeDraft.repMax)
                                        ? 'routines.editor.rangeClear'
                                        : 'routines.editor.rangeExact',
                                    { ns: 'screens' },
                                )}
                            </Text>
                        </Pressable>
                    </RNPressable>
                </RNPressable>
            </Modal>

            <Modal
                visible={!!rirDraft}
                transparent
                animationType="fade"
                onRequestClose={() => setRirFor(null)}
            >
                <RNPressable style={styles.backdrop} onPress={() => setRirFor(null)}>
                    <RNPressable style={styles.sheet} onPress={() => undefined}>
                        <Box style={styles.sheetHandle} />
                        <VStack style={{ gap: theme.space(0.5) }}>
                            <Text style={styles.sheetTitle}>
                                {t('routines.editor.rirTitle', {
                                    ns: 'screens',
                                    name: rirExerciseName,
                                })}
                            </Text>
                            <Text style={styles.sheetHint}>
                                {t('routines.editor.rirHint', { ns: 'screens' })}
                            </Text>
                        </VStack>
                        <Box style={styles.optionGrid}>
                            {RIR_OPTIONS.map(([min, max]) => {
                                const selected =
                                    rirDraft?.rirMin === min && rirDraft?.rirMax === max;
                                return (
                                    <Pressable
                                        key={`${min}-${max}`}
                                        style={styles.option(selected)}
                                        onPress={() => applyRir(min, max)}
                                    >
                                        <Text style={styles.optionText(selected)}>
                                            {formatRirRange(min, max)}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </Box>
                        <Text style={styles.sheetHint}>
                            {t('routines.editor.rirCustom', { ns: 'screens' })}
                        </Text>
                        <HStack style={styles.customRow}>
                            <TextInput
                                value={customMin}
                                onChangeText={(v) => setCustomMin(v.replace(/[^0-9]/g, ''))}
                                keyboardType="number-pad"
                                placeholder="1"
                                placeholderTextColor={theme.colors.neutral[500]}
                                style={styles.customInput}
                                accessibilityLabel={t('routines.editor.rirMin', {
                                    ns: 'screens',
                                })}
                            />
                            <Text style={styles.customDash}>–</Text>
                            <TextInput
                                value={customMax}
                                onChangeText={(v) => setCustomMax(v.replace(/[^0-9]/g, ''))}
                                keyboardType="number-pad"
                                placeholder="2"
                                placeholderTextColor={theme.colors.neutral[500]}
                                style={styles.customInput}
                                accessibilityLabel={t('routines.editor.rirMax', {
                                    ns: 'screens',
                                })}
                            />
                            <Pressable
                                style={styles.customApply}
                                onPress={() => applyRir(parseRir(customMin), parseRir(customMax))}
                            >
                                <Text style={styles.optionText(true)}>
                                    {t('routines.editor.rangeApply', { ns: 'screens' })}
                                </Text>
                            </Pressable>
                        </HStack>
                        <Pressable style={styles.addSet} onPress={() => applyRir(null, null)}>
                            <Text style={styles.addSetText}>
                                {t('routines.editor.rirClear', { ns: 'screens' })}
                            </Text>
                        </Pressable>
                    </RNPressable>
                </RNPressable>
            </Modal>
        </Box>
    );
};

export default RoutineEditorScreen;
