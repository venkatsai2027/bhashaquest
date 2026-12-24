import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { DailyQuest } from '../types';

export const QuestsScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const [quests, setQuests] = useState<DailyQuest[]>([]);
  const [loading, setLoading] = useState(true);

  const loadQuests = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{ quests: DailyQuest[] }>('/progress/quests');
      setQuests(data.quests);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadQuests();
    }, [loadQuests])
  );

  if (loading) {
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
      <View style={[styles.banner, { backgroundColor: palette.purple }]}>
        <Text style={styles.bannerTitle}>🎯 Daily Missions</Text>
        <Text style={styles.bannerSub}>
          Complete today's shinobi quests and earn bonus Gems for the Shop!
        </Text>
        <Pressable style={styles.shopBtn} onPress={() => navigation.navigate('Shop')}>
          <Text style={styles.shopBtnText}>🛍️ Open Gem Shop</Text>
        </Pressable>
      </View>

      {quests.map((q) => {
        const pct = Math.min(100, Math.round((q.current / q.target) * 100));
        return (
          <View
            key={q.id}
            style={[
              styles.card,
              {
                backgroundColor: q.completed ? palette.successBg : palette.surfaceElevated,
                borderColor: q.completed ? palette.primary : palette.border,
              },
            ]}
          >
            <View style={styles.row}>
              <Text style={styles.icon}>{q.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: palette.textPrimary }]}>{q.title}</Text>
                <View style={[styles.track, { backgroundColor: palette.surfaceMuted }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${pct}%`,
                        backgroundColor: q.completed ? palette.primary : palette.gold,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.progressText, { color: palette.textSecondary }]}>
                  {q.current} / {q.target} {q.completed ? '• Completed ✅' : ''}
                </Text>
              </View>
              <View style={[styles.rewardBadge, { backgroundColor: palette.infoBg }]}>
                <Text style={[styles.rewardText, { color: palette.blue }]}>
                  +{q.rewardGems} 💎
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  banner: { borderRadius: 22, padding: 20, gap: 8 },
  bannerTitle: { color: '#FFF', fontSize: 22, fontWeight: '900' },
  bannerSub: { color: 'rgba(255,255,255,0.9)', fontSize: 13, lineHeight: 19 },
  shopBtn: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 4,
  },
  shopBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  card: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { fontSize: 28 },
  title: { fontSize: 15, fontWeight: '800', marginBottom: 8 },
  track: { height: 9, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  progressText: { fontSize: 12, marginTop: 5, fontWeight: '600' },
  rewardBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  rewardText: { fontWeight: '800', fontSize: 12 },
});
