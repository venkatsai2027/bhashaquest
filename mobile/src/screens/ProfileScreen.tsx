import React, { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Speech from 'expo-speech';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AchievementItem } from '../types';
import { AvatarView } from '../components/AvatarView';
import {
  ANIME_AVATARS,
  buildPublicProfileUrl,
  computeShinobiRank,
} from '../utils/shinobiRank';

const LANGUAGE_VOICE_META: Record<string, { name: string; locale: string; sample: string }> = {
  kn: { name: 'Kannada', locale: 'kn-IN', sample: 'ನಮಸ್ಕಾರ, ನಾನು ಕನ್ನಡ ಕಲಿತಾ ಇದ್ದೀನಿ' },
  te: { name: 'Telugu', locale: 'te-IN', sample: 'నమస్కారం, నేను తెలుగు నేర్చుకుంటున్నాను' },
  ta: { name: 'Tamil', locale: 'ta-IN', sample: 'வணக்கம், நான் தமிழ் கற்றுக்கொள்கிறேன்' },
  hi: { name: 'Hindi', locale: 'hi-IN', sample: 'नमस्ते, मैं हिन्दी सीख रहा हूँ' },
  ml: { name: 'Malayalam', locale: 'ml-IN', sample: 'നമസ്കാരം, ഞാൻ മലയാളം പഠിക്കുകയാണ്' },
  mr: { name: 'Marathi', locale: 'mr-IN', sample: 'नमस्कार, मी मराठी शिकत आहे' },
};

const NATIVE_LANGUAGE_OPTIONS = [
  'Telugu',
  'Kannada',
  'Tamil',
  'Hindi',
  'Malayalam',
  'Marathi',
  'English',
  'Other',
];

export const ProfileScreen: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { palette, isDark, toggleTheme } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bioInput, setBioInput] = useState('');
  const [nativeLangInput, setNativeLangInput] = useState('');
  const [avatarKeyInput, setAvatarKeyInput] = useState('flame_shinobi');
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [songTitleInput, setSongTitleInput] = useState('');
  const [songArtistInput, setSongArtistInput] = useState('');
  const [songUrlInput, setSongUrlInput] = useState('');
  const activeLang = LANGUAGE_VOICE_META[user?.activeLanguageCode || 'kn'] || LANGUAGE_VOICE_META.kn;

  const load = useCallback(async () => {
    try {
      const [{ data }] = await Promise.all([
        apiClient.get<{ achievements: AchievementItem[] }>('/progress/achievements'),
        refreshProfile(),
      ]);
      setAchievements(data.achievements);
    } catch {
      // ignore transient error
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openEditModal = () => {
    if (!user) return;
    setBioInput(user.bio || '');
    setNativeLangInput(user.nativeLanguage || '');
    setAvatarKeyInput(user.avatarKey || 'flame_shinobi');
    setAvatarUrlInput(user.avatarUrl || '');
    setSongTitleInput(user.favoriteSongTitle || '');
    setSongArtistInput(user.favoriteSongArtist || '');
    setSongUrlInput(user.favoriteSongUrl || '');
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await apiClient.patch('/progress/profile', {
        bio: bioInput.trim(),
        nativeLanguage: nativeLangInput.trim(),
        avatarKey: avatarKeyInput,
        avatarUrl: avatarUrlInput.trim(),
        favoriteSongTitle: songTitleInput.trim(),
        favoriteSongArtist: songArtistInput.trim(),
        favoriteSongUrl: songUrlInput.trim(),
      });
      await refreshProfile();
      setEditOpen(false);
      Alert.alert('Profile Updated! ✨', 'Your Shinobi profile has been saved.');
    } catch (err: any) {
      Alert.alert(
        'Could not save profile',
        err?.response?.data?.error || 'Make sure any custom URLs start with https://'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleShareRank = async () => {
    if (!user) return;
    const rank = user.shinobiRank || computeShinobiRank(user.xp);
    const profileUrl = buildPublicProfileUrl(user.username);
    await Share.share({
      message: `${rank.badge} I reached ${rank.name} rank (${user.xp} XP • 🔥 ${user.currentStreak}-day streak) learning ${activeLang.name} on BhashaQuest!\n\nCheck out my Shinobi profile: ${profileUrl}`,
    });
  };

  const handleShareProfile = async () => {
    if (!user) return;
    const profileUrl = buildPublicProfileUrl(user.username);
    await Share.share({
      message: `Add me on BhashaQuest (@${user.username}) to learn ${activeLang.name} & chat!\n${profileUrl}`,
    });
  };

  const openFavoriteSong = async () => {
    if (!user?.favoriteSongUrl) return;
    try {
      await Linking.openURL(user.favoriteSongUrl);
    } catch {
      Alert.alert('Cannot open link', 'Check your song URL in Edit Profile.');
    }
  };

  const testActiveVoice = () => {
    Speech.stop();
    Speech.speak(activeLang.sample, {
      language: activeLang.locale,
      rate: 0.85,
    });
  };

  if (!user) return null;
  const rank = user.shinobiRank || computeShinobiRank(user.xp);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          styles.heroCard,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <Pressable
          style={[
            styles.editIconBtn,
            { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
          ]}
          onPress={openEditModal}
        >
          <Text style={[styles.editIconText, { color: palette.textPrimary }]}>✏️ Edit</Text>
        </Pressable>

        <View style={styles.topRightRow}>
          <Pressable
            style={[
              styles.iconCircle,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
            onPress={toggleTheme}
          >
            <Text style={styles.settingsIcon}>{isDark ? '☀️' : '🌙'}</Text>
          </Pressable>
          <Pressable
            style={[
              styles.iconCircle,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
            onPress={() => navigation.navigate('Settings')}
          >
            <Text style={styles.settingsIcon}>⚙️</Text>
          </Pressable>
        </View>

        <Pressable onPress={openEditModal} style={{ marginTop: 14 }}>
          <AvatarView
            avatarKey={user.avatarKey}
            avatarUrl={user.avatarUrl}
            size={92}
            borderColor={rank.colorHex}
          />
        </Pressable>

        <Text style={[styles.name, { color: palette.textPrimary }]}>{user.displayName}</Text>
        <View style={styles.handleRow}>
          <Text style={[styles.handle, { color: palette.textSecondary }]}>@{user.username}</Text>
          {user.nativeLanguage ? (
            <View
              style={[
                styles.nativeBadge,
                { backgroundColor: palette.infoBg, borderColor: palette.infoBorder },
              ]}
            >
              <Text style={[styles.nativeBadgeText, { color: palette.blue }]}>
                🗣️ Native: {user.nativeLanguage}
              </Text>
            </View>
          ) : (
            <Pressable onPress={openEditModal}>
              <Text style={[styles.addNativeLink, { color: palette.blue }]}>
                • + Set Native Language
              </Text>
            </Pressable>
          )}
        </View>

        <View style={[styles.rankBadge, { backgroundColor: rank.colorHex }]}>
          <Text style={styles.rankBadgeText}>
            {rank.badge} {rank.name}
          </Text>
        </View>
        {rank.nextRankName && rank.nextRankXp ? (
          <View style={styles.rankProgressWrap}>
            <View style={[styles.rankTrack, { backgroundColor: palette.surfaceMuted }]}>
              <View
                style={[
                  styles.rankFill,
                  { width: `${rank.progressPct}%`, backgroundColor: rank.colorHex },
                ]}
              />
            </View>
            <Text style={[styles.rankNextText, { color: palette.textSecondary }]}>
              {Math.max(0, rank.nextRankXp - user.xp)} XP to {rank.nextRankName}
            </Text>
          </View>
        ) : (
          <Text style={[styles.rankNextText, { color: palette.gold }]}>
            👑 Highest Shinobi Rank Achieved!
          </Text>
        )}

        {user.bio ? (
          <Text style={[styles.bioText, { color: palette.textPrimary }]}>{user.bio}</Text>
        ) : (
          <Pressable onPress={openEditModal}>
            <Text style={[styles.bioPlaceholder, { color: palette.blue }]}>
              + Add a short bio about yourself
            </Text>
          </Pressable>
        )}

        {user.favoriteSongTitle ? (
          <Pressable
            style={[
              styles.songPill,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            onPress={user.favoriteSongUrl ? openFavoriteSong : openEditModal}
          >
            <Text style={styles.songEmoji}>🎵</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.songTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                {user.favoriteSongTitle}
              </Text>
              {user.favoriteSongArtist ? (
                <Text
                  style={[styles.songArtist, { color: palette.textSecondary }]}
                  numberOfLines={1}
                >
                  {user.favoriteSongArtist}
                </Text>
              ) : null}
            </View>
            {user.favoriteSongUrl ? (
              <Text style={[styles.songOpen, { color: palette.blue }]}>▶ Play</Text>
            ) : null}
          </Pressable>
        ) : (
          <Pressable
            style={[
              styles.songAddBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            onPress={openEditModal}
          >
            <Text style={[styles.songAddText, { color: palette.textSecondary }]}>
              🎵 Pin a favorite song to your profile
            </Text>
          </Pressable>
        )}

        <View style={styles.shareRow}>
          <Pressable
            style={[
              styles.shareRankBtn,
              { backgroundColor: palette.accent, borderBottomColor: palette.accentDark },
            ]}
            onPress={handleShareRank}
          >
            <Text style={styles.shareBtnText}>📤 Share Rank</Text>
          </Pressable>
          <Pressable
            style={[
              styles.shareProfileBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            onPress={handleShareProfile}
          >
            <Text style={[styles.shareProfileText, { color: palette.textPrimary }]}>
              🔗 Share Profile
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.friendsBtn,
            { backgroundColor: palette.blue, borderBottomColor: palette.blueDark },
          ]}
          onPress={() => navigation.navigate('Friends')}
        >
          <Text style={styles.friendsBtnText}>💬 Friends & 30-Min Encrypted Chat</Text>
        </Pressable>
      </View>

      {/* Active Language Voice Quality Disclaimer & Setup Tip */}
      <View
        style={[
          styles.voiceCard,
          { backgroundColor: palette.warningBg, borderColor: palette.warningBorder },
        ]}
      >
        <Text style={[styles.voiceTitle, { color: palette.textPrimary }]}>
          🔊 Better {activeLang.name} Pronunciation Tip
        </Text>
        <Text style={[styles.voiceText, { color: palette.textSecondary }]}>
          Audio uses your phone's built-in Text-to-Speech voice ({activeLang.locale}). If {activeLang.name} sounds robotic on Android, install the official {activeLang.name} voice pack:
        </Text>
        <Text
          style={[
            styles.voicePath,
            {
              color: palette.accent,
              backgroundColor: palette.surface,
              borderColor: palette.warningBorder,
            },
          ]}
        >
          Settings → System → Languages → Text-to-speech output → Speech Services by Google → Install voice data → {activeLang.name}
        </Text>
        <Pressable
          style={[styles.testVoiceBtn, { backgroundColor: palette.accent }]}
          onPress={testActiveVoice}
        >
          <Text style={styles.testVoiceText}>▶ Test {activeLang.name} Voice</Text>
        </Pressable>
      </View>

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Statistics</Text>
      <View style={styles.statsGrid}>
        <View
          style={[
            styles.statBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.statVal, { color: palette.textPrimary }]}>
            🔥 {user.currentStreak}
          </Text>
          <Text style={[styles.statLabel, { color: palette.textSecondary }]}>Day Streak</Text>
        </View>
        <View
          style={[
            styles.statBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.statVal, { color: palette.textPrimary }]}>⚡ {user.xp}</Text>
          <Text style={[styles.statLabel, { color: palette.textSecondary }]}>Total XP</Text>
        </View>
        <Pressable
          style={[
            styles.statBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
          onPress={() => navigation.navigate('Shop')}
        >
          <Text style={[styles.statVal, { color: palette.textPrimary }]}>
            💎 {user.gems ?? 50}
          </Text>
          <Text style={[styles.statLabel, { color: palette.textSecondary }]}>
            Gems (Tap Shop)
          </Text>
        </Pressable>
        <View
          style={[
            styles.statBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.statVal, { color: palette.textPrimary }]}>
            📘 {user.completedLessons ?? 0}
          </Text>
          <Text style={[styles.statLabel, { color: palette.textSecondary }]}>Lessons Done</Text>
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Achievements</Text>
      <View style={styles.achList}>
        {achievements.map((a) => {
          const pct = Math.min(100, Math.round((a.current / a.target) * 100));
          return (
            <View
              key={a.id}
              style={[
                styles.achCard,
                {
                  backgroundColor: a.unlocked ? palette.warningBg : palette.surfaceElevated,
                  borderColor: a.unlocked ? palette.gold : palette.border,
                },
              ]}
            >
              <Text style={styles.achIcon}>{a.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.achTitle, { color: palette.textPrimary }]}>
                  {a.title} {a.unlocked ? '✅' : ''}
                </Text>
                <Text style={[styles.achDesc, { color: palette.textSecondary }]}>
                  {a.description}
                </Text>
                <View style={[styles.track, { backgroundColor: palette.surfaceMuted }]}>
                  <View
                    style={[styles.fill, { width: `${pct}%`, backgroundColor: palette.gold }]}
                  />
                </View>
              </View>
              <Text style={[styles.achCount, { color: palette.textSecondary }]}>
                {a.current}/{a.target}
              </Text>
            </View>
          );
        })}
      </View>

      <Modal visible={editOpen} animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <ScrollView
          style={[styles.modalContainer, { backgroundColor: palette.background }]}
          contentContainerStyle={styles.modalContent}
        >
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
              Customize Shinobi Profile
            </Text>
            <Pressable onPress={() => setEditOpen(false)}>
              <Text style={[styles.modalClose, { color: palette.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            Choose an Anime Shinobi Avatar
          </Text>
          <View style={styles.avatarGrid}>
            {ANIME_AVATARS.map((av) => {
              const selected = avatarKeyInput === av.key && !avatarUrlInput.trim();
              return (
                <Pressable
                  key={av.key}
                  style={[
                    styles.avatarChoice,
                    {
                      backgroundColor: selected ? palette.successBg : palette.surfaceElevated,
                      borderColor: selected ? palette.primary : palette.border,
                    },
                  ]}
                  onPress={() => {
                    setAvatarKeyInput(av.key);
                    setAvatarUrlInput('');
                  }}
                >
                  <AvatarView
                    avatarKey={av.key}
                    size={58}
                    borderColor={selected ? palette.primary : palette.border}
                  />
                  <Text
                    style={[styles.avatarChoiceLabel, { color: palette.textPrimary }]}
                    numberOfLines={1}
                  >
                    {av.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            Or Custom Profile Pic URL (optional, https://)
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
            placeholder="https://example.com/my-photo.jpg"
            placeholderTextColor={palette.textSecondary}
            value={avatarUrlInput}
            onChangeText={setAvatarUrlInput}
            autoCapitalize="none"
          />

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            🗣️ Native Language (shown beside your username)
          </Text>
          <View style={styles.nativeGrid}>
            {NATIVE_LANGUAGE_OPTIONS.map((lang) => {
              const selected = nativeLangInput === lang;
              return (
                <Pressable
                  key={lang}
                  style={[
                    styles.nativeChip,
                    {
                      backgroundColor: selected ? palette.infoBg : palette.surfaceElevated,
                      borderColor: selected ? palette.blue : palette.border,
                    },
                  ]}
                  onPress={() => setNativeLangInput(selected ? '' : lang)}
                >
                  <Text
                    style={[
                      styles.nativeChipText,
                      { color: selected ? palette.blue : palette.textPrimary },
                    ]}
                  >
                    {lang}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            Bio (max 160 chars)
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                minHeight: 72,
                textAlignVertical: 'top',
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
            placeholder={`Tell friends about your ${activeLang.name} journey...`}
            placeholderTextColor={palette.textSecondary}
            value={bioInput}
            onChangeText={setBioInput}
            maxLength={160}
            multiline
          />

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            🎵 Favorite Song Title
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
            placeholder="e.g. Blue Bird / Mungaru Male"
            placeholderTextColor={palette.textSecondary}
            value={songTitleInput}
            onChangeText={setSongTitleInput}
            maxLength={80}
          />

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            Artist (optional)
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
            placeholder="e.g. Ikimonogakari / Sonu Nigam"
            placeholderTextColor={palette.textSecondary}
            value={songArtistInput}
            onChangeText={setSongArtistInput}
            maxLength={80}
          />

          <Text style={[styles.fieldLabel, { color: palette.textPrimary }]}>
            Song Link (Spotify / YouTube, optional https://)
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
            placeholder="https://open.spotify.com/track/..."
            placeholderTextColor={palette.textSecondary}
            value={songUrlInput}
            onChangeText={setSongUrlInput}
            autoCapitalize="none"
          />

          <Pressable
            style={[
              styles.saveBtn,
              { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
            ]}
            onPress={handleSaveProfile}
            disabled={saving}
          >
            <Text style={styles.saveBtnText}>{saving ? 'SAVING...' : 'SAVE PROFILE'}</Text>
          </Pressable>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  heroCard: {
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
  },
  editIconBtn: {
    position: 'absolute',
    top: 14,
    left: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  editIconText: { fontSize: 12, fontWeight: '800' },
  topRightRow: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    gap: 6,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsIcon: { fontSize: 16 },
  name: { fontSize: 22, fontWeight: '900', marginTop: 10 },
  handleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 4 },
  handle: { fontSize: 13 },
  nativeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1 },
  nativeBadgeText: { fontSize: 11, fontWeight: '800' },
  addNativeLink: { fontSize: 12, fontWeight: '800' },
  nativeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nativeChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5 },
  nativeChipText: { fontSize: 12, fontWeight: '800' },
  rankBadge: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 },
  rankBadgeText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  rankProgressWrap: { width: '84%', marginTop: 8, alignItems: 'center' },
  rankTrack: { width: '100%', height: 8, borderRadius: 999, overflow: 'hidden' },
  rankFill: { height: '100%', borderRadius: 999 },
  rankNextText: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  bioText: { marginTop: 10, fontSize: 13, textAlign: 'center', lineHeight: 19, paddingHorizontal: 8 },
  bioPlaceholder: { marginTop: 10, fontSize: 13, fontWeight: '700' },
  songPill: {
    marginTop: 12,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  songEmoji: { fontSize: 20 },
  songTitle: { fontWeight: '800', fontSize: 13 },
  songArtist: { fontSize: 11, marginTop: 1 },
  songOpen: { fontWeight: '900', fontSize: 12 },
  songAddBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  songAddText: { fontSize: 12, fontWeight: '800' },
  shareRow: { flexDirection: 'row', gap: 10, marginTop: 14, width: '100%' },
  shareRankBtn: {
    flex: 1,
    borderBottomWidth: 3,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  shareBtnText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  shareProfileBtn: {
    flex: 1,
    borderWidth: 1.5,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  shareProfileText: { fontWeight: '900', fontSize: 13 },
  friendsBtn: {
    marginTop: 10,
    width: '100%',
    borderBottomWidth: 4,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  friendsBtnText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
  voiceCard: { borderRadius: 18, padding: 16, borderWidth: 1.5, gap: 8 },
  voiceTitle: { fontSize: 15, fontWeight: '900' },
  voiceText: { fontSize: 12, lineHeight: 18 },
  voicePath: {
    fontSize: 12,
    fontWeight: '800',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    lineHeight: 18,
  },
  testVoiceBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 2,
  },
  testVoiceText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  sectionTitle: { fontSize: 18, fontWeight: '900' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statBox: { width: '47.5%', padding: 16, borderRadius: 16, borderWidth: 1.5 },
  statVal: { fontSize: 20, fontWeight: '900' },
  statLabel: { fontSize: 12, marginTop: 4 },
  achList: { gap: 10 },
  achCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  achIcon: { fontSize: 28 },
  achTitle: { fontSize: 14, fontWeight: '800' },
  achDesc: { fontSize: 12, marginTop: 2, marginBottom: 6 },
  track: { height: 8, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  achCount: { fontSize: 12, fontWeight: '800' },
  modalContainer: { flex: 1 },
  modalContent: { padding: 20, gap: 12, paddingBottom: 40 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  modalTitle: { fontSize: 20, fontWeight: '900' },
  modalClose: { fontSize: 22, fontWeight: '900', padding: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '800', marginTop: 4 },
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  avatarChoice: {
    width: '30.5%',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 6,
  },
  avatarChoiceLabel: { fontSize: 11, fontWeight: '800' },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  saveBtn: { marginTop: 12, borderBottomWidth: 4, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#FFF', fontWeight: '900', fontSize: 15 },
});
