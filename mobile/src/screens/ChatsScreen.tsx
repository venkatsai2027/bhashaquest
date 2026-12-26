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

interface ConversationItem {
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  shinobiRank?: ShinobiRankInfo;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  activeCall: {
    id: string;
    startedByMe: boolean;
    expiresAt: string;
    iceServers: Array<Record<string, unknown>>;
  } | null;
}

export const ChatsScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const { refreshSummary } = useNotifications();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [callingUser, setCallingUser] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{ conversations: ConversationItem[] }>(
        '/chat/conversations/list'
      );
      setConversations(data.conversations || []);
      await refreshSummary();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshSummary]);

  useFocusEffect(
    useCallback(() => {
      void loadConversations();
    }, [loadConversations])
  );

  const handleQuickCall = async (c: ConversationItem) => {
    if (callingUser) return;
    setCallingUser(c.username);
    try {
      const { data } = await apiClient.post(`/chat/${c.username}/call/start`);
      navigation.navigate('VoiceCall', {
        username: c.username,
        displayName: c.displayName,
        nativeLanguage: c.nativeLanguage,
        avatarKey: c.avatarKey,
        avatarUrl: c.avatarUrl,
        rankColor: c.shinobiRank?.colorHex,
        callId: data.call.id,
        isCaller: data.call.startedByMe,
        expiresAt: data.call.expiresAt,
        iceServers: data.call.iceServers,
      });
    } catch (err: any) {
      Alert.alert('Cannot start call', err?.response?.data?.error || 'Try again.');
    } finally {
      setCallingUser(null);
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
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadConversations();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          🔒 30-min encrypted messages • Private in-app voice calls
        </Text>
        <Pressable
          style={[styles.addBtn, { backgroundColor: palette.blue }]}
          onPress={() => navigation.navigate('Friends')}
        >
          <Text style={styles.addBtnText}>+ Add Friends</Text>
        </Pressable>
      </View>

      {conversations.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
          <Text style={styles.emptyEmoji}>💬</Text>
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>No chats yet</Text>
          <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
            Send and accept friend requests in Friends to unlock private encrypted chats and voice practice calls!
          </Text>
        </View>
      ) : (
        conversations.map((c) => (
          <Pressable
            key={c.username}
            style={[
              styles.row,
              {
                backgroundColor: c.unreadCount > 0 ? palette.infoBg : palette.surfaceElevated,
                borderColor: c.activeCall ? palette.primary : c.unreadCount > 0 ? palette.blue : palette.border,
              },
            ]}
            onPress={() =>
              navigation.navigate('Chat', {
                username: c.username,
                displayName: c.displayName,
              })
            }
          >
            <AvatarView
              avatarKey={c.avatarKey}
              avatarUrl={c.avatarUrl}
              size={50}
              borderColor={c.shinobiRank?.colorHex}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: palette.textPrimary }]} numberOfLines={1}>
                  {c.displayName}
                </Text>
                {c.unreadCount > 0 ? (
                  <View style={[styles.unreadPill, { backgroundColor: palette.danger }]}>
                    <Text style={styles.unreadText}>{c.unreadCount}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.handle, { color: palette.textSecondary }]} numberOfLines={1}>
                @{c.username}
                {c.nativeLanguage ? ` • 🗣️ ${c.nativeLanguage}` : ''}
              </Text>
              <Text
                style={[
                  styles.preview,
                  { color: c.activeCall ? palette.primary : palette.textSecondary },
                ]}
                numberOfLines={1}
              >
                {c.activeCall ? '📞 Voice Call Live — Tap phone to join!' : c.lastMessagePreview}
              </Text>
            </View>

            <Pressable
              style={[
                styles.callCircle,
                { backgroundColor: c.activeCall ? palette.primary : palette.surfaceMuted, borderColor: palette.border },
              ]}
              disabled={callingUser === c.username}
              onPress={() => handleQuickCall(c)}
            >
              <Text style={styles.callEmoji}>{callingUser === c.username ? '⏳' : '📞'}</Text>
            </Pressable>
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  subtitle: { fontSize: 11, fontWeight: '700', flex: 1 },
  addBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10 },
  addBtnText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 15, fontWeight: '900', flexShrink: 1 },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unreadText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
  handle: { fontSize: 12, fontWeight: '600' },
  preview: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  callCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callEmoji: { fontSize: 18 },
});
