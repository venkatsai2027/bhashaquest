import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { AvatarView } from '../components/AvatarView';
import { ShinobiRankInfo } from '../types';
import { computeShinobiRank } from '../utils/shinobiRank';

interface FriendItem {
  username: string;
  displayName: string;
  bio?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  favoriteSongTitle?: string | null;
  favoriteSongArtist?: string | null;
  xp: number;
  currentStreak: number;
  shinobiRank?: ShinobiRankInfo;
}

interface FeedItem {
  id: string;
  username: string;
  displayName: string;
  message: string;
}

export const FriendsScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const [usernameInput, setUsernameInput] = useState('');
  const [following, setFollowing] = useState<FriendItem[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const loadFriends = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/social/friends');
      setFollowing(data.following);
      setFollowersCount(data.followersCount);
      setFeed(data.feed);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFriends();
    }, [loadFriends])
  );

  const handleFollow = async () => {
    const clean = usernameInput.trim().replace(/^@/, '');
    if (!clean) return;
    setAdding(true);
    try {
      const { data } = await apiClient.post('/social/follow', { username: clean });
      Alert.alert('Friend Added! 🎉', data.message);
      setUsernameInput('');
      await loadFriends();
    } catch (err: any) {
      Alert.alert('Could not follow', err?.response?.data?.error || 'Check the username.');
    } finally {
      setAdding(false);
    }
  };

  const handleUnfollow = async (username: string) => {
    await apiClient.delete(`/social/unfollow/${username}`);
    await loadFriends();
  };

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
    >
      <Text style={[styles.statsLine, { color: palette.textSecondary }]}>
        Following {following.length} • Followers {followersCount}
      </Text>

      <View style={styles.addRow}>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              color: palette.textPrimary,
            },
          ]}
          placeholder="Add friend by @username"
          placeholderTextColor={palette.textSecondary}
          value={usernameInput}
          onChangeText={setUsernameInput}
          autoCapitalize="none"
        />
        <Pressable
          style={[
            styles.addBtn,
            { backgroundColor: palette.blue, borderBottomColor: palette.blueDark },
          ]}
          onPress={handleFollow}
          disabled={adding}
        >
          <Text style={styles.addBtnText}>{adding ? '...' : 'FOLLOW'}</Text>
        </Pressable>
      </View>

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
        Following (30m Encrypted Chat)
      </Text>
      {following.length === 0 ? (
        <Text style={[styles.empty, { color: palette.textSecondary }]}>
          No friends yet—follow another BhashaQuest learner by @username!
        </Text>
      ) : (
        following.map((f) => {
          const rank = f.shinobiRank || computeShinobiRank(f.xp);
          return (
            <View
              key={f.username}
              style={[
                styles.friendCard,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <View style={styles.friendTop}>
                <AvatarView
                  avatarKey={f.avatarKey}
                  avatarUrl={f.avatarUrl}
                  size={48}
                  borderColor={rank.colorHex}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{f.displayName}</Text>
                  <Text style={[styles.meta, { color: palette.textSecondary }]}>
                    @{f.username} • {rank.badge} {rank.name} • ⚡ {f.xp} XP
                  </Text>
                  {f.bio ? (
                    <Text style={[styles.bio, { color: palette.textPrimary }]} numberOfLines={2}>
                      {f.bio}
                    </Text>
                  ) : null}
                  {f.favoriteSongTitle ? (
                    <Text style={[styles.song, { color: palette.accent }]} numberOfLines={1}>
                      🎵 {f.favoriteSongTitle}
                      {f.favoriteSongArtist ? ` — ${f.favoriteSongArtist}` : ''}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.actionsRow}>
                <Pressable
                  style={[
                    styles.chatBtn,
                    { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
                  ]}
                  onPress={() =>
                    navigation.navigate('Chat', {
                      username: f.username,
                      displayName: f.displayName,
                    })
                  }
                >
                  <Text style={styles.chatBtnText}>💬 30m Chat</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleUnfollow(f.username)}
                  style={[styles.unfollowBtn, { backgroundColor: palette.surfaceMuted }]}
                >
                  <Text style={[styles.unfollowText, { color: palette.textSecondary }]}>
                    Unfollow
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
        Friends Activity Feed
      </Text>
      {feed.length === 0 ? (
        <Text style={[styles.empty, { color: palette.textSecondary }]}>
          Completed lessons from friends you follow will appear here.
        </Text>
      ) : (
        feed.map((item) => (
          <View
            key={item.id}
            style={[
              styles.feedCard,
              { backgroundColor: palette.successBg, borderColor: palette.primary },
            ]}
          >
            <Text style={[styles.feedTitle, { color: palette.textPrimary }]}>
              {item.displayName}
            </Text>
            <Text style={[styles.feedMsg, { color: palette.textSecondary }]}>{item.message}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  statsLine: { fontSize: 13, fontWeight: '800' },
  addRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  addBtn: {
    borderBottomWidth: 3,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '900', marginTop: 6 },
  empty: { fontSize: 13 },
  friendCard: { borderWidth: 1.5, borderRadius: 18, padding: 14, gap: 10 },
  friendTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15, fontWeight: '900' },
  meta: { fontSize: 12, marginTop: 2, fontWeight: '600' },
  bio: { fontSize: 12, marginTop: 4 },
  song: { fontSize: 11, fontWeight: '700', marginTop: 3 },
  actionsRow: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  chatBtn: { borderBottomWidth: 3, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  chatBtnText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  unfollowBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  unfollowText: { fontSize: 12, fontWeight: '700' },
  feedCard: { borderWidth: 1.5, borderRadius: 14, padding: 14 },
  feedTitle: { fontSize: 14, fontWeight: '800' },
  feedMsg: { fontSize: 13, marginTop: 2 },
});
