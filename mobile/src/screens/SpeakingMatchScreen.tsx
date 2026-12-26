import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';

const LANGUAGES = [
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
];

const FILTERS = [
  { key: 'any', label: 'Anyone', plusOnly: false },
  { key: 'native', label: '⭐ Native Speaker', plusOnly: true },
  { key: 'intermediate', label: '🔥 Intermediate', plusOnly: true },
  { key: 'beginner', label: '🌱 Beginner', plusOnly: true },
];

export const SpeakingMatchScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const [languageCode, setLanguageCode] = useState('kn');
  const [preferredLevel, setPreferredLevel] = useState('any');
  const [entitlements, setEntitlements] = useState<any>(null);
  const [searching, setSearching] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [searchSec, setSearchSec] = useState(0);

  const pulse = useRef(new Animated.Value(1)).current;
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clockRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadEntitlements = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/monetization/status');
      setEntitlements(data.entitlements);
    } catch {
      // ignore
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadEntitlements();
    }, [loadEntitlements])
  );

  useEffect(() => {
    if (!searching) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: 850, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [searching, pulse]);

  const stopTimers = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (clockRef.current) {
      clearInterval(clockRef.current);
      clockRef.current = null;
    }
  }, []);

  const cancelSearch = useCallback(async () => {
    stopTimers();
    setSearching(false);
    setTicketId(null);
    setSearchSec(0);
    try {
      await apiClient.post('/monetization/match/cancel');
    } catch {
      // ignore
    }
  }, [stopTimers]);

  useEffect(() => {
    return () => {
      stopTimers();
      apiClient.post('/monetization/match/cancel').catch(() => {});
    };
  }, [stopTimers]);

  const launchMatchedCall = (call: any) => {
    stopTimers();
    setSearching(false);
    setTicketId(null);
    setSearchSec(0);
    navigation.navigate('VoiceCall', call);
  };

  const handleFindPartner = async () => {
    try {
      setSearching(true);
      setSearchSec(0);
      const { data } = await apiClient.post('/monetization/match/join', {
        languageCode,
        preferredLevel,
      });

      if (data.matched && data.call) {
        launchMatchedCall(data.call);
        return;
      }

      const newTicketId = data.ticketId;
      setTicketId(newTicketId);

      clockRef.current = setInterval(() => {
        setSearchSec((s) => s + 1);
      }, 1000);

      pollRef.current = setInterval(async () => {
        try {
          const resp = await apiClient.get(`/monetization/match/status/${newTicketId}`);
          if (resp.data?.matched && resp.data?.call) {
            launchMatchedCall(resp.data.call);
          }
        } catch {
          // keep polling
        }
      }, 1800);
    } catch (err: any) {
      setSearching(false);
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.error || 'Could not start partner match.';
      if (code === 'PLUS_REQUIRED' || code === 'MATCH_LIMIT_REACHED' || code === 'CALL_LIMIT_REACHED') {
        Alert.alert('Upgrade to BhashaQuest Plus 👑', msg, [
          { text: 'Not Now', style: 'cancel' },
          { text: 'Get +5m Ad / ₹15 Top-Up', onPress: () => navigation.navigate('PlusUpgrade') },
        ]);
      } else {
        Alert.alert('Match Error', msg);
      }
    }
  };

  const isPlus = Boolean(entitlements?.isPlus);
  const minsLeft = Math.ceil((entitlements?.dailyCallRemainingSeconds || 0) / 60);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.container}
    >
      {/* Quota strip */}
      <Pressable
        style={[styles.quotaBar, { backgroundColor: palette.surface, borderColor: palette.border }]}
        onPress={() => navigation.navigate('PlusUpgrade')}
      >
        <View>
          <Text style={[styles.quotaTop, { color: palette.textPrimary }]}>
            {isPlus
              ? '👑 Plus Active • Unlimited Matches & Calls'
              : `🤝 ${entitlements?.dailyMatchesRemaining ?? 2}/${entitlements?.dailyMatchesLimit ?? 2} Free Matches • 📞 ${minsLeft}m left`}
          </Text>
          <Text style={[styles.quotaSub, { color: palette.textSecondary }]}>
            {isPlus
              ? 'Partner filters unlocked • Unlimited voice practice calls'
              : '5-min free matches • Tap for +5m Ad or ₹15 Top-Up'}
          </Text>
        </View>
        <Text style={{ fontSize: 18 }}>{isPlus ? '★' : '👑'}</Text>
      </Pressable>

      {/* Language Picker */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          1. Pick Language to Practice
        </Text>
        <View style={styles.grid}>
          {LANGUAGES.map((lang) => {
            const active = languageCode === lang.code;
            return (
              <Pressable
                key={lang.code}
                disabled={searching}
                style={[
                  styles.langChip,
                  {
                    backgroundColor: active ? palette.primary : palette.surfaceElevated,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
                onPress={() => setLanguageCode(lang.code)}
              >
                <Text style={[styles.langName, { color: active ? '#FFFFFF' : palette.textPrimary }]}>
                  {lang.label}
                </Text>
                <Text style={[styles.langNative, { color: active ? '#DCFCE7' : palette.textSecondary }]}>
                  {lang.native}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Partner Level Filter (Plus Perk) */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.filterHeader}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            2. Partner Level Filter
          </Text>
          {!isPlus ? (
            <Pressable onPress={() => navigation.navigate('PlusUpgrade')}>
              <Text style={styles.plusTag}>👑 Plus Perk</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const locked = f.plusOnly && !isPlus;
            const active = preferredLevel === f.key;
            return (
              <Pressable
                key={f.key}
                disabled={searching}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.primary : palette.surfaceElevated,
                    borderColor: active ? palette.primary : palette.border,
                    opacity: locked ? 0.78 : 1,
                  },
                ]}
                onPress={() => {
                  if (locked) {
                    Alert.alert(
                      '👑 BhashaQuest Plus Filter',
                      'Matching specifically with Native Speakers or by proficiency level is a Plus perk (₹99/mo).',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Unlock Plus', onPress: () => navigation.navigate('PlusUpgrade') },
                      ]
                    );
                    return;
                  }
                  setPreferredLevel(f.key);
                }}
              >
                <Text style={[styles.filterText, { color: active ? '#FFFFFF' : palette.textPrimary }]}>
                  {f.label} {locked ? '🔒' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Big 1-Tap Radar CTA */}
      <View style={styles.radarWrap}>
        {searching ? (
          <>
            <Animated.View
              style={[
                styles.radarBtn,
                { backgroundColor: '#1D4ED8', transform: [{ scale: pulse }] },
              ]}
            >
              <Text style={styles.radarEmoji}>📡</Text>
              <Text style={styles.radarText}>Finding Partner...</Text>
              <Text style={styles.radarSub}>{searchSec}s elapsed</Text>
            </Animated.View>
            <Text style={[styles.waitHint, { color: palette.textSecondary }]}>
              Keep this screen open — as soon as another learner taps match for{' '}
              {LANGUAGES.find((l) => l.code === languageCode)?.label}, your private voice call connects automatically!
            </Text>
            <Pressable
              style={[styles.cancelBtn, { borderColor: palette.danger }]}
              onPress={cancelSearch}
            >
              <Text style={[styles.cancelBtnText, { color: palette.danger }]}>Cancel Search</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            style={[styles.radarBtn, { backgroundColor: palette.primary }]}
            onPress={handleFindPartner}
          >
            <Text style={styles.radarEmoji}>🎙️</Text>
            <Text style={styles.radarText}>1-Tap Match</Text>
            <Text style={styles.radarSub}>Start Voice Practice</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  quotaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  quotaTop: { fontSize: 13, fontWeight: '900' },
  quotaSub: { fontSize: 11, marginTop: 2 },
  card: { borderRadius: 16, padding: 14, borderWidth: 1, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  langChip: {
    width: '31%',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  langName: { fontSize: 13, fontWeight: '800' },
  langNative: { fontSize: 11, marginTop: 2 },
  filterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  plusTag: { color: '#F59E0B', fontSize: 12, fontWeight: '900' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  filterText: { fontSize: 12, fontWeight: '800' },
  radarWrap: { alignItems: 'center', marginTop: 12, gap: 14 },
  radarBtn: {
    width: 184,
    height: 184,
    borderRadius: 92,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    elevation: 6,
  },
  radarEmoji: { fontSize: 40 },
  radarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  radarSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700' },
  waitHint: { fontSize: 13, textAlign: 'center', paddingHorizontal: 16, lineHeight: 19 },
  cancelBtn: {
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  cancelBtnText: { fontSize: 14, fontWeight: '800' },
});
