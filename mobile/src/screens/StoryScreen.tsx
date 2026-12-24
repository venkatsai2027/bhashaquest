import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import * as Speech from 'expo-speech';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';

type Params = { Story: { storyId: string; title: string } };

interface StoryLine {
  speaker: string;
  avatar: string;
  script: string;
  transliteration: string;
  translation: string;
  question?: {
    prompt: string;
    options: string[];
    correctAnswer: string;
  };
}

interface StoryDetail {
  id: string;
  title: string;
  nativeTitle: string;
  emoji: string;
  xpReward: number;
  ttsLocale: string;
  dialogue: StoryLine[];
}

export const StoryScreen: React.FC = () => {
  const route = useRoute<RouteProp<Params, 'Story'>>();
  const navigation = useNavigation();
  const { palette } = useTheme();
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [visibleCount, setVisibleCount] = useState(1);
  const [answeredLines, setAnsweredLines] = useState<Record<number, boolean>>({});
  const [wrongOption, setWrongOption] = useState<string | null>(null);
  const [completedReward, setCompletedReward] = useState<{ xp: number; gems: number } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await apiClient.get<StoryDetail>(
          `/stories/detail/${route.params.storyId}`
        );
        setStory(data);
        if (data.dialogue[0]?.script) {
          Speech.speak(data.dialogue[0].script, { language: data.ttsLocale, rate: 0.85 });
        }
      } catch (err: any) {
        Alert.alert('Unable to load story', err?.response?.data?.error || 'Please try again.');
        navigation.goBack();
      }
    })();
    return () => {
      Speech.stop();
    };
  }, [route.params.storyId]);

  if (!story) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (completedReward) {
    return (
      <View style={[styles.celebrate, { backgroundColor: palette.background }]}>
        <Text style={styles.bigEmoji}>{story.emoji}</Text>
        <Text style={[styles.doneTitle, { color: palette.gold }]}>Story Complete!</Text>
        <Text style={[styles.doneSub, { color: palette.textSecondary }]}>{story.nativeTitle}</Text>
        <View style={styles.rewardRow}>
          <Text
            style={[
              styles.rewardPill,
              {
                backgroundColor: palette.warningBg,
                color: palette.textPrimary,
                borderColor: palette.warningBorder,
              },
            ]}
          >
            ⚡ +{completedReward.xp} XP
          </Text>
          <Text
            style={[
              styles.rewardPill,
              {
                backgroundColor: palette.infoBg,
                color: palette.textPrimary,
                borderColor: palette.infoBorder,
              },
            ]}
          >
            💎 +{completedReward.gems} Gems
          </Text>
        </View>
        <Pressable
          style={[
            styles.continueBtn,
            { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
          ]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.continueText}>CONTINUE</Text>
        </Pressable>
      </View>
    );
  }

  const lastIdx = visibleCount - 1;
  const currentLine = story.dialogue[lastIdx];
  const needsQuestionAnswer = Boolean(currentLine?.question && !answeredLines[lastIdx]);
  const isFinishedDialogue = visibleCount >= story.dialogue.length && !needsQuestionAnswer;

  const speakLine = (text: string, slow = false) => {
    if (!text) return;
    Speech.stop();
    Speech.speak(text, { language: story.ttsLocale, rate: slow ? 0.5 : 0.85 });
  };

  const handleAnswer = (opt: string) => {
    if (!currentLine?.question) return;
    if (opt === currentLine.question.correctAnswer) {
      setWrongOption(null);
      setAnsweredLines((prev) => ({ ...prev, [lastIdx]: true }));
    } else {
      setWrongOption(opt);
    }
  };

  const handleContinue = async () => {
    if (isFinishedDialogue) {
      try {
        const { data } = await apiClient.post(`/stories/${story.id}/complete`);
        setCompletedReward({ xp: data.xpEarned, gems: data.gemsEarned });
      } catch (err: any) {
        Alert.alert('Could not save story', err?.response?.data?.error || 'Try again.');
      }
      return;
    }
    const nextCount = visibleCount + 1;
    setVisibleCount(nextCount);
    const nextLine = story.dialogue[nextCount - 1];
    if (nextLine?.script) {
      speakLine(nextLine.script, false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.storyHeader}>
          <Text style={styles.storyEmoji}>{story.emoji}</Text>
          <Text style={[styles.storyTitle, { color: palette.textPrimary }]}>{story.title}</Text>
          <Text style={[styles.storyNative, { color: palette.accent }]}>{story.nativeTitle}</Text>
        </View>

        {story.dialogue.slice(0, visibleCount).map((line, idx) => (
          <View key={idx} style={styles.bubbleWrap}>
            <View
              style={[
                styles.bubble,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <View style={styles.speakerRow}>
                <Text style={[styles.speaker, { color: palette.textSecondary }]}>
                  {line.avatar || '🧑🏽'} {line.speaker}
                </Text>
                <View style={styles.audioBtns}>
                  <Pressable onPress={() => speakLine(line.script, false)}>
                    <Text style={styles.audioIcon}>🔊</Text>
                  </Pressable>
                  <Pressable onPress={() => speakLine(line.script, true)}>
                    <Text style={styles.audioIcon}>🐢</Text>
                  </Pressable>
                </View>
              </View>
              <Text style={[styles.script, { color: palette.textPrimary }]}>{line.script}</Text>
              <Text style={[styles.translit, { color: palette.accent }]}>
                {line.transliteration}
              </Text>
              <Text style={[styles.translation, { color: palette.textSecondary }]}>
                {line.translation}
              </Text>
            </View>

            {line.question && idx === lastIdx && !answeredLines[idx] ? (
              <View
                style={[
                  styles.questionBox,
                  { backgroundColor: palette.warningBg, borderColor: palette.warningBorder },
                ]}
              >
                <Text style={[styles.qPrompt, { color: palette.textPrimary }]}>
                  ❓ {line.question.prompt}
                </Text>
                {line.question.options.map((opt) => (
                  <Pressable
                    key={opt}
                    onPress={() => handleAnswer(opt)}
                    style={[
                      styles.qOpt,
                      {
                        backgroundColor:
                          wrongOption === opt ? palette.dangerBg : palette.surface,
                        borderColor:
                          wrongOption === opt ? palette.danger : palette.border,
                      },
                    ]}
                  >
                    <Text style={[styles.qOptText, { color: palette.textPrimary }]}>{opt}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>

      <Pressable
        disabled={needsQuestionAnswer}
        onPress={handleContinue}
        style={[
          styles.continueBtn,
          {
            backgroundColor: needsQuestionAnswer ? palette.locked : palette.primary,
            borderBottomColor: needsQuestionAnswer ? palette.lockedDark : palette.primaryDark,
          },
        ]}
      >
        <Text style={styles.continueText}>
          {isFinishedDialogue ? 'FINISH STORY' : 'CONTINUE'}
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { gap: 14, paddingBottom: 24 },
  storyHeader: { alignItems: 'center', paddingVertical: 10 },
  storyEmoji: { fontSize: 44 },
  storyTitle: { fontSize: 22, fontWeight: '900', marginTop: 4, textAlign: 'center' },
  storyNative: { fontSize: 16, fontWeight: '700', marginTop: 2, textAlign: 'center' },
  bubbleWrap: { gap: 10 },
  bubble: {
    borderRadius: 16,
    padding: 15,
    borderWidth: 1.5,
  },
  speakerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  speaker: { fontSize: 13, fontWeight: '800' },
  audioBtns: { flexDirection: 'row', gap: 10 },
  audioIcon: { fontSize: 18 },
  script: { fontSize: 20, fontWeight: '800' },
  translit: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  translation: { fontSize: 14, marginTop: 4 },
  questionBox: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 2,
    gap: 8,
  },
  qPrompt: { fontSize: 15, fontWeight: '800' },
  qOpt: {
    borderWidth: 2,
    borderRadius: 12,
    padding: 12,
  },
  qOptText: { fontSize: 14, fontWeight: '700' },
  continueBtn: {
    borderBottomWidth: 4,
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    width: '100%',
  },
  continueText: { color: '#FFF', fontSize: 16, fontWeight: '900', letterSpacing: 0.6 },
  celebrate: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  bigEmoji: { fontSize: 64 },
  doneTitle: { fontSize: 28, fontWeight: '900' },
  doneSub: { fontSize: 17, fontWeight: '700' },
  rewardRow: { flexDirection: 'row', gap: 12, marginVertical: 16 },
  rewardPill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 16,
    fontWeight: '900',
  },
});
