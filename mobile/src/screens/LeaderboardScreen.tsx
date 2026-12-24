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
import { useFocusEffect } from '@react-navigation/native';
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
  const [leagueName, setLeagueName] = useState('Shinobi Rankings');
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
          styles.headerCard,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.gold },
        ]}
      >
        <Text style={styles.trophy}>{myRank?.badge || '👑'}</Text>
        <Text style={[styles.league, { color: palette.textPrimary }]}>{leagueName}</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>
          Climb from Academy Student all the way to Hokage (5,500+ XP)!
        </Text>
        <Pressable
          style={[styles.shareBtn, { backgroundColor: palette.gold }]}
          onPress={handleShareMyRank}
        >
          <Text style={styles.shareBtnText}>📤 Share My Shinobi Rank</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tierStrip}
      >
        {SHINOBI_RANK_TIERS.map((tier) => {
          const isMine = myRank?.name === tier.name;
          return (
            <View
              key={tier.name}
              style={[
                styles.tierChip,
                {
                  borderColor: tier.colorHex,
                  backgroundColor: isMine ? tier.colorHex : palette.surfaceElevated,
                },
              ]}
            >
              <Text style={[styles.tierName, { color: isMine ? '#FFF' : palette.textPrimary }]}>
                {tier.badge} {tier.name}
              </Text>
              <Text
                style={[
                  styles.tierXp,
                  { color: isMine ? 'rgba(255,255,255,0.9)' : palette.textSecondary },
                ]}
              >
                {tier.minXp}+ XP
              </Text>
            </View>
          );
        })}
      </ScrollView>

      {entries.map((item) => {
        const sRank = item.shinobiRank || computeShinobiRank(item.xp);
        return (
          <View
            key={item.username}
            style={[
              styles.row,
              {
                backgroundColor: item.isCurrentUser ? palette.successBg : palette.surfaceElevated,
                borderColor: item.isCurrentUser ? palette.primary : palette.border,
              },
            ]}
          >
            <Text style={[styles.rank, { color: palette.textPrimary }]}>
              {rankBadge(item.rank)}
            </Text>
            <AvatarView
              avatarKey={item.avatarKey}
              avatarUrl={item.avatarUrl}
              size={44}
              borderColor={sRank.colorHex}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: palette.textPrimary }]}>
                {item.displayName} {item.isCurrentUser ? '(You)' : ''}
              </Text>
              <Text style={[styles.handle, { color: palette.textSecondary }]}>
                {sRank.badge} {sRank.name} • 🔥 {item.currentStreak}
              </Text>
            </View>
            <Text style={[styles.xp, { color: palette.accent }]}>{item.xp} XP</Text>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  headerCard: {
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    marginBottom: 4,
  },
  trophy: { fontSize: 40 },
  league: { fontSize: 19, fontWeight: '900', marginTop: 4, textAlign: 'center' },
  sub: { fontSize: 12, marginTop: 4, textAlign: 'center' },
  shareBtn: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  shareBtnText: { color: '#090D16', fontWeight: '900', fontSize: 13 },
  tierStrip: { gap: 8, paddingVertical: 4 },
  tierChip: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  tierName: { fontSize: 12, fontWeight: '900' },
  tierXp: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  rank: { width: 28, textAlign: 'center', fontSize: 16, fontWeight: '900' },
  name: { fontSize: 15, fontWeight: '800' },
  handle: { fontSize: 12, marginTop: 2, fontWeight: '600' },
  xp: { fontSize: 15, fontWeight: '900' },
});
