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

interface Entitlements {
  isPlus: boolean;
  plusPlan: string | null;
  plusExpiresAt: string | null;
  speakingLevel: string;
  dailyCallLimitMinutes: number | null;
  dailyCallBonusMinutes: number;
  dailyCallUsedSeconds: number;
  dailyCallRemainingSeconds: number;
  canClaimRewardedBonus: boolean;
  dailyMatchesLimit: number | null;
  dailyMatchesUsed: number;
  dailyMatchesRemaining: number | null;
  dailySpacesLimit: number | null;
  dailySpacesHosted: number;
  dailySpacesRemaining: number | null;
  canCreatePrivateGroups: boolean;
  canUseMatchFilters: boolean;
  hasProHostBadge: boolean;
}

const LEVELS = [
  { key: 'beginner', label: '🌱 Beginner' },
  { key: 'intermediate', label: '🔥 Intermediate' },
  { key: 'native', label: '⭐ Native / Fluent' },
];

export const PlusUpgradeScreen: React.FC = () => {
  const { palette } = useTheme();
  const [loading, setLoading] = useState(true);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('monthly');
  const [busy, setBusy] = useState(false);

  // Rewarded ad modal state (ready to swap with Google AdMob RewardedAd SDK in Play Store build)
  const [adModalVisible, setAdModalVisible] = useState(false);
  const [adCountdown, setAdCountdown] = useState(5);
  const adTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/monetization/status');
      setEntitlements(data.entitlements);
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
    if (!entitlements?.canClaimRewardedBonus) {
      Alert.alert(
        'Daily Bonus Limit Reached',
        'You have already claimed all rewarded call extensions today. Upgrade to BhashaQuest Plus for unlimited calling!'
      );
      return;
    }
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
      Alert.alert('Reward Unlocked 🎉', data.message || '+15 extra voice call minutes added!');
    } catch (err: any) {
      setAdModalVisible(false);
      Alert.alert('Could not add minutes', err?.response?.data?.error || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleActivatePlus = async (plan: 'trial' | 'monthly' | 'yearly') => {
    setBusy(true);
    try {
      const { data } = await apiClient.post('/monetization/plus/activate', { plan });
      setEntitlements(data.entitlements);
      Alert.alert('👑 BhashaQuest Plus Active!', data.message);
    } catch (err: any) {
      Alert.alert('Activation failed', err?.response?.data?.error || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPlus = () => {
    Alert.alert(
      'Switch to Free Plan?',
      'You can re-activate BhashaQuest Plus anytime.',
      [
        { text: 'Keep Plus', style: 'cancel' },
        {
          text: 'Switch to Free',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const { data } = await apiClient.post('/monetization/plus/cancel');
              setEntitlements(data.entitlements);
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={styles.container}
    >
      {/* Hero Banner */}
      <View
        style={[
          styles.hero,
          {
            backgroundColor: isPlus ? '#1E1B4B' : '#0F172A',
            borderColor: isPlus ? '#F59E0B' : '#334155',
          },
        ]}
      >
        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText}>
            {isPlus ? '★ ACTIVE MEMBER' : '👑 BHASHAQUEST PLUS'}
          </Text>
        </View>
        <Text style={styles.heroTitle}>
          {isPlus ? 'You are on BhashaQuest Plus!' : 'Speak Fluently, Without Limits'}
        </Text>
        <Text style={styles.heroSub}>
          {isPlus
            ? `Plan: ${(entitlements?.plusPlan || 'plus').toUpperCase()}${
                entitlements?.plusExpiresAt
                  ? ` • Active until ${new Date(entitlements.plusExpiresAt).toLocaleDateString()}`
                  : ''
              }`
            : 'Unlock unlimited voice practice calls, 1-tap matched partners with filters, private groups & Pro Host badges.'}
        </Text>
      </View>

      {/* Today's Quota Card */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>📊 Your Daily Voice Quotas</Text>

        <View style={styles.quotaRow}>
          <Text style={[styles.quotaLabel, { color: palette.textSecondary }]}>📞 Voice Calls Today</Text>
          <Text style={[styles.quotaVal, { color: isPlus ? '#F59E0B' : palette.primary }]}>
            {isPlus ? '∞ Unlimited' : `${minsLeft} mins left`}
          </Text>
        </View>

        <View style={styles.quotaRow}>
          <Text style={[styles.quotaLabel, { color: palette.textSecondary }]}>🤝 Speaking Partner Matches</Text>
          <Text style={[styles.quotaVal, { color: isPlus ? '#F59E0B' : palette.textPrimary }]}>
            {isPlus ? '∞ Unlimited + Filters' : `${entitlements?.dailyMatchesRemaining ?? 0} / ${entitlements?.dailyMatchesLimit ?? 2} left`}
          </Text>
        </View>

        <View style={styles.quotaRow}>
          <Text style={[styles.quotaLabel, { color: palette.textSecondary }]}>🎙️ Live Space Hosting</Text>
          <Text style={[styles.quotaVal, { color: isPlus ? '#F59E0B' : palette.textPrimary }]}>
            {isPlus ? '∞ Unlimited + ★ PRO Badge' : `${entitlements?.dailySpacesRemaining ?? 0} / ${entitlements?.dailySpacesLimit ?? 1} left`}
          </Text>
        </View>

        {!isPlus ? (
          <Pressable
            style={[styles.rewardBtn, { backgroundColor: palette.successBg, borderColor: palette.primary }]}
            onPress={handleStartRewardedAd}
            disabled={busy}
          >
            <Text style={[styles.rewardBtnText, { color: palette.primary }]}>
              🎬 Watch Quick Ad → Get +15 Extra Call Minutes
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Your Speaking Level (used by Speaking Partner Match) */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>🗣️ Your Speaking Level</Text>
        <Text style={[styles.smallHint, { color: palette.textSecondary }]}>
          Helps Speaking Partner Match pair you with the right learners.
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

      {/* Perks Breakdown */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>✨ What BhashaQuest Plus Unlocks</Text>
        {[
          ['📞 Unlimited Voice Calls', 'No 20-minute daily cap on 1-on-1 voice practice calls.'],
          ['🤝 Unlimited Partner Matches + Filters', 'Filter 1-tap partners by Native Speaker, Intermediate, or Beginner.'],
          ['🎙️ Unlimited Live Space Hosting', 'Host as many Twitter-style Audio Spaces as you want with a ★ PRO HOST badge.'],
          ['🔒 Private Invite-Only Groups', 'Create private Language Groups accessible only via your invite code.'],
          ['🚫 Ad-Free Experience', 'Zero post-lesson or rewarded ads across all 6 Indian languages.'],
        ].map(([title, desc]) => (
          <View key={title} style={styles.perkItem}>
            <Text style={[styles.perkTitle, { color: palette.textPrimary }]}>{title}</Text>
            <Text style={[styles.perkDesc, { color: palette.textSecondary }]}>{desc}</Text>
          </View>
        ))}
      </View>

      {/* Pricing & CTA */}
      {!isPlus ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: '#F59E0B' }]}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>Choose Your Plan</Text>

          <View style={styles.planRow}>
            <Pressable
              style={[
                styles.planBox,
                {
                  borderColor: selectedPlan === 'monthly' ? '#F59E0B' : palette.border,
                  backgroundColor: selectedPlan === 'monthly' ? 'rgba(245,158,11,0.12)' : palette.surfaceElevated,
                },
              ]}
              onPress={() => setSelectedPlan('monthly')}
            >
              <Text style={[styles.planName, { color: palette.textPrimary }]}>Monthly</Text>
              <Text style={[styles.planPrice, { color: '#F59E0B' }]}>₹99</Text>
              <Text style={[styles.planSub, { color: palette.textSecondary }]}>per month</Text>
            </Pressable>

            <Pressable
              style={[
                styles.planBox,
                {
                  borderColor: selectedPlan === 'yearly' ? '#F59E0B' : palette.border,
                  backgroundColor: selectedPlan === 'yearly' ? 'rgba(245,158,11,0.12)' : palette.surfaceElevated,
                },
              ]}
              onPress={() => setSelectedPlan('yearly')}
            >
              <View style={styles.saveTag}>
                <Text style={styles.saveTagText}>SAVE 41%</Text>
              </View>
              <Text style={[styles.planName, { color: palette.textPrimary }]}>Yearly</Text>
              <Text style={[styles.planPrice, { color: '#F59E0B' }]}>₹699</Text>
              <Text style={[styles.planSub, { color: palette.textSecondary }]}>~₹58/month</Text>
            </Pressable>
          </View>

          <Pressable
            style={[styles.primaryCta, { backgroundColor: '#F59E0B' }]}
            onPress={() => handleActivatePlus('trial')}
            disabled={busy}
          >
            <Text style={styles.primaryCtaText}>
              {busy ? 'Activating...' : 'Start 7-Day Free Trial (Instant Access)'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.secondaryCta, { borderColor: palette.border }]}
            onPress={() => handleActivatePlus(selectedPlan)}
            disabled={busy}
          >
            <Text style={[styles.secondaryCtaText, { color: palette.textPrimary }]}>
              Unlock {selectedPlan === 'monthly' ? '₹99/mo' : '₹699/yr'} Plan (Preview Mode)
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={[styles.secondaryCta, { borderColor: palette.border, marginBottom: 16 }]}
          onPress={handleCancelPlus}
          disabled={busy}
        >
          <Text style={[styles.secondaryCtaText, { color: palette.textSecondary }]}>
            Switch Back to Free Plan (Testing)
          </Text>
        </Pressable>
      )}

      {/* Rewarded Ad Sponsor Modal */}
      <Modal visible={adModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: '#0F172A', borderColor: '#334155' }]}>
            <Text style={styles.adPill}>🎬 REWARDED BONUS</Text>
            <Text style={styles.adTitle}>Unlock +15 Extra Voice Call Minutes</Text>
            <Text style={styles.adBody}>
              Practice Kannada, Telugu, Tamil, Hindi, Malayalam, or Marathi live with friends and speaking partners!
            </Text>
            {adCountdown > 0 ? (
              <View style={styles.countdownBox}>
                <Text style={styles.countdownText}>Reward ready in {adCountdown}s...</Text>
              </View>
            ) : (
              <Pressable
                style={[styles.primaryCta, { backgroundColor: '#22C55E', width: '100%' }]}
                onPress={handleClaimReward}
                disabled={busy}
              >
                <Text style={styles.primaryCtaText}>
                  {busy ? 'Claiming...' : 'Claim +15 Call Minutes 🎉'}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={{ marginTop: 12 }}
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
  heroSub: { color: '#CBD5E1', fontSize: 14, lineHeight: 20 },
  card: { borderRadius: 16, padding: 16, borderWidth: 1, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  smallHint: { fontSize: 12, marginTop: -4 },
  quotaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quotaLabel: { fontSize: 14, fontWeight: '700' },
  quotaVal: { fontSize: 14, fontWeight: '900' },
  rewardBtn: {
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  rewardBtnText: { fontSize: 13, fontWeight: '900' },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  levelChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  levelChipText: { fontSize: 12, fontWeight: '800' },
  perkItem: { gap: 2 },
  perkTitle: { fontSize: 14, fontWeight: '800' },
  perkDesc: { fontSize: 13, lineHeight: 18 },
  planRow: { flexDirection: 'row', gap: 10 },
  planBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2,
    padding: 14,
    alignItems: 'center',
    gap: 2,
    position: 'relative',
  },
  saveTag: {
    position: 'absolute',
    top: -10,
    backgroundColor: '#22C55E',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  saveTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  planName: { fontSize: 14, fontWeight: '800' },
  planPrice: { fontSize: 24, fontWeight: '900' },
  planSub: { fontSize: 12, fontWeight: '600' },
  primaryCta: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryCtaText: { color: '#0F172A', fontSize: 15, fontWeight: '900' },
  secondaryCta: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryCtaText: { fontSize: 13, fontWeight: '800' },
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
  adTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  adBody: { color: '#CBD5E1', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  countdownBox: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
    width: '100%',
    alignItems: 'center',
  },
  countdownText: { color: '#38BDF8', fontSize: 15, fontWeight: '900' },
});
