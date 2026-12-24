import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Speech from 'expo-speech';
import { CourseUnit } from '../types';
import { colors } from '../theme/colors';

interface Props {
  unit: CourseUnit | null;
  ttsLocale: string;
  onClose: () => void;
}

export const GuidebookModal: React.FC<Props> = ({ unit, ttsLocale, onClose }) => {
  if (!unit || !unit.guidebook) return null;

  const speak = (text: string) => {
    Speech.stop();
    Speech.speak(text, { language: ttsLocale, rate: 0.85 });
  };

  return (
    <Modal visible={Boolean(unit)} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>📖 {unit.title}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.tipBox}>
              <Text style={styles.tipLabel}>GRAMMAR & CULTURE TIP</Text>
              <Text style={styles.tipText}>{unit.guidebook.tip}</Text>
            </View>

            <Text style={styles.sectionTitle}>Key Phrases (Tap to Listen)</Text>
            {unit.guidebook.phrases.map((p, idx) => (
              <Pressable key={idx} style={styles.phraseRow} onPress={() => speak(p.script)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.script}>{p.script}</Text>
                  <Text style={styles.translit}>{p.transliteration}</Text>
                  <Text style={styles.meaning}>{p.meaning}</Text>
                </View>
                <Text style={styles.speaker}>🔊</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Pressable style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>GOT IT</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '82%',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, flex: 1 },
  closeBtn: { padding: 6 },
  closeText: { fontSize: 20, fontWeight: '700', color: colors.textSecondary },
  body: { gap: 12, paddingBottom: 16 },
  tipBox: {
    backgroundColor: '#E1F5FE',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#81D4FA',
  },
  tipLabel: { fontSize: 11, fontWeight: '800', color: colors.blueDark, marginBottom: 4 },
  tipText: { fontSize: 14, color: colors.textPrimary, lineHeight: 20 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginTop: 6 },
  phraseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  script: { fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  translit: { fontSize: 13, color: colors.accent, fontWeight: '600', marginTop: 2 },
  meaning: { fontSize: 14, color: colors.textSecondary, marginTop: 2 },
  speaker: { fontSize: 22, marginLeft: 10 },
  doneBtn: {
    backgroundColor: colors.primary,
    borderBottomWidth: 4,
    borderBottomColor: colors.primaryDark,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  doneBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15, letterSpacing: 0.6 },
});
