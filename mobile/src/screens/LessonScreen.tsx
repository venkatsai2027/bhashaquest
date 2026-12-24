import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { LessonDetail } from '../types';
import { ExerciseCard } from '../components/ExerciseCard';
import { colors } from '../theme/colors';

type Params = {
  Lesson: { lessonId: string; title: string; mode?: 'lesson' | 'mistakes' };
};

interface CheckFeedback {
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  heartsRemaining: number;
}

interface CompletionSummary {
  xpEarned: number;
  gemsEarned: number;
  accuracy: number;
}

export const LessonScreen: React.FC = () => {
  const route = useRoute<RouteProp<Params, 'Lesson'>>();
  const navigation = useNavigation();
  const isMistakeMode = route.params.mode === 'mistakes';

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [hearts, setHearts] = useState<number>(5);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<CheckFeedback | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const [summary, setSummary] = useState<CompletionSummary | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const endpoint = isMistakeMode
          ? '/practice/mistakes'
          : `/lessons/${route.params.lessonId}`;
        const { data } = await apiClient.get<LessonDetail>(endpoint);
        setLesson(data);
        if (typeof data.hearts === 'number') setHearts(data.hearts);
      } catch (err: any) {
        Alert.alert('Cannot start session', err?.response?.data?.error || 'Please try again.');
        navigation.goBack();
      }
    })();
  }, [route.params.lessonId, isMistakeMode]);

  if (!lesson) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (summary) {
    return (
      <View style={styles.celebrateContainer}>
        <Text style={styles.celebrateEmoji}>{isMistakeMode ? '💪' : '🎉'}</Text>
        <Text style={styles.celebrateTitle}>
          {isMistakeMode ? 'Mistakes Reviewed!' : 'Lesson Complete!'}
        </Text>
        <Text style={styles.celebrateSub}>ಅದ್ಭುತ! (Adbhuta — Awesome!)</Text>

        <View style={styles.summaryRow}>
          <View style={[styles.summaryBox, { borderColor: colors.gold }]}>
            <Text style={[styles.summaryVal, { color: colors.goldDark }]}>+{summary.xpEarned}</Text>
            <Text style={styles.summaryLabel}>TOTAL XP</Text>
          </View>
          <View style={[styles.summaryBox, { borderColor: colors.primary }]}>
            <Text style={[styles.summaryVal, { color: colors.primaryDark }]}>
              {summary.accuracy}%
            </Text>
            <Text style={styles.summaryLabel}>ACCURACY</Text>
          </View>
          {!isMistakeMode ? (
            <View style={[styles.summaryBox, { borderColor: colors.blue }]}>
              <Text style={[styles.summaryVal, { color: colors.blueDark }]}>
                +{summary.gemsEarned} 💎
              </Text>
              <Text style={styles.summaryLabel}>GEMS</Text>
            </View>
          ) : null}
        </View>

        <Pressable style={styles.celebrateBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.actionBtnText}>CONTINUE</Text>
        </Pressable>
      </View>
    );
  }

  const currentExercise = lesson.exercises[index];
  const progressPct = Math.round(((index + (feedback ? 1 : 0)) / lesson.exercises.length) * 100);

  const handleCheck = async () => {
    if (!selected) return;
    setChecking(true);
    try {
      const checkUrl = isMistakeMode
        ? '/practice/mistakes/check'
        : `/lessons/${lesson.id}/check`;
      const { data } = await apiClient.post<CheckFeedback>(checkUrl, {
        exerciseId: currentExercise.id,
        selectedAnswer: selected,
      });
      setFeedback(data);
      setHearts(data.heartsRemaining);
      if (data.correct) {
        setCorrectCount((c) => c + 1);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleNext = async () => {
    if (!isMistakeMode && feedback && feedback.heartsRemaining <= 0) {
      Alert.alert(
        'Out of hearts!',
        'Use the Practice Hub to review mistakes without losing hearts while they refill.'
      );
      navigation.goBack();
      return;
    }

    if (index + 1 < lesson.exercises.length) {
      setIndex((i) => i + 1);
      setSelected(null);
      setFeedback(null);
    } else if (isMistakeMode) {
      const accuracy = Math.round((correctCount / lesson.exercises.length) * 100);
      setSummary({
        xpEarned: correctCount * 5,
        gemsEarned: 0,
        accuracy,
      });
    } else {
      const { data } = await apiClient.post(`/lessons/${lesson.id}/complete`, {
        correctCount,
        totalCount: lesson.exercises.length,
      });
      setSummary({
        xpEarned: data.xpEarned,
        gemsEarned: data.gemsEarned ?? 10,
        accuracy: data.accuracy,
      });
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>
        <Text style={styles.heartsText}>
          {isMistakeMode ? '🛡️ Practice' : `❤️ ${hearts}`}
        </Text>
      </View>

      <ExerciseCard
        exercise={currentExercise}
        ttsLocale={lesson.ttsLocale}
        selected={selected}
        disabled={Boolean(feedback)}
        onSelect={setSelected}
      />

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            { backgroundColor: feedback.correct ? colors.secondaryLight : colors.dangerLight },
          ]}
        >
          <Text
            style={[
              styles.feedbackTitle,
              { color: feedback.correct ? colors.secondary : colors.danger },
            ]}
          >
            {feedback.correct ? 'Correct! ಸರಿ!' : `Not quite — Answer: ${feedback.correctAnswer}`}
          </Text>
          <Text style={styles.feedbackText}>{feedback.explanation}</Text>
          <Pressable
            style={[
              styles.actionBtn,
              {
                backgroundColor: feedback.correct ? colors.primary : colors.danger,
                borderBottomColor: feedback.correct ? colors.primaryDark : '#C62828',
              },
            ]}
            onPress={handleNext}
          >
            <Text style={styles.actionBtnText}>
              {index + 1 < lesson.exercises.length ? 'CONTINUE' : 'FINISH'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={[styles.actionBtn, !selected && styles.actionBtnDisabled]}
          disabled={!selected || checking}
          onPress={handleCheck}
        >
          <Text style={styles.actionBtnText}>{checking ? 'CHECKING...' : 'CHECK'}</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  progressTrack: {
    flex: 1,
    height: 12,
    backgroundColor: colors.border,
    borderRadius: 8,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.primary },
  heartsText: { fontSize: 15, fontWeight: '900', color: colors.danger },
  feedbackBox: { padding: 16, borderRadius: 16, gap: 8 },
  feedbackTitle: { fontSize: 17, fontWeight: '800' },
  feedbackText: { fontSize: 14, color: colors.textPrimary, marginBottom: 8 },
  actionBtn: {
    backgroundColor: colors.primary,
    borderBottomWidth: 4,
    borderBottomColor: colors.primaryDark,
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  actionBtnDisabled: { backgroundColor: '#D7CCC8', borderBottomColor: '#BCAAA4' },
  actionBtnText: { color: '#FFF', fontSize: 16, fontWeight: '800', letterSpacing: 0.6 },
  celebrateContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  celebrateEmoji: { fontSize: 64 },
  celebrateTitle: { fontSize: 28, fontWeight: '900', color: colors.goldDark },
  celebrateSub: { fontSize: 16, color: colors.textSecondary, marginBottom: 18 },
  summaryRow: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 26 },
  summaryBox: {
    flex: 1,
    borderWidth: 2,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  summaryVal: { fontSize: 20, fontWeight: '900' },
  summaryLabel: { fontSize: 11, fontWeight: '800', color: colors.textSecondary, marginTop: 4 },
  celebrateBtn: {
    width: '100%',
    backgroundColor: colors.primary,
    borderBottomWidth: 4,
    borderBottomColor: colors.primaryDark,
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
});
