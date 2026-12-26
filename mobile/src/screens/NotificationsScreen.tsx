import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationsContext';
import { AvatarView } from '../components/AvatarView';
import { ShinobiRankInfo } from '../types';

interface NotificationItem {
  id: string;
  type: 'FRIEND_REQUEST' | 'FRIEND_ACCEPTED' | 'MESSAGE' | 'CALL';
  title: string;
  body: string;
  data: Record<string, string>;
  isRead: boolean;
  createdAt: string;
  isPendingRequest: boolean;
  actor: {
    username: string;
    displayName: string;
    nativeLanguage?: string | null;
    avatarKey?: string;
    avatarUrl?: string | null;
    shinobiRank?: ShinobiRankInfo;
  } | null;
}

function timeAgo(iso: string): string {
  const sec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const NotificationsScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const { refreshSummary } = useNotifications();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{ notifications: NotificationItem[] }>('/notifications');
      setItems(data.notifications || []);
      await refreshSummary();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshSummary]);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
    }, [loadNotifications])
  );

  const handleMarkAllRead = async () => {
    try {
      await apiClient.post('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      await refreshSummary();
    } catch {
      // ignore
    }
  };

  const handleAcceptRequest = async (item: NotificationItem) => {
    if (!item.actor) return;
    setBusyId(item.id);
    try {
      await apiClient.post(`/social/requests/${item.actor.username}/accept`);
      await loadNotifications();
    } catch (err: any) {
      Alert.alert('Could not accept', err?.response?.data?.error || 'Try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineRequest = async (item: NotificationItem) => {
    if (!item.actor) return;
    setBusyId(item.id);
    try {
      await apiClient.post(`/social/requests/${item.actor.username}/decline`);
      await loadNotifications();
    } catch {
      // ignore
    } finally {
      setBusyId(null);
    }
  };

  const handleTapNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      apiClient.post(`/notifications/${item.id}/read`).catch(() => {});
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      void refreshSummary();
    }

    const username = item.actor?.username || item.data?.username;
    const displayName = item.actor?.displayName || item.data?.displayName || username;

    if (item.type === 'CALL' && username) {
      try {
        const { data } = await apiClient.post(`/chat/${username}/call/start`);
        navigation.navigate('VoiceCall', {
          username,
          displayName: data.friend?.displayName || displayName,
          nativeLanguage: data.friend?.nativeLanguage,
          avatarKey: data.friend?.avatarKey,
          avatarUrl: data.friend?.avatarUrl,
          rankColor: data.friend?.rankColor,
          callId: data.call.id,
          isCaller: data.call.startedByMe,
          expiresAt: data.call.expiresAt,
          iceServers: data.call.iceServers,
        });
      } catch {
        navigation.navigate('Chat', { username, displayName });
      }
    } else if ((item.type === 'MESSAGE' || item.type === 'FRIEND_ACCEPTED') && username) {
      navigation.navigate('Chat', { username, displayName });
    } else if (item.type === 'FRIEND_REQUEST') {
      navigation.navigate('Friends');
    }
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const hasUnread = items.some((n) => !n.isRead);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadNotifications();
          }}
        />
      }
    >
      {hasUnread ? (
        <Pressable
          style={[styles.markAllBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
          onPress={handleMarkAllRead}
        >
          <Text style={[styles.markAllText, { color: palette.blue }]}>✓ Mark all as read</Text>
        </Pressable>
      ) : null}

      {items.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
          <Text style={styles.emptyEmoji}>🔔</Text>
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>No notifications yet</Text>
          <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
            Friend requests, encrypted messages, and incoming voice calls will appear here.
          </Text>
        </View>
      ) : (
        items.map((item) => (
          <Pressable
            key={item.id}
            style={[
              styles.card,
              {
                backgroundColor: item.isRead ? palette.surfaceElevated : palette.infoBg,
                borderColor: item.isRead ? palette.border : palette.blue,
              },
            ]}
            onPress={() => handleTapNotification(item)}
          >
            {item.actor ? (
              <AvatarView
                avatarKey={item.actor.avatarKey}
                avatarUrl={item.actor.avatarUrl}
                size={44}
                borderColor={item.actor.shinobiRank?.colorHex}
              />
            ) : (
              <View style={[styles.fallbackIcon, { backgroundColor: palette.surfaceMuted }]}>
                <Text style={{ fontSize: 20 }}>🔔</Text>
              </View>
            )}

            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.time, { color: palette.textSecondary }]}>
                  {timeAgo(item.createdAt)}
                </Text>
              </View>
              <Text style={[styles.body, { color: palette.textSecondary }]}>{item.body}</Text>

              {item.isPendingRequest && item.actor ? (
                <View style={styles.reqActions}>
                  <Pressable
                    style={[styles.acceptBtn, { backgroundColor: palette.primary }]}
                    disabled={busyId === item.id}
                    onPress={() => handleAcceptRequest(item)}
                  >
                    <Text style={styles.acceptText}>
                      {busyId === item.id ? '...' : '✓ Accept'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.declineBtn, { backgroundColor: palette.surfaceMuted, borderColor: palette.border }]}
                    disabled={busyId === item.id}
                    onPress={() => handleDeclineRequest(item)}
                  >
                    <Text style={[styles.declineText, { color: palette.textSecondary }]}>Decline</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 10, paddingBottom: 30 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  markAllBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  markAllText: { fontSize: 12, fontWeight: '800' },
  emptyCard: {
    borderRadius: 18,
    padding: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 6,
    marginTop: 20,
  },
  emptyEmoji: { fontSize: 38 },
  emptyTitle: { fontSize: 16, fontWeight: '900' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  fallbackIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  title: { fontSize: 14, fontWeight: '900', flex: 1 },
  time: { fontSize: 11, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 18 },
  reqActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  acceptBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
  acceptText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  declineBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  declineText: { fontSize: 12, fontWeight: '800' },
});
