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
import { useRoute } from '@react-navigation/native';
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
  avatarKey?: string;
  avatarUrl?: string | null;
  shinobiRank?: ShinobiRankInfo;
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
  const route = useRoute<any>();
  const username: string = route.params?.username;
  const scrollRef = useRef<ScrollView>(null);

  const [friend, setFriend] = useState<ChatFriend | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const loadMessages = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/chat/${username}`);
      setFriend(data.friend);
      setMessages(data.messages);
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
    const clean = input.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      const { data } = await apiClient.post(`/chat/${username}`, { text: clean });
      setMessages((prev) => [...prev, data.message]);
      setInput('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err: any) {
      Alert.alert('Could not send', err?.response?.data?.error || 'Try again.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const activeMessages = messages.filter(
    (m) => new Date(m.expiresAt).getTime() > nowMs
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.securityBanner}>
        <Text style={styles.securityText}>
          🔒 AES-256 Encrypted • Auto-disappears after 30 mins
        </Text>
      </View>

      {friend ? (
        <View
          style={[
            styles.friendBar,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <AvatarView
            avatarKey={friend.avatarKey}
            avatarUrl={friend.avatarUrl}
            size={42}
            borderColor={friend.shinobiRank?.colorHex || palette.accent}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.friendName, { color: palette.textPrimary }]}>
              {friend.displayName}
            </Text>
            <Text style={[styles.friendSub, { color: palette.textSecondary }]}>
              @{friend.username} • {friend.shinobiRank?.badge} {friend.shinobiRank?.name}
            </Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        {activeMessages.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyEmoji}>👻</Text>
            <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
              Disappearing Shinobi Chat
            </Text>
            <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
              Practice with @{username}! Every message is encrypted and auto-deleted 30 minutes after sending.
            </Text>
          </View>
        ) : (
          activeMessages.map((msg) => (
            <View
              key={msg.id}
              style={[
                styles.bubble,
                msg.fromMe
                  ? [styles.bubbleMe, { backgroundColor: palette.blue }]
                  : [
                      styles.bubbleThem,
                      { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                    ],
              ]}
            >
              <Text
                style={[
                  styles.msgText,
                  { color: msg.fromMe ? '#FFF' : palette.textPrimary },
                ]}
              >
                {msg.text}
              </Text>
              <Text
                style={[
                  styles.timer,
                  {
                    color: msg.fromMe ? 'rgba(255,255,255,0.85)' : palette.textSecondary,
                    textAlign: msg.fromMe ? 'right' : 'left',
                  },
                ]}
              >
                ⏳ {formatCountdown(msg.expiresAt, nowMs)}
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
              backgroundColor: palette.surfaceElevated,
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
            { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
            (!input.trim() || sending) && { opacity: 0.45 },
          ]}
          onPress={handleSend}
          disabled={!input.trim() || sending}
        >
          <Text style={styles.sendBtnText}>{sending ? '...' : 'SEND'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  securityBanner: {
    backgroundColor: '#1E293B',
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  securityText: { color: '#FDE68A', fontSize: 12, fontWeight: '800' },
  friendBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  friendName: { fontSize: 15, fontWeight: '900' },
  friendSub: { fontSize: 12 },
  list: { flex: 1 },
  listContent: { padding: 16, gap: 10, paddingBottom: 24 },
  emptyBox: { marginTop: 40, alignItems: 'center', paddingHorizontal: 24, gap: 8 },
  emptyEmoji: { fontSize: 44 },
  emptyTitle: { fontSize: 17, fontWeight: '900' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMe: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleThem: { alignSelf: 'flex-start', borderWidth: 1, borderBottomLeftRadius: 4 },
  msgText: { fontSize: 15, lineHeight: 20 },
  timer: { fontSize: 10, marginTop: 4, fontWeight: '700' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendBtn: { borderBottomWidth: 3, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12 },
  sendBtnText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
});
