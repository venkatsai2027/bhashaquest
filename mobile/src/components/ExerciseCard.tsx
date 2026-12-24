import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Speech from 'expo-speech';
import { ExerciseItem, MatchPairOption } from '../types';
import { colors } from '../theme/colors';

interface Props {
  exercise: ExerciseItem;
  ttsLocale: string;
  selected: string | null;
  disabled: boolean;
  onSelect: (answer: string | null) => void;
}

function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const arr = [...items];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const ExerciseCard: React.FC<Props> = ({
  exercise,
  ttsLocale,
  selected,
  disabled,
  onSelect,
}) => {
  // Word-Bank state
  const [chosenTokens, setChosenTokens] = useState<number[]>([]);

  // Match-Pairs state
  const [pickedLeft, setPickedLeft] = useState<string | null>(null);
  const [matchedMap, setMatchedMap] = useState<Record<string, string>>({});

  // Reset internal interactive state when exercise changes
  useEffect(() => {
    setChosenTokens([]);
    setPickedLeft(null);
    setMatchedMap({});
  }, [exercise.id]);

  const speakText = (text: string, slow = false) => {
    Speech.stop();
    Speech.speak(text, {
      language: ttsLocale,
      rate: slow ? 0.5 : 0.85,
    });
  };

  const pairOptions = useMemo(() => {
    if (exercise.type !== 'MATCH_PAIRS') return [];
    return exercise.options as MatchPairOption[];
  }, [exercise]);

  const shuffledRight = useMemo(() => {
    return deterministicShuffle(
      pairOptions.map((p) => p.right),
      exercise.id
    );
  }, [pairOptions, exercise.id]);

  const renderAudioControls = () => {
    if (!exercise.ttsText) return null;
    return (
      <View style={styles.audioRow}>
        <Pressable
          style={styles.audioBtn}
          onPress={() => speakText(exercise.ttsText!, false)}
        >
          <Text style={styles.audioBtnText}>🔊 Listen</Text>
        </Pressable>
        <Pressable
          style={styles.slowAudioBtn}
          onPress={() => speakText(exercise.ttsText!, true)}
        >
          <Text style={styles.slowAudioBtnText}>🐢 Slow</Text>
        </Pressable>
      </View>
    );
  };

  // 1. MATCH_PAIRS interactive board
  if (exercise.type === 'MATCH_PAIRS') {
    const matchedRights = new Set(Object.values(matchedMap));

    const handleLeftTap = (left: string) => {
      if (disabled) return;
      speakText(left, false);
      if (matchedMap[left]) {
        const next = { ...matchedMap };
        delete next[left];
        setMatchedMap(next);
        onSelect(null);
        return;
      }
      setPickedLeft(left);
    };

    const handleRightTap = (right: string) => {
      if (disabled || !pickedLeft) return;
      const next = { ...matchedMap, [pickedLeft]: right };
      setMatchedMap(next);
      setPickedLeft(null);

      if (Object.keys(next).length === pairOptions.length) {
        onSelect(JSON.stringify(next));
      } else {
        onSelect(null);
      }
    };

    return (
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 16 }}>
        <Text style={styles.badge}>MATCH PAIRS</Text>
        <Text style={styles.prompt}>{exercise.promptText}</Text>
        <Text style={styles.helperText}>
          Tap a word on the left, then its English meaning on the right.
        </Text>

        <View style={styles.matchGrid}>
          <View style={styles.matchCol}>
            {pairOptions.map((p) => {
              const isMatched = Boolean(matchedMap[p.left]);
              const isPicked = pickedLeft === p.left;
              return (
                <Pressable
                  key={p.left}
                  disabled={disabled}
                  onPress={() => handleLeftTap(p.left)}
                  style={[
                    styles.matchTile,
                    isPicked && styles.matchTilePicked,
                    isMatched && styles.matchTileMatched,
                  ]}
                >
                  <Text style={styles.matchScript}>{p.left}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.matchCol}>
            {shuffledRight.map((right) => {
              const isUsed = matchedRights.has(right);
              return (
                <Pressable
                  key={right}
                  disabled={disabled || isUsed}
                  onPress={() => handleRightTap(right)}
                  style={[styles.matchTile, isUsed && styles.matchTileMatched]}
                >
                  <Text style={[styles.matchText, isUsed && styles.matchTextMatched]}>
                    {right}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    );
  }

  // 2. WORD_BANK sentence builder
  if (exercise.type === 'WORD_BANK') {
    const words = exercise.options as string[];

    const addToken = (idx: number) => {
      if (disabled || chosenTokens.includes(idx)) return;
      const next = [...chosenTokens, idx];
      setChosenTokens(next);
      onSelect(next.map((i) => words[i]).join(' '));
      speakText(words[idx], false);
    };

    const removeToken = (idx: number) => {
      if (disabled) return;
      const next = chosenTokens.filter((i) => i !== idx);
      setChosenTokens(next);
      onSelect(next.length > 0 ? next.map((i) => words[i]).join(' ') : null);
    };

    return (
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 16 }}>
        <Text style={styles.badge}>BUILD THE SENTENCE</Text>
        <Text style={styles.prompt}>{exercise.promptText}</Text>

        <View style={styles.scriptBox}>
          {exercise.targetScript ? (
            <Text style={styles.englishPrompt}>{exercise.targetScript}</Text>
          ) : null}
          {exercise.transliteration ? (
            <Text style={styles.translit}>Hint: {exercise.transliteration}</Text>
          ) : null}
          {renderAudioControls()}
        </View>

        <View style={styles.answerTray}>
          {chosenTokens.length === 0 ? (
            <Text style={styles.trayPlaceholder}>Tap words below in order...</Text>
          ) : (
            chosenTokens.map((idx) => (
              <Pressable
                key={`chosen-${idx}`}
                style={styles.trayChip}
                onPress={() => removeToken(idx)}
              >
                <Text style={styles.trayChipText}>{words[idx]}</Text>
              </Pressable>
            ))
          )}
        </View>

        <View style={styles.wordBankWrap}>
          {words.map((w, idx) => {
            const used = chosenTokens.includes(idx);
            return (
              <Pressable
                key={`bank-${idx}`}
                disabled={disabled || used}
                onPress={() => addToken(idx)}
                style={[styles.bankChip, used && styles.bankChipUsed]}
              >
                <Text style={[styles.bankChipText, used && styles.bankChipTextUsed]}>{w}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    );
  }

  // 3. FILL_IN_BLANK + Standard Multiple Choice / Translation / Script Recognition
  const stringOptions = exercise.options as string[];
  const renderedScript =
    exercise.type === 'FILL_IN_BLANK' && exercise.targetScript && selected
      ? exercise.targetScript.replace('____', selected)
      : exercise.targetScript;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 16 }}>
      {exercise.type === 'FILL_IN_BLANK' ? (
        <Text style={styles.badge}>FILL IN THE BLANK</Text>
      ) : null}
      <Text style={styles.prompt}>{exercise.promptText}</Text>

      {renderedScript ? (
        <View style={styles.scriptBox}>
          <Text style={styles.scriptText}>{renderedScript}</Text>
          {exercise.transliteration ? (
            <Text style={styles.translit}>{exercise.transliteration}</Text>
          ) : null}
          {renderAudioControls()}
        </View>
      ) : (
        <View style={{ marginBottom: 14 }}>{renderAudioControls()}</View>
      )}

      <View style={styles.optionsList}>
        {stringOptions.map((opt) => {
          const isSelected = selected === opt;
          return (
            <Pressable
              key={opt}
              disabled={disabled}
              onPress={() => onSelect(opt)}
              style={[styles.optionBtn, isSelected && styles.optionBtnSelected]}
            >
              <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                {opt}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  badge: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.purple,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  prompt: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 14,
  },
  helperText: { fontSize: 13, color: colors.textSecondary, marginBottom: 14 },
  scriptBox: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
    marginBottom: 18,
  },
  scriptText: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  englishPrompt: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  translit: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 12,
  },
  audioRow: { flexDirection: 'row', gap: 10 },
  audioBtn: {
    backgroundColor: '#E1F5FE',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#81D4FA',
  },
  audioBtnText: { color: colors.blueDark, fontWeight: '800', fontSize: 13 },
  slowAudioBtn: {
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#FFCC80',
  },
  slowAudioBtnText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  optionsList: { gap: 11 },
  optionBtn: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 15,
  },
  optionBtnSelected: {
    borderColor: colors.blue,
    backgroundColor: '#E1F5FE',
  },
  optionText: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  optionTextSelected: { color: colors.blueDark },

  // Word bank
  answerTray: {
    minHeight: 68,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    marginBottom: 18,
    backgroundColor: '#FAFAFA',
  },
  trayPlaceholder: { color: colors.textSecondary, fontSize: 14 },
  trayChip: {
    backgroundColor: '#E1F5FE',
    borderWidth: 2,
    borderColor: colors.blue,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  trayChipText: { fontSize: 16, fontWeight: '800', color: colors.blueDark },
  wordBankWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  bankChip: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bankChipUsed: { backgroundColor: colors.border, borderColor: colors.border },
  bankChipText: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  bankChipTextUsed: { color: 'transparent' },

  // Match pairs
  matchGrid: { flexDirection: 'row', gap: 12 },
  matchCol: { flex: 1, gap: 12 },
  matchTile: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  matchTilePicked: { borderColor: colors.blue, backgroundColor: '#E1F5FE' },
  matchTileMatched: { borderColor: colors.primary, backgroundColor: '#F4FDE8' },
  matchScript: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  matchText: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  matchTextMatched: { color: colors.primaryDark },
});
