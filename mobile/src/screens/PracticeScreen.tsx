import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Speech from 'expo-speech';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { PracticeHubData } from '../types';

interface StorySummary {
  id: string;
  title: string;
  nativeTitle: string;
  subtitle: string;
  emoji: string;
  xpReward: number;
  completed: boolean;
  unlocked?: boolean;
  requiredUnits?: number;
  unlockHint?: string | null;
}

const LANG_NAMES: Record<string, string> = {
  kn: 'Kannada',
  te: 'Telugu',
  ta: 'Tamil',
  hi: 'Hindi',
  ml: 'Malayalam',
  mr: 'Marathi',
};

export const PracticeScreen: React.FC = () => {
  const { user } = useAuth();
  const { palette } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const [hub, setHub] = useState<PracticeHubData | null>(null);
  const [stories, setStories] = useState<StorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showWords, setShowWords] = useState(false);
  const activeLangName = LANG_NAMES[user?.activeLanguageCode || 'kn'] || 'Kannada';

  const loadHub = useCallback(async () => {
    try {
      const langCode = user?.activeLanguageCode || 'kn';
      const [hubRes, storiesRes] = await Promise.all([
        apiClient.get<PracticeHubData>('/practice/hub'),
        apiClient.get<{ stories: StorySummary[] }>(`/stories/${langCode}`),
      ]);
      setHub(hubRes.data);
      setStories(storiesRes.data.stories);
    } finally {
      setLoading(false);
    }
  }, [user?.activeLanguageCode]);

  useFocusEffect(
    useCallback(() => {
      loadHub();
    }, [loadHub])
  );

  const speak = (text: string, slow = false) => {
    Speech.stop();
    Speech.speak(text, {
      language: hub?.ttsLocale || 'kn-IN',
      rate: slow ? 0.5 : 0.85,
    });
  };

  const handleStoryPress = (story: StorySummary) => {
    if (story.unlocked === false) {
      Alert.alert(
        'Story Locked 🔒',
        story.unlockHint || 'Complete earlier units on your route to unlock this story!'
      );
      return;
    }
    navigation.navigate('Story', { storyId: story.id, title: story.title });
  };

  if (loading || !hub) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.heading, { color: palette.textPrimary }]}>Practice Arena</Text>
      <Text style={[styles.sub, { color: palette.textSecondary }]}>
        Fix missed questions, unlock {activeLangName} dialogues, and drill vocabulary.
      </Text>

      <Pressable
        style={[
          styles.featureCard,
          hub.mistakeCount > 0
            ? { backgroundColor: palette.dangerBg, borderColor: palette.danger }
            : { backgroundColor: palette.successBg, borderColor: palette.primary },
        ]}
        onPress={() => {
          if (hub.mistakeCount === 0) {
            Alert.alert('All caught up! 🎉', 'You have zero unresolved mistakes right now.');
            return;
          }
          navigation.navigate('Lesson', {
            lessonId: 'mistakes-review',
            title: 'Mistake Review',
            mode: 'mistakes',
          });
        }}
      >
        <Text style={styles.featureEmoji}>🎯</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.featureTitle, { color: palette.textPrimary }]}>Review Mistakes</Text>
          <Text style={[styles.featureDesc, { color: palette.textSecondary }]}>
            {hub.mistakeCount > 0
              ? `${hub.mistakeCount} missed question${hub.mistakeCount > 1 ? 's' : ''} ready (+5 XP each)`
              : 'Zero mistakes! Keep climbing the Route.'}
          </Text>
        </View>
        {hub.mistakeCount > 0 ? (
          <View style={[styles.redBadge, { backgroundColor: palette.danger }]}>
            <Text style={styles.redBadgeText}>{hub.mistakeCount}</Text>
          </View>
        ) : null}
      </Pressable>

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
        📖 Interactive {activeLangName} Stories
      </Text>
      {stories.map((s) => {
        const locked = s.unlocked === false;
        return (
          <Pressable
            key={s.id}
            style={[
              styles.storyCard,
              {
                backgroundColor: locked
                  ? palette.surfaceMuted
                  : s.completed
                    ? palette.successBg
                    : palette.surfaceElevated,
                borderColor: locked
                  ? palette.border
                  : s.completed
                    ? palette.primary
                    : palette.warningBorder,
                opacity: locked ? 0.72 : 1,
              },
            ]}
            onPress={() => handleStoryPress(s)}
          >
            <Text style={styles.featureEmoji}>{locked ? '🔒' : s.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.featureTitle,
                  { color: locked ? palette.textSecondary : palette.textPrimary },
                ]}
              >
                {s.title} {s.completed ? '✅' : ''}
              </Text>
              <Text style={[styles.storyNative, { color: palette.accent }]}>{s.nativeTitle}</Text>
              <Text style={[styles.featureDesc, { color: palette.textSecondary }]}>
                {locked ? s.unlockHint || 'Complete earlier units to unlock' : s.subtitle}
              </Text>
            </View>
            <View
              style={[
                styles.xpPill,
                { backgroundColor: locked ? palette.surface : palette.warningBg },
              ]}
            >
              <Text
                style={[
                  styles.xpPillText,
                  { color: locked ? palette.textSecondary : palette.gold },
                ]}
              >
                {locked ? `Unit ${s.requiredUnits ?? ''}` : `+${s.xpReward} XP`}
              </Text>
            </View>
          </Pressable>
        );
      })}

      <Pressable
        style={[
          styles.featureCard,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
        onPress={() => setShowWords((prev) => !prev)}
      >
        <Text style={styles.featureEmoji}>📚</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.featureTitle, { color: palette.textPrimary }]}>
            Unlocked {activeLangName} Words ({hub.wordCount})
          </Text>
          <Text style={[styles.featureDesc, { color: palette.textSecondary }]}>
            Tap to {showWords ? 'hide' : 'practice'} flashcards with 🔊 & 🐢 audio
          </Text>
        </View>
        <Text style={[styles.chevron, { color: palette.textSecondary }]}>
          {showWords ? '▲' : '▼'}
        </Text>
      </Pressable>

      {showWords ? (
        <View style={styles.wordsList}>
          {hub.words.map((w, idx) => (
            <View
              key={idx}
              style={[
                styles.wordCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.wordScript, { color: palette.textPrimary }]}>{w.script}</Text>
                <Text style={[styles.wordTranslit, { color: palette.accent }]}>
                  {w.transliteration}
                </Text>
                <Text style={[styles.wordMeaning, { color: palette.textSecondary }]}>
                  {w.meaning}
                </Text>
              </View>
              <View style={styles.wordAudioCol}>
                <Pressable
                  style={[styles.miniAudio, { backgroundColor: palette.infoBg }]}
                  onPress={() => speak(w.script, false)}
                >
                  <Text style={styles.miniAudioText}>🔊</Text>
                </Pressable>
                <Pressable
                  style={[styles.miniAudio, { backgroundColor: palette.warningBg }]}
                  onPress={() => speak(w.script, true)}
                >
                  <Text style={styles.miniAudioText}>🐢</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
        Replay Completed Lessons
      </Text>
      {hub.completedLessons.length === 0 ? (
        <Text style={[styles.emptyHint, { color: palette.textSecondary }]}>
          Complete lessons on the Route to replay them here.
        </Text>
      ) : (
        hub.completedLessons.map((lesson) => (
          <Pressable
            key={lesson.id}
            style={[
              styles.lessonRow,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={() =>
              navigation.navigate('Lesson', {
                lessonId: lesson.id,
                title: lesson.title,
                mode: 'lesson',
              })
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.lessonTitle, { color: palette.textPrimary }]}>
                🔁 {lesson.title}
              </Text>
              <Text style={[styles.lessonDesc, { color: palette.textSecondary }]}>
                Best accuracy: {lesson.bestAccuracy}%
              </Text>
            </View>
            <View style={[styles.practicePill, { backgroundColor: palette.blue }]}>
              <Text style={styles.practicePillText}>PRACTICE</Text>
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, gap: 13, paddingBottom: 32 },
  heading: { fontSize: 26, fontWeight: '900' },
  sub: { fontSize: 13, marginBottom: 4 },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    gap: 12,
  },
  storyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    gap: 12,
  },
  storyNative: { fontSize: 13, fontWeight: '700', marginTop: 1 },
  xpPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  xpPillText: { fontSize: 11, fontWeight: '900' },
  featureEmoji: { fontSize: 28 },
  featureTitle: { fontSize: 15, fontWeight: '900' },
  featureDesc: { fontSize: 12, marginTop: 2 },
  redBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  redBadgeText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  chevron: { fontSize: 15, fontWeight: '800' },
  wordsList: { gap: 10 },
  wordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
  },
  wordScript: { fontSize: 20, fontWeight: '800' },
  wordTranslit: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  wordMeaning: { fontSize: 13, marginTop: 2 },
  wordAudioCol: { flexDirection: 'row', gap: 8 },
  miniAudio: { padding: 10, borderRadius: 12 },
  miniAudioText: { fontSize: 17 },
  sectionTitle: { fontSize: 17, fontWeight: '900', marginTop: 6 },
  emptyHint: { fontSize: 13 },
  lessonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
  },
  lessonTitle: { fontSize: 14, fontWeight: '800' },
  lessonDesc: { fontSize: 12, marginTop: 2 },
  practicePill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 11 },
  practicePillText: { color: '#FFF', fontWeight: '900', fontSize: 11 },
});
