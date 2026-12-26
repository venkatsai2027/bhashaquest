import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { AvatarView } from '../components/AvatarView';
import { ShinobiRankInfo } from '../types';

interface ChatMsg {
  id: string;
  fromMe: boolean;
  text: string;
  createdAt: string;
  expiresAt: string;
  secondsRemaining: number;
}

interface ChatFriend {
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  shinobiRank?: ShinobiRankInfo;
}

interface VoiceQuota {
  dailyLimitMinutes: number;
  usedSecondsToday: number;
  remainingSecondsToday: number;
}

interface ActiveCallInfo {
  id: string;
  startedByMe: boolean;
  expiresAt: string;
  iceServers?: Array<Record<string, unknown>>;
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const sec = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000));
  if (sec <= 0) return 'Expired';
  const mins = Math.floor(sec / 60);
  if (mins >= 1) return `${mins}m left`;
  return `${sec}s left`;
}

export const ChatScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const username: string = route.params?.username;
  const scrollRef = useRef<ScrollView>(null);

  const [friend, setFriend] = useState<ChatFriend | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [voiceQuota, setVoiceQuota] = useState<VoiceQuota | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [calling, setCalling] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const loadMessages = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/chat/${username}`);
      setFriend(data.friend);
      setMessages(data.messages);
      if (data.voiceQuota) setVoiceQuota(data.voiceQuota);
      setActiveCall(data.activeCall || null);
    } catch (err: any) {
      if (loading) {
        Alert.alert('Chat unavailable', err?.response?.data?.error || 'Could not load chat.');
      }
    } finally {
      setLoading(false);
    }
  }, [username, loading]);

  useEffect(() => {
    loadMessages();
    const poll = setInterval(loadMessages, 4000);
    const tick = setInterval(() => setNowMs(Date.now()), 5000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [loadMessages]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const { data } = await apiClient.post<ChatMsg>(`/chat/${username}`, { text });
      setMessages((prev) => [...prev, data]);
      setInput('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err: any) {
      Alert.alert('Failed to send', err?.response?.data?.error || 'Try again.');
    } finally {
      setSending(false);
    }
  };

  const enterInAppCall = (call: ActiveCallInfo) => {
    navigation.navigate('VoiceCall', {
      username,
      displayName: friend?.displayName || username,
      nativeLanguage: friend?.nativeLanguage,
      avatarKey: friend?.avatarKey,
      avatarUrl: friend?.avatarUrl,
      rankColor: friend?.shinobiRank?.colorHex,
      callId: call.id,
      isCaller: call.startedByMe,
      expiresAt: call.expiresAt,
      iceServers: call.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }],
    });
  };

  const handleStartVoiceCall = async () => {
    if (calling) return;
    setCalling(true);
    try {
      const { data } = await apiClient.post(`/chat/${username}/call/start`);
      setActiveCall(data.call);
      if (data.voiceQuota) setVoiceQuota(data.voiceQuota);
      await loadMessages();
      enterInAppCall(data.call);
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.error || 'Could not start voice practice call.';
      if (code === 'CALL_LIMIT_REACHED') {
        Alert.alert('Daily Free Call Limit', msg, [
          { text: 'Not Now', style: 'cancel' },
          { text: 'Get +15m Ad / Plus 👑', onPress: () => navigation.navigate('PlusUpgrade') },
        ]);
      } else {
        Alert.alert('Voice Practice Limit', msg);
      }
    } finally {
      setCalling(false);
    }
  };

  const handleEndVoiceCall = async () => {
    try {
      const { data } = await apiClient.post(`/chat/${username}/call/end`);
      setActiveCall(null);
      if (data.voiceQuota) setVoiceQuota(data.voiceQuota);
    } catch {
      setActiveCall(null);
    }
  };

  const handleClearChat = () => {
    Alert.alert(
      'Clear disappearing chat?',
      'This deletes all active messages between you and this friend immediately.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Now',
          style: 'destructive',
          onPress: async () => {
            await apiClient.delete(`/chat/${username}`);
            setMessages([]);
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const remainingMins = voiceQuota
    ? Math.ceil(voiceQuota.remainingSecondsToday / 60)
    : 10;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View
        style={[
          styles.securityBanner,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}
      >
        <View style={styles.bannerTopRow}>
          {friend ? (
            <View style={styles.friendHeader}>
              <AvatarView
                avatarKey={friend.avatarKey}
                avatarUrl={friend.avatarUrl}
                size={38}
                borderColor={friend.shinobiRank?.colorHex}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.friendTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                  {friend.displayName}
                </Text>
                <Text style={[styles.friendSub, { color: palette.textSecondary }]} numberOfLines={1}>
                  @{friend.username}
                  {friend.nativeLanguage ? ` • 🗣️ ${friend.nativeLanguage}` : ''}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.headerActions}>
            <Pressable
              style={[styles.callBtn, { backgroundColor: palette.primary }]}
              onPress={handleStartVoiceCall}
              disabled={calling}
            >
              <Text style={styles.callBtnText}>
                {calling ? '...' : `📞 Call (${remainingMins}m)`}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.clearBtn, { backgroundColor: palette.dangerBg }]}
              onPress={handleClearChat}
            >
              <Text style={[styles.clearText, { color: palette.danger }]}>Clear</Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.bannerNote, { color: palette.primary }]}>
          🔒 AES-256 encrypted • 30-min messages • Private Voice Call (no phone # shared)
        </Text>
      </View>

      {activeCall ? (
        <View
          style={[
            styles.activeCallBanner,
            { backgroundColor: palette.successBg, borderColor: palette.primary },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.activeCallTitle, { color: palette.textPrimary }]}>
              🎙️ Voice Practice Call Live
            </Text>
            <Text style={[styles.activeCallSub, { color: palette.textSecondary }]}>
              Private audio room • {formatCountdown(activeCall.expiresAt, nowMs)}
            </Text>
          </View>
          <Pressable
            style={[styles.joinCallBtn, { backgroundColor: palette.primary }]}
            onPress={() => enterInAppCall(activeCall)}
          >
            <Text style={styles.joinCallText}>Join Call</Text>
          </Pressable>
          <Pressable
            style={[styles.endCallBtn, { backgroundColor: palette.danger }]}
            onPress={handleEndVoiceCall}
          >
            <Text style={styles.joinCallText}>End</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.messagesScroll}
        contentContainerStyle={styles.messagesContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyEmoji}>👻</Text>
            <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
              No active messages
            </Text>
            <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
              Practice with @{username}! Messages auto-delete after 30 minutes, or tap 📞 Call above for a private voice practice session (no phone numbers shared).
            </Text>
          </View>
        ) : (
          messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.bubble,
                m.fromMe
                  ? [styles.bubbleMe, { backgroundColor: palette.blue }]
                  : [
                      styles.bubbleThem,
                      { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                    ],
              ]}
            >
              <Text
                style={[
                  styles.bubbleText,
                  { color: m.fromMe ? '#FFFFFF' : palette.textPrimary },
                ]}
              >
                {m.text}
              </Text>
              <Text
                style={[
                  styles.timerText,
                  { color: m.fromMe ? 'rgba(255,255,255,0.82)' : palette.textSecondary },
                ]}
              >
                ⏳ {formatCountdown(m.expiresAt, nowMs)}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <View
        style={[
          styles.composer,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: palette.surfaceMuted,
              borderColor: palette.border,
              color: palette.textPrimary,
            },
          ]}
          placeholder="Write an encrypted message..."
          placeholderTextColor={palette.textSecondary}
          value={input}
          onChangeText={setInput}
          maxLength={500}
          multiline
        />
        <Pressable
          style={[
            styles.sendBtn,
            { backgroundColor: !input.trim() || sending ? palette.locked : palette.primary },
          ]}
          onPress={handleSend}
          disabled={!input.trim() || sending}
        >
          <Text style={styles.sendText}>{sending ? '...' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  securityBanner: {
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  bannerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  friendHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  friendTitle: { fontWeight: '900', fontSize: 14 },
  friendSub: { fontSize: 11, fontWeight: '600' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  callBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  callBtnText: { color: '#FFF', fontWeight: '900', fontSize: 11 },
  clearBtn: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
  },
  clearText: { fontWeight: '800', fontSize: 11 },
  bannerNote: { fontSize: 11, fontWeight: '700' },
  activeCallBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  activeCallTitle: { fontSize: 13, fontWeight: '900' },
  activeCallSub: { fontSize: 11, marginTop: 1 },
  joinCallBtn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  endCallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  joinCallText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  messagesScroll: { flex: 1 },
  messagesContent: { padding: 14, gap: 10, flexGrow: 1 },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingTop: 56,
  },
  emptyEmoji: { fontSize: 44 },
  emptyTitle: { fontSize: 17, fontWeight: '900', marginTop: 8 },
  emptySub: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  bubble: {
    maxWidth: '82%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  bubbleMe: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  bubbleThem: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  timerText: { fontSize: 10, fontWeight: '700', alignSelf: 'flex-end' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
  },
  sendText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
});
