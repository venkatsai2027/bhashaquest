import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { CourseData, CourseUnit, LessonSummary } from '../types';
import { HeaderStats } from '../components/HeaderStats';
import { GuidebookModal } from '../components/GuidebookModal';
import { computeShinobiRank } from '../utils/shinobiRank';

type RootStackParamList = {
  MainTabs: undefined;
  Lesson: { lessonId: string; title: string };
};

// Elegant S-curve horizontal offsets for the winding learning route
const PATH_OFFSETS = [0, -68, -28, 62, 26, -42];
const ROW_STEP_HEIGHT = 148;

export const HomeScreen: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { palette, isDark } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [course, setCourse] = useState<CourseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeGuidebookUnit, setActiveGuidebookUnit] = useState<CourseUnit | null>(null);

  // Subtle floating animation on the active START badge
  const floatAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -7, duration: 900, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  const loadCourse = useCallback(async () => {
    try {
      const langCode = user?.activeLanguageCode || 'kn';
      const [{ data }] = await Promise.all([
        apiClient.get<CourseData>(`/courses/${langCode}`),
        refreshProfile(),
      ]);
      setCourse(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.activeLanguageCode]);

  useFocusEffect(
    useCallback(() => {
      loadCourse();
    }, [loadCourse])
  );

  const handleLessonPress = (lesson: LessonSummary) => {
    if (!lesson.unlocked) {
      Alert.alert(
        'Lesson Locked 🔒',
        'Complete your current lesson on the route to unlock the next challenge!'
      );
      return;
    }
    navigation.navigate('Lesson', { lessonId: lesson.id, title: lesson.title });
  };

  const handleGuidePress = (unit: CourseUnit, isUnitUnlocked: boolean) => {
    if (!isUnitUnlocked || !unit.guidebook) {
      Alert.alert(
        'Unit Locked 🔒',
        'Complete the previous unit to unlock this unit and its Guidebook.'
      );
      return;
    }
    setActiveGuidebookUnit(unit);
  };

  if (loading || !course || !user) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const rank = user.shinobiRank || computeShinobiRank(user.xp);
  const summary = course.progressSummary;
  const totalLessons = summary?.totalLessons || 1;
  const completedLessons = summary?.completedLessons || 0;
  const overallPct = Math.min(100, Math.round((completedLessons / totalLessons) * 100));

  let globalNodeIdx = 0;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <HeaderStats
        nativeLanguageName={course.language.nativeName}
        streak={user.currentStreak}
        gems={user.gems ?? 50}
        hearts={user.hearts}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.primary}
            onRefresh={() => {
              setRefreshing(true);
              loadCourse();
            }}
          />
        }
      >
        {/* Stylish Hero Roadmap Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: rank.colorHex,
              shadowColor: palette.shadow,
            },
          ]}
        >
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroEyebrow, { color: palette.accent }]}>
                {course.language.name.toUpperCase()} SHINOBI ROUTE
              </Text>
              <Text style={[styles.heroTitle, { color: palette.textPrimary }]}>
                {rank.badge} {rank.name}
              </Text>
            </View>
            <View style={[styles.pctBadge, { backgroundColor: rank.colorHex }]}>
              <Text style={styles.pctBadgeText}>{overallPct}%</Text>
            </View>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: palette.surfaceMuted }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${overallPct}%`, backgroundColor: rank.colorHex },
              ]}
            />
          </View>

          <View style={styles.heroStatsRow}>
            <Text style={[styles.heroStatText, { color: palette.textSecondary }]}>
              {summary?.completedUnits ?? 0}/{summary?.totalUnits ?? course.units.length} Units
            </Text>
            <Text style={[styles.heroDot, { color: palette.border }]}>•</Text>
            <Text style={[styles.heroStatText, { color: palette.textSecondary }]}>
              {completedLessons}/{summary?.totalLessons ?? 0} Lessons
            </Text>
            <Text style={[styles.heroDot, { color: palette.border }]}>•</Text>
            <Text style={[styles.heroStatText, { color: palette.gold }]}>
              {user.xp} XP
            </Text>
          </View>
        </View>

        {/* Winding Unit Sections */}
        {course.units.map((unit) => {
          const isUnitUnlocked = unit.unlocked ?? unit.lessons.some((l) => l.unlocked);
          const doneInUnit = unit.lessons.filter((l) => l.completed).length;
          const bannerBg = isUnitUnlocked ? unit.colorHex : isDark ? '#1A2436' : '#94A3B8';

          return (
            <View key={unit.id} style={styles.unitSection}>
              {/* Stylish Unit Banner */}
              <View
                style={[
                  styles.unitBanner,
                  {
                    backgroundColor: bannerBg,
                    borderColor: isUnitUnlocked
                      ? 'rgba(255,255,255,0.22)'
                      : palette.border,
                  },
                ]}
              >
                <View style={styles.unitStripe} />
                <View style={{ flex: 1 }}>
                  <View style={styles.unitTopMeta}>
                    <Text style={styles.unitBadgeText}>
                      {isUnitUnlocked ? `UNIT ${unit.orderIndex}` : `🔒 LOCKED • UNIT ${unit.orderIndex}`}
                    </Text>
                    <View style={styles.unitCountPill}>
                      <Text style={styles.unitCountText}>
                        {doneInUnit}/{unit.lessons.length}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.unitTitle}>
                    {unit.title.replace(/^Unit \d+:\s*/i, '')}
                  </Text>
                  <Text style={styles.unitDesc}>
                    {isUnitUnlocked
                      ? unit.description
                      : 'Finish the previous unit to unlock this stage'}
                  </Text>
                </View>

                <Pressable
                  style={[styles.guideBtn, !isUnitUnlocked && styles.guideBtnLocked]}
                  onPress={() => handleGuidePress(unit, isUnitUnlocked)}
                >
                  <Text style={styles.guideBtnText}>
                    {isUnitUnlocked ? '📖 Guide' : '🔒'}
                  </Text>
                </Pressable>
              </View>

              {/* Connected Winding Lesson Nodes */}
              <View style={styles.pathColumn}>
                {unit.lessons.map((lesson, idx) => {
                  const currentOffset = PATH_OFFSETS[globalNodeIdx % PATH_OFFSETS.length];
                  const nextOffset = PATH_OFFSETS[(globalNodeIdx + 1) % PATH_OFFSETS.length];
                  const hasNext = idx < unit.lessons.length - 1;
                  globalNodeIdx += 1;

                  // Compute angled connector track between this node and the next
                  const dx = nextOffset - currentOffset;
                  const dy = ROW_STEP_HEIGHT;
                  const segLength = Math.sqrt(dx * dx + dy * dy) - 34;
                  const angleDeg = (-Math.atan2(dx, dy) * 180) / Math.PI;
                  const midX = (currentOffset + nextOffset) / 2;

                  const trackColor = lesson.completed
                    ? palette.gold
                    : lesson.unlocked
                      ? unit.colorHex
                      : palette.pathTrack;

                  const circleBg = lesson.completed
                    ? palette.gold
                    : lesson.unlocked
                      ? unit.colorHex
                      : palette.locked;
                  const circleBorder = lesson.completed
                    ? palette.goldDark
                    : lesson.unlocked
                      ? 'rgba(0,0,0,0.32)'
                      : palette.lockedDark;
                  const icon = lesson.completed ? '⭐' : lesson.unlocked ? '▶' : '🔒';

                  return (
                    <View key={lesson.id} style={styles.nodeRow}>
                      {hasNext ? (
                        <View
                          pointerEvents="none"
                          style={[
                            styles.connectorLine,
                            {
                              height: segLength,
                              backgroundColor: trackColor,
                              opacity: lesson.unlocked ? 0.9 : 0.55,
                              transform: [
                                { translateX: midX },
                                { translateY: dy / 2 - 4 },
                                { rotate: `${angleDeg}deg` },
                              ],
                            },
                          ]}
                        />
                      ) : null}

                      <View
                        style={[
                          styles.nodeWrapper,
                          { transform: [{ translateX: currentOffset }] },
                        ]}
                      >
                        {lesson.isCurrent ? (
                          <Animated.View
                            style={[
                              styles.startBubble,
                              {
                                backgroundColor: palette.surfaceElevated,
                                borderColor: unit.colorHex,
                                transform: [{ translateY: floatAnim }],
                              },
                            ]}
                          >
                            <Text style={[styles.startBubbleText, { color: unit.colorHex }]}>
                              START
                            </Text>
                          </Animated.View>
                        ) : null}

                        <View
                          style={[
                            styles.nodeHalo,
                            lesson.isCurrent && {
                              borderColor: unit.colorHex,
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.06)'
                                : 'rgba(15,23,42,0.05)',
                            },
                          ]}
                        >
                          <Pressable
                            onPress={() => handleLessonPress(lesson)}
                            style={({ pressed }) => [
                              styles.lessonCircle,
                              {
                                backgroundColor: circleBg,
                                borderBottomColor: circleBorder,
                                transform: [{ translateY: pressed ? 3 : 0 }],
                              },
                            ]}
                          >
                            <View style={styles.innerGloss} />
                            <Text style={[styles.nodeIcon, !lesson.unlocked && { opacity: 0.6 }]}>
                              {icon}
                            </Text>
                          </Pressable>
                        </View>

                        <View
                          style={[
                            styles.nodeLabelPill,
                            {
                              backgroundColor: isDark
                                ? 'rgba(17,24,39,0.88)'
                                : 'rgba(255,255,255,0.92)',
                              borderColor: lesson.isCurrent ? unit.colorHex : palette.border,
                            },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.nodeTitle,
                              {
                                color: lesson.unlocked
                                  ? palette.textPrimary
                                  : palette.textSecondary,
                              },
                            ]}
                          >
                            {lesson.title}
                          </Text>
                          <Text
                            style={[
                              styles.nodeMeta,
                              {
                                color: lesson.completed
                                  ? palette.gold
                                  : lesson.unlocked
                                    ? palette.primary
                                    : palette.textSecondary,
                              },
                            ]}
                          >
                            {lesson.completed
                              ? `${lesson.bestAccuracy}% mastery`
                              : lesson.unlocked
                                ? `+${lesson.xpReward} XP`
                                : 'Locked'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <GuidebookModal
        unit={activeGuidebookUnit}
        ttsLocale={course.language.ttsLocale}
        onClose={() => setActiveGuidebookUnit(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 16, paddingBottom: 32, gap: 28 },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    gap: 12,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  heroTitle: { fontSize: 22, fontWeight: '900', marginTop: 2 },
  pctBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
  },
  pctBadgeText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999 },
  heroStatsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroStatText: { fontSize: 12, fontWeight: '800' },
  heroDot: { fontSize: 14, fontWeight: '900' },
  unitSection: { gap: 16 },
  unitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  unitStripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  unitTopMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  unitBadgeText: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  unitCountPill: {
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unitCountText: { color: '#FFF', fontSize: 10, fontWeight: '900' },
  unitTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  unitDesc: { color: 'rgba(255,255,255,0.88)', fontSize: 12, marginTop: 3, lineHeight: 17 },
  guideBtn: {
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  guideBtnLocked: {
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  guideBtnText: { color: '#FFF', fontWeight: '800', fontSize: 12 },
  pathColumn: { alignItems: 'center', paddingVertical: 10 },
  nodeRow: {
    width: '100%',
    height: ROW_STEP_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectorLine: {
    position: 'absolute',
    width: 10,
    borderRadius: 999,
  },
  nodeWrapper: { alignItems: 'center', zIndex: 2 },
  startBubble: {
    position: 'absolute',
    top: -34,
    borderWidth: 2,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    zIndex: 10,
  },
  startBubbleText: { fontWeight: '900', fontSize: 11, letterSpacing: 1.2 },
  nodeHalo: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 3,
    borderColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lessonCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 6,
    overflow: 'hidden',
  },
  innerGloss: {
    position: 'absolute',
    top: 6,
    width: 44,
    height: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  nodeIcon: { fontSize: 27, color: '#FFF' },
  nodeLabelPill: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    maxWidth: 175,
  },
  nodeTitle: { fontSize: 12, fontWeight: '800', textAlign: 'center' },
  nodeMeta: { fontSize: 10, fontWeight: '800', marginTop: 1 },
});
