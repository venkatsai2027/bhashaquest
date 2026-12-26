import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { AvatarView } from '../components/AvatarView';

interface GroupMsg {
  id: string;
  fromMe: boolean;
  sender: {
    id: string;
    username: string;
    displayName: string;
    avatarKey?: string;
    avatarUrl?: string | null;
  };
  text: string;
  createdAt: string;
}

export const GroupChatScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupId: string = route.params?.groupId;
  const scrollRef = useRef<ScrollView>(null);

  const [group, setGroup] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [liveSpace, setLiveSpace] = useState<any>(null);
  const [messages, setMessages] = useState<GroupMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  // Start Space Modal
  const [spaceModal, setSpaceModal] = useState(false);
  const [spaceTitle, setSpaceTitle] = useState('');
  const [startingSpace, setStartingSpace] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  const loadGroup = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/groups/${groupId}`);
      setGroup(data.group);
      setMembers(data.members || []);
      setLiveSpace(data.liveSpace || null);
      setMessages(data.messages || []);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void loadGroup();
    const timer = setInterval(() => void loadGroup(), 4500);
    return () => clearInterval(timer);
  }, [loadGroup]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const { data } = await apiClient.post(`/groups/${groupId}/messages`, { text });
      setMessages((prev) => [...prev, data]);
      setInput('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err: any) {
      Alert.alert('Cannot send', err?.response?.data?.error || 'Try again.');
    } finally {
      setSending(false);
    }
  };

  const handleStartSpace = async () => {
    setStartingSpace(true);
    try {
      const { data } = await apiClient.post(`/groups/${groupId}/spaces/start`, {
        title: spaceTitle.trim() || undefined,
      });
      setSpaceModal(false);
      setSpaceTitle('');
      navigation.navigate('AudioSpace', {
        spaceId: data.space.id,
        title: data.space.title,
      });
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.error || 'Try again.';
      if (code === 'SPACE_HOST_LIMIT') {
        Alert.alert('👑 BhashaQuest Plus Perk', msg, [
          { text: 'Not Now', style: 'cancel' },
          { text: 'Upgrade to Plus', onPress: () => { setSpaceModal(false); navigation.navigate('PlusUpgrade'); } },
        ]);
      } else {
        Alert.alert('Cannot start Space', msg);
      }
    } finally {
      setStartingSpace(false);
    }
  };

  const handleShareInvite = async () => {
    if (!group?.inviteCode) return;
    await Share.share({
      message: `Join my ${group.languageLabel} group "${group.name}" on BhashaQuest! Use Invite Code: ${group.inviteCode}`,
    });
  };

  const handleLeaveGroup = () => {
    Alert.alert('Leave Group?', `Leave "${group?.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          await apiClient.post(`/groups/${groupId}/leave`);
          navigation.goBack();
        },
      },
    ]);
  };

  if (loading || !group) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      {/* Top Group Info Strip */}
      <View style={[styles.topStrip, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable style={{ flex: 1 }} onPress={() => setMembersOpen(true)}>
          <Text style={[styles.groupTitle, { color: palette.textPrimary }]} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={[styles.groupSub, { color: palette.textSecondary }]}>
            {group.languageLabel} • {group.memberCount} members • Tap for list
          </Text>
        </Pressable>

        <View style={styles.topBtns}>
          {group.inviteCode ? (
            <Pressable
              style={[styles.smallBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
              onPress={handleShareInvite}
            >
              <Text style={[styles.smallBtnText, { color: palette.blue }]}>🔗 Invite</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.liveBtn, { backgroundColor: liveSpace ? '#22C55E' : '#7C3AED' }]}
            onPress={() => {
              if (liveSpace) {
                navigation.navigate('AudioSpace', {
                  spaceId: liveSpace.id,
                  title: liveSpace.title,
                });
              } else {
                setSpaceModal(true);
              }
            }}
          >
            <Text style={styles.liveBtnText}>
              {liveSpace ? `🔴 Join (${liveSpace.participantCount})` : '🎙️ Go Live'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Live Space Banner */}
      {liveSpace ? (
        <Pressable
          style={styles.liveBanner}
          onPress={() =>
            navigation.navigate('AudioSpace', {
              spaceId: liveSpace.id,
              title: liveSpace.title,
            })
          }
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.liveBannerTitle}>🔴 LIVE SPACE: {liveSpace.title}</Text>
            <Text style={styles.liveBannerSub}>
              Hosted by {liveSpace.hostName} • {liveSpace.participantCount} listening
            </Text>
          </View>
          <View style={styles.listenPill}>
            <Text style={styles.listenPillText}>🎧 Listen</Text>
          </View>
        </Pressable>
      ) : null}

      {/* Messages */}
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={{ fontSize: 40 }}>💬</Text>
            <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
              Welcome to {group.name}!
            </Text>
            <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
              Send a message below or tap "🎙️ Go Live" to host a voice Space where group members can listen and speak together.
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
                  : [styles.bubbleThem, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }],
              ]}
            >
              {!m.fromMe ? (
                <Text style={[styles.senderName, { color: palette.accent }]}>
                  {m.sender.displayName} (@{m.sender.username})
                </Text>
              ) : null}
              <Text style={[styles.bubbleText, { color: m.fromMe ? '#FFF' : palette.textPrimary }]}>
                {m.text}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      {/* Composer */}
      <View style={[styles.composer, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: palette.surfaceMuted, borderColor: palette.border, color: palette.textPrimary },
          ]}
          placeholder="Message group..."
          placeholderTextColor={palette.textSecondary}
          value={input}
          onChangeText={setInput}
          maxLength={500}
          multiline
        />
        <Pressable
          style={[styles.sendBtn, { backgroundColor: !input.trim() || sending ? palette.locked : palette.primary }]}
          onPress={handleSend}
          disabled={!input.trim() || sending}
        >
          <Text style={styles.sendText}>{sending ? '...' : 'Send'}</Text>
        </Pressable>
      </View>

      {/* Start Live Space Modal */}
      <Modal visible={spaceModal} transparent animationType="fade">
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>🎙️ Start a Live Voice Space</Text>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              Group members will get a notification and can drop in to listen or raise their hand to speak on stage!
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: palette.surfaceMuted, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder={`e.g. ${group.name} Speaking Practice`}
              placeholderTextColor={palette.textSecondary}
              value={spaceTitle}
              onChangeText={setSpaceTitle}
              maxLength={80}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setSpaceModal(false)} style={{ padding: 10 }}>
                <Text style={{ color: palette.textSecondary, fontWeight: '800' }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.goLiveConfirm, { backgroundColor: '#7C3AED' }]}
                disabled={startingSpace}
                onPress={handleStartSpace}
              >
                <Text style={{ color: '#FFF', fontWeight: '900' }}>
                  {startingSpace ? 'Starting...' : '🔴 Start Space'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Members Modal */}
      <Modal visible={membersOpen} transparent animationType="slide">
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.border, maxHeight: '75%' }]}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
              Members ({members.length})
            </Text>
            {group.inviteCode ? (
              <Text style={{ color: palette.blue, fontWeight: '800', fontSize: 12 }}>
                Invite Code: {group.inviteCode}
              </Text>
            ) : null}
            <ScrollView style={{ marginVertical: 6 }}>
              {members.map((m) => (
                <View key={m.username} style={styles.memberRow}>
                  <AvatarView avatarKey={m.avatarKey} avatarUrl={m.avatarUrl} size={36} borderColor={m.shinobiRank?.colorHex} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.textPrimary, fontWeight: '800', fontSize: 14 }}>{m.displayName}</Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                      @{m.username}{m.nativeLanguage ? ` • 🗣️ ${m.nativeLanguage}` : ''}
                    </Text>
                  </View>
                  {m.role === 'ADMIN' ? (
                    <Text style={{ color: palette.gold, fontWeight: '900', fontSize: 11 }}>ADMIN</Text>
                  ) : null}
                </View>
              ))}
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable onPress={handleLeaveGroup} style={{ padding: 10 }}>
                <Text style={{ color: palette.danger, fontWeight: '800' }}>Leave Group</Text>
              </Pressable>
              <Pressable
                style={[styles.goLiveConfirm, { backgroundColor: palette.blue }]}
                onPress={() => setMembersOpen(false)}
              >
                <Text style={{ color: '#FFF', fontWeight: '900' }}>Close</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  groupTitle: { fontSize: 15, fontWeight: '900' },
  groupSub: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  topBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  smallBtnText: { fontSize: 11, fontWeight: '900' },
  liveBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10 },
  liveBtnText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
  liveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#312E81',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  liveBannerTitle: { color: '#FFF', fontSize: 13, fontWeight: '900' },
  liveBannerSub: { color: '#C7D2FE', fontSize: 11, fontWeight: '700' },
  listenPill: { backgroundColor: '#22C55E', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  listenPillText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  scroll: { flex: 1 },
  scrollContent: { padding: 14, gap: 10, flexGrow: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '900' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, gap: 3 },
  bubbleMe: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleThem: { alignSelf: 'flex-start', borderWidth: 1, borderBottomLeftRadius: 4 },
  senderName: { fontSize: 11, fontWeight: '900' },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1 },
  input: { flex: 1, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, maxHeight: 100 },
  sendBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 14 },
  sendText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '900' },
  modalInput: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 12 },
  goLiveConfirm: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
});
