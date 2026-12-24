import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const GOALS = [
  { xp: 20, label: 'Casual (20 XP)' },
  { xp: 50, label: 'Regular (50 XP)' },
  { xp: 100, label: 'Serious (100 XP)' },
  { xp: 150, label: 'Intense (150 XP)' },
];

export const SettingsScreen: React.FC = () => {
  const { user, refreshProfile, logout } = useAuth();
  const { palette, isDark, toggleTheme } = useTheme();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [dailyXpGoal, setDailyXpGoal] = useState(user?.dailyXpGoal || 50);
  const [soundEnabled, setSoundEnabled] = useState(user?.soundEnabled ?? true);
  const [hapticsEnabled, setHapticsEnabled] = useState(user?.hapticsEnabled ?? true);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiClient.patch('/progress/settings', {
        displayName: displayName.trim(),
        dailyXpGoal,
        soundEnabled,
        hapticsEnabled,
      });
      await refreshProfile();
      Alert.alert('Saved ✅', 'Your preferences have been updated.');
    } catch (err: any) {
      Alert.alert('Update failed', err?.response?.data?.error || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.label, { color: palette.textSecondary }]}>APPEARANCE</Text>
      <View
        style={[
          styles.toggleRow,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.toggleLabel, { color: palette.textPrimary }]}>
          {isDark ? '🌙 Midnight Dark Mode' : '☀️ Crisp Light Mode'}
        </Text>
        <Switch value={isDark} onValueChange={toggleTheme} />
      </View>

      <Text style={[styles.label, { color: palette.textSecondary }]}>DISPLAY NAME</Text>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
            color: palette.textPrimary,
          },
        ]}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your display name"
        placeholderTextColor={palette.textSecondary}
      />

      <Text style={[styles.label, { color: palette.textSecondary }]}>DAILY XP GOAL</Text>
      <View style={styles.goalsWrap}>
        {GOALS.map((g) => {
          const active = dailyXpGoal === g.xp;
          return (
            <Pressable
              key={g.xp}
              onPress={() => setDailyXpGoal(g.xp)}
              style={[
                styles.goalChip,
                {
                  backgroundColor: active ? palette.infoBg : palette.surfaceElevated,
                  borderColor: active ? palette.blue : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.goalText,
                  { color: active ? palette.blue : palette.textPrimary },
                ]}
              >
                {g.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: palette.textSecondary }]}>APP PREFERENCES</Text>
      <View
        style={[
          styles.toggleRow,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.toggleLabel, { color: palette.textPrimary }]}>
          🔊 Audio & Pronunciation
        </Text>
        <Switch value={soundEnabled} onValueChange={setSoundEnabled} />
      </View>
      <View
        style={[
          styles.toggleRow,
          { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.toggleLabel, { color: palette.textPrimary }]}>
          📳 Vibration / Haptics
        </Text>
        <Switch value={hapticsEnabled} onValueChange={setHapticsEnabled} />
      </View>

      <Pressable
        style={[
          styles.saveBtn,
          { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
        ]}
        onPress={handleSave}
        disabled={saving}
      >
        <Text style={styles.saveBtnText}>{saving ? 'SAVING...' : 'SAVE SETTINGS'}</Text>
      </Pressable>

      <Pressable
        style={[
          styles.logoutBtn,
          { backgroundColor: palette.danger, borderBottomColor: palette.dangerDark },
        ]}
        onPress={logout}
      >
        <Text style={styles.logoutText}>Sign Out Securely</Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  label: { fontSize: 11, fontWeight: '900', letterSpacing: 1, marginTop: 6 },
  input: { borderWidth: 1.5, borderRadius: 14, padding: 14, fontSize: 15 },
  goalsWrap: { gap: 10 },
  goalChip: { padding: 14, borderRadius: 14, borderWidth: 1.5 },
  goalText: { fontSize: 15, fontWeight: '700' },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  toggleLabel: { fontSize: 15, fontWeight: '700' },
  saveBtn: { borderBottomWidth: 4, padding: 16, borderRadius: 14, alignItems: 'center', marginTop: 8 },
  saveBtnText: { color: '#FFF', fontWeight: '900', fontSize: 15 },
  logoutBtn: { borderBottomWidth: 4, padding: 15, borderRadius: 14, alignItems: 'center', marginTop: 4 },
  logoutText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
});
