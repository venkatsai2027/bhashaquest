import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';

interface Pack {
  id: string;
  label: string;
  minutes: number;
  priceInr: number;
  badge: string;
}

const LEVELS = [
  { key: 'beginner', label: '🌱 Beginner' },
  { key: 'intermediate', label: '🔥 Intermediate' },
  { key: 'native', label: '⭐ Native / Fluent' },
];

export const PlusUpgradeScreen: React.FC = () => {
  const { palette } = useTheme();
  const [loading, setLoading] = useState(true);
  const [entitlements, setEntitlements] = useState<any>(null);
  const [packs, setPacks] = useState<Pack[]>([
    { id: 'pack_5m', label: '+5 Extra Minutes', minutes: 5, priceInr: 15, badge: 'Quick Top-Up' },
    { id: 'pack_15m', label: '+15 Extra Minutes', minutes: 15, priceInr: 39, badge: 'Popular' },
    { id: 'pack_60m', label: '+60 Extra Minutes', minutes: 60, priceInr: 99, badge: 'Best Value' },
  ]);
  const [busy, setBusy] = useState(false);

  // Rewarded ad preview modal (swaps to live Google AdMob RewardedAd SDK in Play Store .aab build)
  const [adModalVisible, setAdModalVisible] = useState(false);
  const [adCountdown, setAdCountdown] = useState(5);
  const adTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/monetization/status');
      setEntitlements(data.entitlements);
      if (Array.isArray(data.packs) && data.packs.length > 0) {
        setPacks(data.packs);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStatus();
    }, [loadStatus])
  );

  useEffect(() => {
    return () => {
      if (adTimerRef.current) clearInterval(adTimerRef.current);
    };
  }, []);

  const handleStartRewardedAd = () => {
    setAdCountdown(5);
    setAdModalVisible(true);
    if (adTimerRef.current) clearInterval(adTimerRef.current);
    adTimerRef.current = setInterval(() => {
      setAdCountdown((prev) => {
        if (prev <= 1) {
          if (adTimerRef.current) clearInterval(adTimerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleClaimReward = async () => {
    setBusy(true);
    try {
      const { data } = await apiClient.post('/monetization/reward-call-minutes');
      setAdModalVisible(false);
      setEntitlements(data.entitlements);
      Alert.alert('Reward Unlocked 🎉', data.message || '+5 extra voice call minutes added!');
    } catch (err: any) {
      setAdModalVisible(false);
      Alert.alert('Could not add minutes', err?.response?.data?.error || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleBuyPack = (pack: Pack) => {
    Alert.alert(
      `Top Up ${pack.label} (₹${pack.priceInr})`,
      `No daily cap — minutes stay in your Voice Wallet and also unlock Pro perks (Partner Filters, Private Groups & ★ PRO Host badge).

(Preview mode active until Google Play Billing is connected on Play Store.)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Pay ₹${pack.priceInr} (Preview)`,
          onPress: async () => {
            setBusy(true);
            try {
              const { data } = await apiClient.post('/monetization/wallet/buy-pack', {
                packId: pack.id,
              });
              setEntitlements(data.entitlements);
              Alert.alert('Top-Up Successful 🎉', data.message);
            } catch (err: any) {
              Alert.alert('Top-Up Failed', err?.response?.data?.error || 'Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleSetLevel = async (level: string) => {
    try {
      const { data } = await apiClient.post('/monetization/speaking-level', { level });
      setEntitlements(data.entitlements);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const isPlus = Boolean(entitlements?.isPlus);
  const minsLeft = Math.ceil((entitlements?.dailyCallRemainingSeconds || 0) / 60);
  const walletMins = entitlements?.paidCallWalletMinutes || 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.container}
    >
      {/* Hero Banner */}
      <View
        style={[
          styles.hero,
          { backgroundColor: '#0F172A', borderColor: isPlus ? '#F59E0B' : '#334155' },
        ]}
      >
        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText}>
            {isPlus ? '★ PRO PERKS UNLOCKED' : '📞 VOICE WALLET & TOP-UPS'}
          </Text>
        </View>
        <Text style={styles.heroTitle}>{isPlus ? '∞ Unlimited Paid Voice Wallet' : `${minsLeft} Free Minutes Left Today`}</Text>
        <Text style={styles.heroSub}>
          {isPlus ? `Paid wallet active (${walletMins} mins topped up) • Unlimited calls, no cap!` : '5 free mins every day • Watch an ad (+5m) or top up anytime — no cap per user!'}
        </Text>
      </View>

      {/* Rewarded Ad +5 Mins Card */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>🎬 Free Ad Reward (+5 Mins)</Text>
        <Text style={[styles.smallHint, { color: palette.textSecondary }]}>
          Watch a quick video ad anytime to add +5 extra call minutes — no daily cap per user.
        </Text>
        <Pressable
          style={[styles.rewardBtn, { backgroundColor: palette.successBg, borderColor: palette.primary }]}
          onPress={handleStartRewardedAd}
          disabled={busy}
        >
          <Text style={[styles.rewardBtnText, { color: palette.primary }]}>
            🎬 Watch Ad → Get +5 Extra Call Minutes
          </Text>
        </Pressable>
      </View>

      {/* Pay-As-You-Go Talktime Packs */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: '#F59E0B' }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>⚡ Pay-As-You-Go Talktime</Text>
        <Text style={[styles.smallHint, { color: palette.textSecondary }]}>
          No monthly subscription! Buy only what you need (UPI / Play Billing). Any top-up also unlocks Partner Filters, Private Groups & ★ PRO Host badge.
        </Text>

        {packs.map((pack) => (
          <Pressable
            key={pack.id}
            style={[
              styles.packRow,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={() => handleBuyPack(pack)}
            disabled={busy}
          >
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.packTitle, { color: palette.textPrimary }]}>{pack.label}</Text>
                <View style={styles.packBadge}>
                  <Text style={styles.packBadgeText}>{pack.badge}</Text>
                </View>
              </View>
              <Text style={[styles.packSub, { color: palette.textSecondary }]}>
                Unlocks unlimited calling • No cap per user
              </Text>
            </View>
            <View style={styles.priceBtn}>
              <Text style={styles.priceBtnText}>₹{pack.priceInr}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      {/* Your Speaking Level */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>🗣️ Your Speaking Level</Text>
        <Text style={[styles.smallHint, { color: palette.textSecondary }]}>
          Used when pairing you in 1-Tap Speaking Partner Match.
        </Text>
        <View style={styles.levelRow}>
          {LEVELS.map((lv) => {
            const active = (entitlements?.speakingLevel || 'beginner') === lv.key;
            return (
              <Pressable
                key={lv.key}
                style={[
                  styles.levelChip,
                  {
                    backgroundColor: active ? palette.primary : palette.surfaceElevated,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
                onPress={() => handleSetLevel(lv.key)}
              >
                <Text
                  style={[
                    styles.levelChipText,
                    { color: active ? '#FFFFFF' : palette.textPrimary },
                  ]}
                >
                  {lv.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Rewarded Ad Modal */}
      <Modal visible={adModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: '#0F172A', borderColor: '#334155' }]}>
            <Text style={styles.adPill}>🎬 REWARDED AD PREVIEW</Text>
            <Text style={styles.adTitle}>Unlock +5 Extra Voice Call Minutes</Text>
            <Text style={styles.adBody}>
              Live Google AdMob video ads activate automatically once your AdMob ID is linked in the Play Store .aab build.
            </Text>
            {adCountdown > 0 ? (
              <View style={styles.countdownBox}>
                <Text style={styles.countdownText}>Ad finishes in {adCountdown}s...</Text>
              </View>
            ) : (
              <Pressable
                style={[styles.claimCta, { backgroundColor: '#22C55E', width: '100%' }]}
                onPress={handleClaimReward}
                disabled={busy}
              >
                <Text style={styles.claimCtaText}>
                  {busy ? 'Adding...' : 'Claim +5 Call Minutes 🎉'}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={{ marginTop: 10 }}
              onPress={() => {
                if (adTimerRef.current) clearInterval(adTimerRef.current);
                setAdModalVisible(false);
              }}
            >
              <Text style={{ color: '#94A3B8', fontWeight: '700' }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  hero: { borderRadius: 20, padding: 20, borderWidth: 1.5, gap: 8 },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245,158,11,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeText: { color: '#FBBF24', fontSize: 12, fontWeight: '900' },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  heroSub: { color: '#CBD5E1', fontSize: 13, lineHeight: 19 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  smallHint: { fontSize: 12, lineHeight: 18 },
  rewardBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  rewardBtnText: { fontSize: 13, fontWeight: '900' },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  packTitle: { fontSize: 15, fontWeight: '900' },
  packBadge: {
    backgroundColor: 'rgba(245,158,11,0.2)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  packBadgeText: { color: '#F59E0B', fontSize: 10, fontWeight: '900' },
  packSub: { fontSize: 12, marginTop: 2 },
  priceBtn: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  priceBtnText: { color: '#0F172A', fontSize: 15, fontWeight: '900' },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  levelChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  levelChipText: { fontSize: 12, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  adPill: { color: '#FBBF24', fontSize: 12, fontWeight: '900' },
  adTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  adBody: { color: '#CBD5E1', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  countdownBox: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 12,
    width: '100%',
    alignItems: 'center',
  },
  countdownText: { color: '#38BDF8', fontSize: 15, fontWeight: '900' },
  claimCta: { borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  claimCtaText: { color: '#0F172A', fontSize: 15, fontWeight: '900' },
});
