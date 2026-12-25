import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { LeaderboardEntry, ShinobiRankInfo } from '../types';
import { AvatarView } from '../components/AvatarView';
import {
  buildPublicProfileUrl,
  computeShinobiRank,
  SHINOBI_RANK_TIERS,
} from '../utils/shinobiRank';

export const LeaderboardScreen: React.FC = () => {
  const { user } = useAuth();
  const { palette } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const [leagueName, setLeagueName] = useState('Friends Shinobi Ranks');
  const [myRank, setMyRank] = useState<ShinobiRankInfo | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLeaderboard = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{
        leagueName: string;
        myRank?: ShinobiRankInfo;
        leaderboard: LeaderboardEntry[];
      }>('/progress/leaderboard');
      setLeagueName(data.leagueName);
      setMyRank(data.myRank || null);
      setEntries(data.leaderboard);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadLeaderboard();
    }, [loadLeaderboard])
  );

  const handleShareMyRank = async () => {
    if (!user) return;
    const rank = myRank || computeShinobiRank(user.xp);
    const url = buildPublicProfileUrl(user.username);
    await Share.share({
      message: `${rank.badge} I'm ranked ${rank.name} (${user.xp} XP) on BhashaQuest! Can you beat me to Hokage? 👑\n${url}`,
    });
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const rankBadge = (rank: number) => {
    if (rank === 1) return '🥇';
    if (rank === 2) return '🥈';
    if (rank === 3) return '🥉';
    return `${rank}`;
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          styles.banner,
          { backgroundColor: palette.warningBg, borderColor: palette.warningBorder },
        ]}
      >
        <Text style={styles.trophy}>{myRank?.badge || '🍥'}</Text>
        <Text style={[styles.league, { color: palette.textPrimary }]}>{leagueName}</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>
          Competing with your friends only — climb from Academy Student to Hokage (5,500+ XP)!
        </Text>
        <View style={styles.bannerBtns}>
          <Pressable
            style={[styles.shareRankBtn, { backgroundColor: palette.gold }]}
            onPress={handleShareMyRank}
          >
            <Text style={styles.shareRankText}>📤 Share Rank</Text>
          </Pressable>
          <Pressable
            style={[
              styles.addFriendBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            onPress={() => navigation.navigate('Friends')}
          >
            <Text style={[styles.addFriendText, { color: palette.textPrimary }]}>
              👥 Find Friends
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tierRow}
      >
        {SHINOBI_RANK_TIERS.map((t) => {
          const isCurrent = myRank?.name === t.name;
          return (
            <View
              key={t.name}
              style={[
                styles.tierChip,
                {
                  backgroundColor: isCurrent ? t.colorHex : palette.surfaceElevated,
                  borderColor: t.colorHex,
                },
              ]}
            >
              <Text
                style={[
                  styles.tierChipText,
                  { color: isCurrent ? '#FFF' : palette.textPrimary },
                ]}
              >
                {t.badge} {t.name}
              </Text>
              <Text
                style={[
                  styles.tierXp,
                  { color: isCurrent ? '#FFF' : palette.textSecondary },
                ]}
              >
                {t.minXp}+ XP
              </Text>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.list}>
        {entries.map((entry) => {
          const sRank = entry.shinobiRank || computeShinobiRank(entry.xp);
          return (
            <View
              key={entry.username}
              style={[
                styles.row,
                {
                  backgroundColor: entry.isCurrentUser
                    ? palette.successBg
                    : palette.surfaceElevated,
                  borderColor: entry.isCurrentUser ? palette.primary : palette.border,
                },
              ]}
            >
              <Text style={[styles.rank, { color: palette.textSecondary }]}>
                {rankBadge(entry.rank)}
              </Text>
              <AvatarView
                avatarKey={entry.avatarKey}
                avatarUrl={entry.avatarUrl}
                size={44}
                borderColor={sRank.colorHex}
              />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.name, { color: palette.textPrimary }]} numberOfLines={1}>
                    {entry.displayName} {entry.isCurrentUser ? '(You)' : ''}
                  </Text>
                  {entry.nativeLanguage ? (
                    <View
                      style={[
                        styles.nativePill,
                        { backgroundColor: palette.infoBg, borderColor: palette.infoBorder },
                      ]}
                    >
                      <Text style={[styles.nativePillText, { color: palette.blue }]}>
                        🗣️ {entry.nativeLanguage}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.meta, { color: palette.textSecondary }]}>
                  {sRank.badge} {sRank.name} • 🔥 {entry.currentStreak}
                </Text>
              </View>
              <Text style={[styles.xp, { color: palette.accent }]}>{entry.xp} XP</Text>
            </View>
          );
        })}
      </View>

      {entries.length <= 1 ? (
        <Pressable
          style={[
            styles.emptyCta,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
          onPress={() => navigation.navigate('Friends')}
        >
          <Text style={[styles.emptyCtaText, { color: palette.blue }]}>
            + Search & Follow friends to compete together on Ranks!
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  banner: {
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
  },
  trophy: { fontSize: 42 },
  league: { fontSize: 19, fontWeight: '900', marginTop: 6, textAlign: 'center' },
  sub: { fontSize: 12, marginTop: 4, textAlign: 'center' },
  bannerBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  shareRankBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  shareRankText: { color: '#111827', fontWeight: '900', fontSize: 13 },
  addFriendBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  addFriendText: { fontWeight: '900', fontSize: 13 },
  tierRow: { gap: 8, paddingVertical: 4 },
  tierChip: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  tierChipText: { fontSize: 12, fontWeight: '800' },
  tierXp: { fontSize: 10, fontWeight: '700', marginTop: 1 },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 10,
  },
  rank: { width: 28, textAlign: 'center', fontSize: 16, fontWeight: '900' },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  name: { fontSize: 15, fontWeight: '800' },
  nativePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  nativePillText: { fontSize: 10, fontWeight: '800' },
  meta: { fontSize: 12, marginTop: 2, fontWeight: '600' },
  xp: { fontSize: 15, fontWeight: '900' },
  emptyCta: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  emptyCtaText: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
});
