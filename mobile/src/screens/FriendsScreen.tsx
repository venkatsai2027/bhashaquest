import React, { useCallback, useEffect, useState } from 'react';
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
import { useNotifications } from '../context/NotificationsContext';
import { AvatarView } from '../components/AvatarView';
import { ShinobiRankInfo } from '../types';
import { computeShinobiRank } from '../utils/shinobiRank';

type FriendStatus = 'NONE' | 'PENDING_SENT' | 'PENDING_RECEIVED' | 'ACCEPTED';

interface FriendItem {
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  bio?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  favoriteSongTitle?: string | null;
  favoriteSongArtist?: string | null;
  xp: number;
  currentStreak: number;
  friendStatus?: FriendStatus;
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
  const { refreshSummary } = useNotifications();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendItem[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendItem[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUser, setBusyUser] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/social/friends');
      setFriends(data.friends || data.following || []);
      setIncomingRequests(data.incomingRequests || []);
      setSentRequests(data.sentRequests || []);
      setFeed(data.feed || []);
      void refreshSummary();
    } finally {
      setLoading(false);
    }
  }, [refreshSummary]);

  useFocusEffect(
    useCallback(() => {
      void loadFriends();
    }, [loadFriends])
  );

  // Live instant search as user types
  useEffect(() => {
    const clean = searchQuery.trim().replace(/^@/, '');
    if (!clean) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await apiClient.get<{ users: FriendItem[] }>(
          `/social/search?q=${encodeURIComponent(clean)}`
        );
        setSearchResults(data.users || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSendRequest = async (username: string) => {
    setBusyUser(username);
    try {
      const { data } = await apiClient.post('/social/request', { username });
      const nextStatus: FriendStatus = data.status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING_SENT';
      setSearchResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, friendStatus: nextStatus } : u))
      );
      await loadFriends();
    } catch (err: any) {
      Alert.alert('Cannot send request', err?.response?.data?.error || 'Try again.');
    } finally {
      setBusyUser(null);
    }
  };

  const handleAcceptRequest = async (username: string) => {
    setBusyUser(username);
    try {
      await apiClient.post(`/social/requests/${username}/accept`);
      setSearchResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, friendStatus: 'ACCEPTED' } : u))
      );
      await loadFriends();
    } catch (err: any) {
      Alert.alert('Cannot accept', err?.response?.data?.error || 'Try again.');
    } finally {
      setBusyUser(null);
    }
  };

  const handleDeclineRequest = async (username: string) => {
    setBusyUser(username);
    try {
      await apiClient.post(`/social/requests/${username}/decline`);
      setSearchResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, friendStatus: 'NONE' } : u))
      );
      await loadFriends();
    } finally {
      setBusyUser(null);
    }
  };

  const handleRemoveOrCancel = async (username: string) => {
    setBusyUser(username);
    try {
      await apiClient.delete(`/social/follow/${username}`);
      setSearchResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, friendStatus: 'NONE' } : u))
      );
      await loadFriends();
    } finally {
      setBusyUser(null);
    }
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
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Search box */}
      <View
        style={[
          styles.searchBox,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.label, { color: palette.textPrimary }]}>
          🔍 Find Friends (Instant Search)
        </Text>
        <View
          style={[
            styles.inputWrap,
            { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
          ]}
        >
          <TextInput
            style={[styles.input, { color: palette.textPrimary }]}
            placeholder="Type any part of a name or @username..."
            placeholderTextColor={palette.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
          />
          {searching ? (
            <ActivityIndicator size="small" color={palette.blue} />
          ) : searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} style={styles.clearBtn}>
              <Text style={[styles.clearText, { color: palette.textSecondary }]}>✕</Text>
            </Pressable>
          ) : null}
        </View>

        {searchQuery.trim().length > 0 ? (
          <View style={styles.resultsWrap}>
            {!searching && searchResults.length === 0 ? (
              <Text style={[styles.noMatch, { color: palette.textSecondary }]}>
                No learners matched "{searchQuery.trim()}".
              </Text>
            ) : (
              searchResults.map((u) => {
                const rank = u.shinobiRank || computeShinobiRank(u.xp);
                const st = u.friendStatus || 'NONE';
                return (
                  <View
                    key={u.username}
                    style={[
                      styles.resultRow,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                    ]}
                  >
                    <AvatarView
                      avatarKey={u.avatarKey}
                      avatarUrl={u.avatarUrl}
                      size={42}
                      borderColor={rank.colorHex}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.friendName, { color: palette.textPrimary }]} numberOfLines={1}>
                        {u.displayName}
                      </Text>
                      <Text style={[styles.friendMeta, { color: palette.textSecondary }]} numberOfLines={1}>
                        @{u.username}
                        {u.nativeLanguage ? ` • 🗣️ ${u.nativeLanguage}` : ''}
                      </Text>
                      <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                        {rank.badge} {rank.name} • ⚡ {u.xp} XP
                      </Text>
                    </View>

                    {st === 'ACCEPTED' ? (
                      <Pressable
                        style={[
                          styles.followingPill,
                          { backgroundColor: palette.successBg, borderColor: palette.primary },
                        ]}
                        onPress={() =>
                          navigation.navigate('Chat', {
                            username: u.username,
                            displayName: u.displayName,
                          })
                        }
                      >
                        <Text style={[styles.followingPillText, { color: palette.primary }]}>
                          💬 Chat
                        </Text>
                      </Pressable>
                    ) : st === 'PENDING_SENT' ? (
                      <Pressable
                        style={[
                          styles.pendingPill,
                          { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                        ]}
                        disabled={busyUser === u.username}
                        onPress={() => handleRemoveOrCancel(u.username)}
                      >
                        <Text style={[styles.pendingPillText, { color: palette.textSecondary }]}>
                          Requested ✕
                        </Text>
                      </Pressable>
                    ) : st === 'PENDING_RECEIVED' ? (
                      <Pressable
                        style={[styles.followBtn, { backgroundColor: palette.primary }]}
                        disabled={busyUser === u.username}
                        onPress={() => handleAcceptRequest(u.username)}
                      >
                        <Text style={styles.followBtnText}>
                          {busyUser === u.username ? '...' : '✓ Accept'}
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        style={[styles.followBtn, { backgroundColor: palette.blue }]}
                        disabled={busyUser === u.username}
                        onPress={() => handleSendRequest(u.username)}
                      >
                        <Text style={styles.followBtnText}>
                          {busyUser === u.username ? '...' : '+ Add Friend'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : null}
      </View>

      {/* Facebook-style Incoming Friend Requests */}
      {incomingRequests.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text style={[styles.section, { color: palette.blue }]}>
            👋 Friend Requests ({incomingRequests.length})
          </Text>
          {incomingRequests.map((reqUser) => {
            const rank = reqUser.shinobiRank || computeShinobiRank(reqUser.xp);
            return (
              <View
                key={reqUser.username}
                style={[
                  styles.requestCard,
                  { backgroundColor: palette.infoBg, borderColor: palette.blue },
                ]}
              >
                <AvatarView
                  avatarKey={reqUser.avatarKey}
                  avatarUrl={reqUser.avatarUrl}
                  size={48}
                  borderColor={rank.colorHex}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.friendName, { color: palette.textPrimary }]}>
                    {reqUser.displayName}
                  </Text>
                  <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                    @{reqUser.username}
                    {reqUser.nativeLanguage ? ` • 🗣️ ${reqUser.nativeLanguage}` : ''}
                  </Text>
                  <View style={styles.reqBtnsRow}>
                    <Pressable
                      style={[styles.acceptBtn, { backgroundColor: palette.primary }]}
                      disabled={busyUser === reqUser.username}
                      onPress={() => handleAcceptRequest(reqUser.username)}
                    >
                      <Text style={styles.followBtnText}>
                        {busyUser === reqUser.username ? '...' : '✓ Accept'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.declineBtn,
                        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                      ]}
                      disabled={busyUser === reqUser.username}
                      onPress={() => handleDeclineRequest(reqUser.username)}
                    >
                      <Text style={[styles.declineBtnText, { color: palette.textSecondary }]}>
                        Decline
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Pending Sent Requests */}
      {sentRequests.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={[styles.subSection, { color: palette.textSecondary }]}>
            ⏳ Sent Requests ({sentRequests.length})
          </Text>
          {sentRequests.map((u) => (
            <View
              key={u.username}
              style={[
                styles.sentRow,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.friendName, { color: palette.textPrimary, flex: 1 }]}>
                {u.displayName}{' '}
                <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                  @{u.username}
                </Text>
              </Text>
              <Pressable
                onPress={() => handleRemoveOrCancel(u.username)}
                disabled={busyUser === u.username}
              >
                <Text style={[styles.unfollow, { color: palette.danger }]}>Cancel</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={[styles.section, { color: palette.textPrimary }]}>
        🤝 Friends ({friends.length})
      </Text>

      {friends.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            Search above to send friend requests. Once accepted, you unlock 30-min encrypted chat, private voice calls, and Friends Ranks!
          </Text>
        </View>
      ) : (
        friends.map((f) => {
          const rank = f.shinobiRank || computeShinobiRank(f.xp);
          return (
            <View
              key={f.username}
              style={[
                styles.friendCard,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <AvatarView
                avatarKey={f.avatarKey}
                avatarUrl={f.avatarUrl}
                size={48}
                borderColor={rank.colorHex}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.friendName, { color: palette.textPrimary }]}>
                  {f.displayName}
                </Text>
                <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                  @{f.username}
                  {f.nativeLanguage ? ` • 🗣️ Native: ${f.nativeLanguage}` : ''}
                </Text>
                <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                  {rank.badge} {rank.name} • 🔥 {f.currentStreak} • ⚡ {f.xp} XP
                </Text>
                {f.favoriteSongTitle ? (
                  <Text style={[styles.friendSong, { color: palette.accent }]} numberOfLines={1}>
                    🎵 {f.favoriteSongTitle}
                    {f.favoriteSongArtist ? ` — ${f.favoriteSongArtist}` : ''}
                  </Text>
                ) : null}
              </View>
              <View style={styles.friendActions}>
                <Pressable
                  style={[styles.chatBtn, { backgroundColor: palette.blue }]}
                  onPress={() =>
                    navigation.navigate('Chat', {
                      username: f.username,
                      displayName: f.displayName,
                    })
                  }
                >
                  <Text style={styles.chatBtnText}>💬 Chat</Text>
                </Pressable>
                <Pressable onPress={() => handleRemoveOrCancel(f.username)}>
                  <Text style={[styles.unfollow, { color: palette.danger }]}>Unfriend</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      <Text style={[styles.section, { color: palette.textPrimary }]}>Friend Activity Feed</Text>
      {feed.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            Recent lessons completed by your accepted friends will appear here.
          </Text>
        </View>
      ) : (
        feed.map((item) => (
          <View
            key={item.id}
            style={[
              styles.feedRow,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.feedTitle, { color: palette.textPrimary }]}>
              🎉 {item.displayName}{' '}
              <Text style={[styles.friendMeta, { color: palette.textSecondary }]}>
                @{item.username}
              </Text>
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
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  searchBox: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.5,
    gap: 10,
  },
  label: { fontSize: 14, fontWeight: '800' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  input: { flex: 1, paddingVertical: 11, fontSize: 14 },
  clearBtn: { padding: 4 },
  clearText: { fontSize: 15, fontWeight: '900' },
  resultsWrap: { gap: 8, marginTop: 4 },
  noMatch: { fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  followBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  followBtnText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  followingPill: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, borderWidth: 1.5 },
  followingPillText: { fontWeight: '900', fontSize: 12 },
  pendingPill: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  pendingPillText: { fontWeight: '800', fontSize: 11 },
  requestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
  },
  reqBtnsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  acceptBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  declineBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  declineBtnText: { fontWeight: '800', fontSize: 12 },
  sentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  section: { fontSize: 17, fontWeight: '900', marginTop: 4 },
  subSection: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  emptyCard: { borderRadius: 16, padding: 16, borderWidth: 1.5 },
  emptyText: { fontSize: 13, lineHeight: 19 },
  friendCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
  },
  friendName: { fontSize: 15, fontWeight: '800' },
  friendMeta: { fontSize: 12, marginTop: 1 },
  friendSong: { fontSize: 11, marginTop: 3, fontWeight: '700' },
  friendActions: { alignItems: 'flex-end', gap: 8 },
  chatBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  chatBtnText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  unfollow: { fontWeight: '800', fontSize: 11 },
  feedRow: { borderRadius: 14, padding: 14, borderWidth: 1, gap: 4 },
  feedTitle: { fontSize: 14, fontWeight: '800' },
  feedMsg: { fontSize: 13 },
});
