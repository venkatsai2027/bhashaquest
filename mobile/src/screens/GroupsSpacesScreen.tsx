import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import { AvatarView } from '../components/AvatarView';

const LANG_CHIPS = [
  { code: 'all', label: 'All' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ml', label: 'മലയാളം' },
  { code: 'mr', label: 'मराठी' },
];

interface LiveSpaceCard {
  id: string;
  title: string;
  languageCode: string;
  languageLabel: string;
  groupId: string;
  groupName: string;
  host: {
    username: string;
    displayName: string;
    avatarKey?: string;
    avatarUrl?: string | null;
    rankColor?: string;
  };
  participantCount: number;
  speakerCount: number;
}

interface GroupSummary {
  id: string;
  name: string;
  description: string;
  languageCode: string;
  languageLabel: string;
  isPublic: boolean;
  inviteCode?: string;
  memberCount: number;
  liveSpace: { id: string; title: string; participantCount: number } | null;
}

export const GroupsSpacesScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const [selectedLang, setSelectedLang] = useState('all');
  const [liveSpaces, setLiveSpaces] = useState<LiveSpaceCard[]>([]);
  const [myGroups, setMyGroups] = useState<GroupSummary[]>([]);
  const [discoverGroups, setDiscoverGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Create Group Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLang, setNewLang] = useState('kn');
  const [newPublic, setNewPublic] = useState(true);
  const [creating, setCreating] = useState(false);

  // Join by Invite Code Modal
  const [codeOpen, setCodeOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const q = selectedLang !== 'all' ? `?lang=${selectedLang}` : '';
      const { data } = await apiClient.get(`/groups${q}`);
      setLiveSpaces(data.liveSpaces || []);
      setMyGroups(data.myGroups || []);
      setDiscoverGroups(data.discoverGroups || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedLang]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleCreateGroup = async () => {
    if (newName.trim().length < 2) {
      Alert.alert('Name required', 'Enter a group name (at least 2 characters).');
      return;
    }
    setCreating(true);
    try {
      const { data } = await apiClient.post('/groups', {
        name: newName.trim(),
        description: newDesc.trim(),
        languageCode: newLang,
        isPublic: newPublic,
      });
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      await loadData();
      navigation.navigate('GroupChat', { groupId: data.id, name: data.name });
    } catch (err: any) {
      Alert.alert('Could not create', err?.response?.data?.error || 'Try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinPublic = async (g: GroupSummary) => {
    try {
      await apiClient.post(`/groups/${g.id}/join`);
      await loadData();
      navigation.navigate('GroupChat', { groupId: g.id, name: g.name });
    } catch (err: any) {
      Alert.alert('Could not join', err?.response?.data?.error || 'Try again.');
    }
  };

  const handleJoinCode = async () => {
    if (!inviteCode.trim()) return;
    setJoiningCode(true);
    try {
      const { data } = await apiClient.post('/groups/join-code', {
        inviteCode: inviteCode.trim().toUpperCase(),
      });
      setCodeOpen(false);
      setInviteCode('');
      await loadData();
      navigation.navigate('GroupChat', { groupId: data.id, name: data.name });
    } catch (err: any) {
      Alert.alert('Invalid code', err?.response?.data?.error || 'Check the invite code.');
    } finally {
      setJoiningCode(false);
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
            void loadData();
          }}
        />
      }
    >
      {/* 1-Tap Speaking Partner Match Hero */}
      <Pressable
        style={[
          styles.matchBanner,
          { backgroundColor: '#1E1B4B', borderColor: '#6366F1' },
        ]}
        onPress={() => navigation.navigate('SpeakingMatch')}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.matchBannerPill}>⚡ 1-TAP SPEAKING PARTNER</Text>
          <Text style={styles.matchBannerTitle}>Match for a Live Voice Practice Call</Text>
          <Text style={styles.matchBannerSub}>
            2 free 5-min matches/day • Top up ₹15 (+5m) or watch an ad anytime
          </Text>
        </View>
        <Text style={{ fontSize: 28 }}>🤝</Text>
      </Pressable>

      {/* Top Action Buttons */}
      <View style={styles.actionsRow}>
        <Pressable
          style={[styles.primaryAction, { backgroundColor: palette.primary }]}
          onPress={() => setCreateOpen(true)}
        >
          <Text style={styles.primaryActionText}>+ Create Language Group</Text>
        </Pressable>
        <Pressable
          style={[
            styles.secondaryAction,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
          onPress={() => setCodeOpen(true)}
        >
          <Text style={[styles.secondaryActionText, { color: palette.blue }]}>🔑 Invite Code</Text>
        </Pressable>
      </View>

      {/* Language Filter Chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {LANG_CHIPS.map((c) => {
          const active = selectedLang === c.code;
          return (
            <Pressable
              key={c.code}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.blue : palette.surfaceElevated,
                  borderColor: active ? palette.blue : palette.border,
                },
              ]}
              onPress={() => setSelectedLang(c.code)}
            >
              <Text style={[styles.chipText, { color: active ? '#FFF' : palette.textPrimary }]}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Twitter/X Spaces-Style LIVE Audio Spaces */}
      <Text style={[styles.section, { color: palette.textPrimary }]}>
        🔴 Live Voice Spaces ({liveSpaces.length})
      </Text>
      {liveSpaces.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            No live Spaces right now. Open any of your groups below and tap "🎙️ Go Live" to host a speaking room where others can listen and raise their hand to talk!
          </Text>
        </View>
      ) : (
        liveSpaces.map((s) => (
          <Pressable
            key={s.id}
            style={[styles.spaceCard, { backgroundColor: '#1E1B4B', borderColor: '#818CF8' }]}
            onPress={() => navigation.navigate('AudioSpace', { spaceId: s.id, title: s.title })}
          >
            <View style={styles.spaceTopRow}>
              <Text style={styles.liveBadge}>🔴 LIVE • {s.participantCount} listening</Text>
              <Text style={styles.spaceLang}>{s.languageLabel}</Text>
            </View>
            <Text style={styles.spaceTitle}>{s.title}</Text>
            <Text style={styles.spaceGroup}>in {s.groupName}</Text>
            <View style={styles.spaceHostRow}>
              <AvatarView
                avatarKey={s.host.avatarKey}
                avatarUrl={s.host.avatarUrl}
                size={30}
                borderColor={s.host.rankColor || '#22C55E'}
              />
              <Text style={styles.spaceHostText}>
                Hosted by {s.host.displayName} • Tap to Listen 🎧
              </Text>
            </View>
          </Pressable>
        ))
      )}

      {/* My Groups */}
      <Text style={[styles.section, { color: palette.textPrimary }]}>
        👥 My Language Groups ({myGroups.length})
      </Text>
      {myGroups.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            You haven't joined any groups yet. Create your own or join a public language group below!
          </Text>
        </View>
      ) : (
        myGroups.map((g) => (
          <Pressable
            key={g.id}
            style={[
              styles.groupCard,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: g.liveSpace ? palette.primary : palette.border,
              },
            ]}
            onPress={() => navigation.navigate('GroupChat', { groupId: g.id, name: g.name })}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.groupHeaderRow}>
                <Text style={[styles.groupName, { color: palette.textPrimary }]} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={[styles.langTag, { color: palette.accent }]}>{g.languageLabel}</Text>
              </View>
              {g.description ? (
                <Text style={[styles.groupDesc, { color: palette.textSecondary }]} numberOfLines={1}>
                  {g.description}
                </Text>
              ) : null}
              <Text style={[styles.groupMeta, { color: palette.textSecondary }]}>
                {g.isPublic ? '🌐 Public' : '🔒 Private'} • {g.memberCount} member{g.memberCount === 1 ? '' : 's'}
                {g.liveSpace ? ` • 🔴 Live Space (${g.liveSpace.participantCount})` : ''}
              </Text>
            </View>
            <Text style={[styles.openArrow, { color: palette.blue }]}>Open ›</Text>
          </Pressable>
        ))
      )}

      {/* Discover Public Groups */}
      <Text style={[styles.section, { color: palette.textPrimary }]}>
        🌐 Discover Public Groups ({discoverGroups.length})
      </Text>
      {discoverGroups.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            No other public groups in this language yet — be the first to create one!
          </Text>
        </View>
      ) : (
        discoverGroups.map((g) => (
          <View
            key={g.id}
            style={[
              styles.groupCard,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.groupName, { color: palette.textPrimary }]}>{g.name}</Text>
              <Text style={[styles.langTag, { color: palette.accent }]}>{g.languageLabel}</Text>
              {g.description ? (
                <Text style={[styles.groupDesc, { color: palette.textSecondary }]} numberOfLines={2}>
                  {g.description}
                </Text>
              ) : null}
              <Text style={[styles.groupMeta, { color: palette.textSecondary }]}>
                {g.memberCount} member{g.memberCount === 1 ? '' : 's'}
                {g.liveSpace ? ` • 🔴 Live Space` : ''}
              </Text>
            </View>
            <Pressable
              style={[styles.joinBtn, { backgroundColor: palette.blue }]}
              onPress={() => handleJoinPublic(g)}
            >
              <Text style={styles.joinBtnText}>+ Join</Text>
            </Pressable>
          </View>
        ))
      )}

      {/* Create Group Modal */}
      <Modal visible={createOpen} transparent animationType="slide">
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Language Group</Text>

            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Group Name</Text>
            <TextInput
              style={[styles.input, { backgroundColor: palette.surfaceMuted, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder="e.g. Bengaluru Kannada Speakers"
              placeholderTextColor={palette.textSecondary}
              value={newName}
              onChangeText={setNewName}
              maxLength={50}
            />

            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Description (optional)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: palette.surfaceMuted, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder="Daily voice practice & friendly chat"
              placeholderTextColor={palette.textSecondary}
              value={newDesc}
              onChangeText={setNewDesc}
              maxLength={200}
            />

            <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>Language</Text>
            <View style={styles.langPickWrap}>
              {LANG_CHIPS.map((c) => (
                <Pressable
                  key={c.code}
                  style={[
                    styles.pickChip,
                    {
                      backgroundColor: newLang === c.code ? palette.primary : palette.surfaceMuted,
                      borderColor: newLang === c.code ? palette.primary : palette.border,
                    },
                  ]}
                  onPress={() => setNewLang(c.code)}
                >
                  <Text style={{ color: newLang === c.code ? '#FFF' : palette.textPrimary, fontSize: 12, fontWeight: '800' }}>
                    {c.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.visRow}>
              <Pressable
                style={[
                  styles.visBtn,
                  {
                    backgroundColor: newPublic ? palette.successBg : palette.surfaceMuted,
                    borderColor: newPublic ? palette.primary : palette.border,
                  },
                ]}
                onPress={() => setNewPublic(true)}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '800', fontSize: 12 }}>🌐 Public</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.visBtn,
                  {
                    backgroundColor: !newPublic ? palette.warningBg : palette.surfaceMuted,
                    borderColor: !newPublic ? palette.gold : palette.border,
                  },
                ]}
                onPress={() => setNewPublic(false)}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '800', fontSize: 12 }}>🔒 Invite Only</Text>
              </Pressable>
            </View>

            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setCreateOpen(false)}>
                <Text style={{ color: palette.textSecondary, fontWeight: '800' }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.saveBtn, { backgroundColor: palette.primary }]}
                disabled={creating}
                onPress={handleCreateGroup}
              >
                <Text style={{ color: '#FFF', fontWeight: '900' }}>{creating ? 'Creating...' : 'Create'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Join by Invite Code Modal */}
      <Modal visible={codeOpen} transparent animationType="fade">
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Join Group by Code</Text>
            <TextInput
              style={[styles.input, { backgroundColor: palette.surfaceMuted, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder="e.g. KN48A2B1"
              placeholderTextColor={palette.textSecondary}
              value={inviteCode}
              onChangeText={setInviteCode}
              autoCapitalize="characters"
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setCodeOpen(false)}>
                <Text style={{ color: palette.textSecondary, fontWeight: '800' }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.saveBtn, { backgroundColor: palette.blue }]}
                disabled={joiningCode}
                onPress={handleJoinCode}
              >
                <Text style={{ color: '#FFF', fontWeight: '900' }}>{joiningCode ? 'Joining...' : 'Join'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  matchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 10,
    marginBottom: 4,
  },
  matchBannerPill: { color: '#A5B4FC', fontSize: 11, fontWeight: '900' },
  matchBannerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  matchBannerSub: { color: '#CBD5E1', fontSize: 12 },
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  actionsRow: { flexDirection: 'row', gap: 10 },
  primaryAction: { flex: 1, paddingVertical: 12, borderRadius: 14, alignItems: 'center' },
  primaryActionText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  secondaryAction: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1.5, alignItems: 'center' },
  secondaryActionText: { fontWeight: '900', fontSize: 13 },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '800' },
  section: { fontSize: 16, fontWeight: '900', marginTop: 4 },
  emptyCard: { borderRadius: 16, padding: 16, borderWidth: 1.5 },
  emptyText: { fontSize: 13, lineHeight: 19 },
  spaceCard: { borderRadius: 18, padding: 15, borderWidth: 1.5, gap: 6 },
  spaceTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  liveBadge: { color: '#4ADE80', fontSize: 11, fontWeight: '900' },
  spaceLang: { color: '#C7D2FE', fontSize: 11, fontWeight: '800' },
  spaceTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  spaceGroup: { color: '#A5B4FC', fontSize: 12, fontWeight: '700' },
  spaceHostRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  spaceHostText: { color: '#E0E7FF', fontSize: 12, fontWeight: '700' },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  groupHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  groupName: { fontSize: 15, fontWeight: '900', flex: 1 },
  langTag: { fontSize: 11, fontWeight: '800' },
  groupDesc: { fontSize: 12 },
  groupMeta: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  openArrow: { fontSize: 13, fontWeight: '900' },
  joinBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  joinBtnText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '900', marginBottom: 4 },
  inputLabel: { fontSize: 12, fontWeight: '800' },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  langPickWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pickChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  visRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  visBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 8 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  saveBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12 },
});
