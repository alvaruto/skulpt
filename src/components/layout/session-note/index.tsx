import { FC, useState } from 'react';
import { TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { NotebookPen, Pencil } from 'lucide-react-native';
import dayjs from 'dayjs';

import { Box } from '@/components/primitives/box';
import { HStack } from '@/components/primitives/hstack';
import { VStack } from '@/components/primitives/vstack';
import { Text } from '@/components/primitives/text';
import { Pressable } from '@/components/primitives/pressable';
import { WorkoutExerciseSelect } from '@/db/schema';
import { useSessionNote } from '@/hooks/use-session-note';
import { useKeypadStore } from '@/stores/keypad';

interface SessionNoteProps {
    workoutExercise: WorkoutExerciseSelect;
    /** In the workout list: no outer margins, and a small chip when there is nothing to show. */
    inList?: boolean;
    /** Defaults to true until the workout is finished, then false. */
    editable?: boolean;
}

const styles = StyleSheet.create((theme) => ({
    // Same card as the general note, set apart by its accent edge and icon.
    card: (inList: boolean) => ({
        width: inList ? '100%' : undefined,
        marginHorizontal: inList ? 0 : theme.space(4),
        marginBottom: inList ? 0 : theme.space(4),
        paddingVertical: theme.space(3),
        paddingHorizontal: theme.space(3.5),
        borderRadius: theme.radius['2xl'],
        borderLeftWidth: 3,
        borderLeftColor: theme.colors.accent,
        backgroundColor: theme.colors.foreground,
        gap: theme.space(2),
    }),
    headerRow: {
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    title: {
        alignItems: 'center',
        gap: theme.space(1.5),
    },
    titleText: {
        fontSize: theme.fontSize.xs.fontSize,
        fontWeight: theme.fontWeight.bold.fontWeight,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        color: theme.colors.neutral[400],
    },
    iconButton: {
        width: theme.space(11),
        height: theme.space(11),
        marginVertical: -theme.space(3),
        marginRight: -theme.space(2),
        alignItems: 'center',
        justifyContent: 'center',
    },
    note: {
        fontSize: theme.fontSize.default.fontSize,
        lineHeight: theme.fontSize.default.lineHeight,
    },
    previous: {
        fontSize: theme.fontSize.sm.fontSize,
        lineHeight: theme.fontSize.sm.lineHeight,
        opacity: 0.55,
    },
    addText: {
        color: theme.colors.neutral[400],
        fontWeight: theme.fontWeight.medium.fontWeight,
    },
    input: {
        minHeight: theme.space(20),
        padding: theme.space(3),
        borderRadius: theme.radius.xl,
        borderWidth: 1,
        borderColor: theme.colors.border,
        color: theme.colors.typography,
        fontSize: theme.fontSize.default.fontSize,
        textAlignVertical: 'top',
    },
    editActions: {
        justifyContent: 'flex-end',
        gap: theme.space(2),
    },
    button: (primary: boolean) => ({
        height: theme.space(11),
        paddingHorizontal: theme.space(4),
        borderRadius: theme.radius.full,
        justifyContent: 'center',
        backgroundColor: primary ? theme.colors.accent : theme.colors.surfaceRaised,
    }),
    buttonText: (primary: boolean) => ({
        fontWeight: theme.fontWeight.bold.fontWeight,
        color: primary ? theme.colors.onAccent : theme.colors.typography,
    }),
    addButton: {
        marginHorizontal: theme.space(4),
        marginBottom: theme.space(4),
        height: theme.space(11),
        paddingHorizontal: theme.space(3.5),
        borderRadius: theme.radius['2xl'],
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.colors.border,
        alignItems: 'center',
        gap: theme.space(2),
    },
    addChip: {
        height: theme.space(9),
        paddingHorizontal: theme.space(3),
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.foreground,
        alignItems: 'center',
        gap: theme.space(1.5),
    },
    addChipText: {
        fontSize: 15,
        fontWeight: theme.fontWeight.semibold.fontWeight,
    },
}));

/**
 * Note about an exercise in one workout ("today's note"), with the latest earlier one as a
 * reminder while training. The general note, shown every time, is ExerciseNotes.
 */
export const SessionNote: FC<SessionNoteProps> = ({
    workoutExercise,
    inList = false,
    editable,
}) => {
    const { t, i18n } = useTranslation(['screens', 'common']);
    const { theme } = useUnistyles();
    const { note, previous, isReady, isFinished, draft, setDraft, cancel, save, isSaving } =
        useSessionNote(workoutExercise);
    // Only the copy that was tapped takes the focus: the list stays mounted under the exercise
    // screen and shows the same draft.
    const [openedHere, setOpenedHere] = useState(false);

    if (!isReady) return null;

    const canEdit = editable ?? !isFinished;
    const editing = canEdit && draft !== undefined;

    const startEditing = () => {
        useKeypadStore.getState().close();
        setOpenedHere(true);
        setDraft(note);
    };

    const previousText = previous
        ? t('training.sessionNote.previous', {
              ns: 'screens',
              date: dayjs(previous.completedAt).locale(i18n.language).format('D MMM'),
              note: previous.note,
              interpolation: { escapeValue: false },
          })
        : null;

    if (!editing && !note && !previousText) {
        if (!canEdit) return null;
        return (
            <Pressable onPress={startEditing} accessibilityRole="button">
                <HStack style={inList ? styles.addChip : styles.addButton}>
                    <NotebookPen
                        size={inList ? 16 : theme.space(4.5)}
                        color={inList ? theme.colors.typography : theme.colors.neutral[400]}
                    />
                    <Text style={inList ? styles.addChipText : styles.addText}>
                        {t(`training.sessionNote.${inList ? 'addShort' : 'add'}`, {
                            ns: 'screens',
                        })}
                    </Text>
                </HStack>
            </Pressable>
        );
    }

    return (
        <VStack style={styles.card(inList)}>
            <HStack style={styles.headerRow}>
                <HStack style={styles.title}>
                    <NotebookPen size={theme.space(3.5)} color={theme.colors.accent} />
                    <Text style={styles.titleText}>
                        {t(`training.sessionNote.${isFinished ? 'past' : 'title'}`, {
                            ns: 'screens',
                        })}
                    </Text>
                </HStack>
                {canEdit && !editing && (
                    <Pressable
                        onPress={startEditing}
                        accessibilityRole="button"
                        accessibilityLabel={t(`training.sessionNote.${note ? 'edit' : 'add'}`, {
                            ns: 'screens',
                        })}
                    >
                        <Box style={styles.iconButton}>
                            <Pencil size={theme.space(4)} color={theme.colors.neutral[400]} />
                        </Box>
                    </Pressable>
                )}
            </HStack>

            {previousText && <Text style={styles.previous}>{previousText}</Text>}

            {editing ? (
                <>
                    <TextInput
                        value={draft}
                        onChangeText={setDraft}
                        multiline
                        autoFocus={openedHere}
                        onFocus={() => setOpenedHere(false)}
                        placeholder={t('training.sessionNote.placeholder', { ns: 'screens' })}
                        placeholderTextColor={theme.colors.neutral[500]}
                        style={styles.input}
                    />
                    <HStack style={styles.editActions}>
                        <Pressable onPress={cancel} disabled={isSaving} accessibilityRole="button">
                            <Box style={styles.button(false)}>
                                <Text style={styles.buttonText(false)}>
                                    {t('cancel', { ns: 'common' })}
                                </Text>
                            </Box>
                        </Pressable>
                        <Pressable onPress={save} disabled={isSaving} accessibilityRole="button">
                            <Box style={styles.button(true)}>
                                <Text style={styles.buttonText(true)}>
                                    {t('save', { ns: 'common' })}
                                </Text>
                            </Box>
                        </Pressable>
                    </HStack>
                </>
            ) : note ? (
                <Text style={styles.note}>{note}</Text>
            ) : canEdit ? (
                <Pressable onPress={startEditing} accessibilityRole="button">
                    <Text style={styles.addText}>
                        {t('training.sessionNote.add', { ns: 'screens' })}
                    </Text>
                </Pressable>
            ) : null}
        </VStack>
    );
};
