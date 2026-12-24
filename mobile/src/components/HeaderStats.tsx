import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface Props {
  nativeLanguageName: string;
  streak: number;
  gems: number;
  hearts: number;
}

interface ActiveLang {
  code: string;
  name: string;
  nativeName: string;
}

export const HeaderStats: React.FC<Props> = ({ nativeLanguageName, streak, gems, hearts }) => {
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const { user, refreshProfile } = useAuth();
  const { palette, isDark, toggleTheme } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const [languages, setLanguages] = useState<ActiveLang[]>([]);

  const openCoursePicker = async () => {
    setModalOpen(true);
    try {
      const { data } = await apiClient.get<{ languages: ActiveLang[] }>('/courses/languages');
      setLanguages(data.languages);
    } catch {
      // fallback silently
    }
  };

  const selectLanguage = async (code: string) => {
    try {
      await apiClient.patch('/courses/languages/active', { languageCode: code });
      await refreshProfile();
      setModalOpen(false);
    } catch (err: any) {
      Alert.alert('Cannot switch', err?.response?.data?.error || 'Try again.');
    }
  };

  return (
    <>
      <View
        style={[
          styles.bar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          style={[
            styles.langPill,
            { backgroundColor: palette.warningBg, borderColor: palette.warningBorder },
          ]}
          onPress={openCoursePicker}
        >
          <Text style={[styles.langText, { color: palette.accent }]}>
            🇮🇳 {nativeLanguageName} ▾
          </Text>
        </Pressable>

        <View style={styles.statsRow}>
          <View style={[styles.statPill, { backgroundColor: palette.surfaceMuted }]}>
            <Text style={[styles.stat, { color: palette.gold }]}>🔥 {streak}</Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate('Shop')}
            style={[
              styles.statPill,
              { backgroundColor: palette.infoBg, borderWidth: 1, borderColor: palette.infoBorder },
            ]}
          >
            <Text style={[styles.stat, { color: palette.blue }]}>💎 {gems}</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('Shop')}
            style={[styles.statPill, { backgroundColor: palette.dangerBg }]}
          >
            <Text style={[styles.stat, { color: palette.danger }]}>❤️ {hearts}</Text>
          </Pressable>
          <Pressable
            onPress={toggleTheme}
            style={[
              styles.themeBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            accessibilityLabel="Toggle dark mode"
          >
            <Text style={styles.themeIcon}>{isDark ? '☀️' : '🌙'}</Text>
          </Pressable>
        </View>
      </View>

      <Modal visible={modalOpen} transparent animationType="fade">
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
                Choose Language Course
              </Text>
              <View
                style={[
                  styles.liveBadge,
                  { backgroundColor: palette.successBg, borderColor: palette.primary },
                ]}
              >
                <Text style={[styles.liveBadgeText, { color: palette.primary }]}>
                  ALL {languages.length || 6} LIVE
                </Text>
              </View>
            </View>

            <ScrollView
              style={styles.langScroll}
              contentContainerStyle={styles.langScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {languages.map((lang) => {
                const isSelected = user?.activeLanguageCode === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    style={[
                      styles.langRow,
                      {
                        borderColor: isSelected ? palette.primary : palette.border,
                        backgroundColor: isSelected ? palette.successBg : palette.surfaceElevated,
                      },
                    ]}
                    onPress={() => selectLanguage(lang.code)}
                  >
                    <View>
                      <Text style={[styles.langRowName, { color: palette.textPrimary }]}>
                        {lang.nativeName}
                      </Text>
                      <Text style={[styles.langRowSub, { color: palette.textSecondary }]}>
                        {lang.name} • Complete Course
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.activeTag,
                        { color: isSelected ? palette.primary : palette.blue },
                      ]}
                    >
                      {isSelected ? 'ACTIVE ✓' : 'SELECT'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              style={[styles.closeBtn, { backgroundColor: palette.blue }]}
              onPress={() => setModalOpen(false)}
            >
              <Text style={styles.closeBtnText}>CLOSE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  langPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  langText: { fontWeight: '800', fontSize: 13 },
  statsRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  statPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
  },
  stat: { fontWeight: '800', fontSize: 12 },
  themeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeIcon: { fontSize: 15 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    borderRadius: 24,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    maxHeight: '82%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: { fontSize: 18, fontWeight: '900', flexShrink: 1 },
  liveBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  liveBadgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  langScroll: { flexGrow: 0 },
  langScrollContent: { gap: 10, paddingVertical: 2 },
  langRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 13,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  langRowName: { fontSize: 15, fontWeight: '800' },
  langRowSub: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  activeTag: { fontSize: 12, fontWeight: '900' },
  closeBtn: {
    padding: 13,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  closeBtnText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
});
