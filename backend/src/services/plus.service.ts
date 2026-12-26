import { prisma } from '../db/prisma';

export const FREE_DAILY_CALL_MINUTES = 5;
export const FREE_DAILY_CALL_SECONDS = FREE_DAILY_CALL_MINUTES * 60;
export const REWARDED_BONUS_MINUTES = 5;
export const REWARDED_BONUS_SECONDS = REWARDED_BONUS_MINUTES * 60;
export const FREE_DAILY_MATCHES = 2;
export const FREE_MATCH_DURATION_SECONDS = 5 * 60;
export const PLUS_MATCH_DURATION_SECONDS = 24 * 60 * 60;
export const FREE_DAILY_SPACES_HOSTED = 1;
export const PLUS_CALL_SESSION_SECONDS = 24 * 60 * 60;

export const TALKTIME_PACKS = [
  { id: 'pack_5m', label: '+5 Extra Minutes', minutes: 5, seconds: 5 * 60, priceInr: 15, badge: 'Quick Top-Up' },
  { id: 'pack_15m', label: '+15 Extra Minutes', minutes: 15, seconds: 15 * 60, priceInr: 39, badge: 'Popular' },
  { id: 'pack_60m', label: '+60 Extra Minutes', minutes: 60, seconds: 60 * 60, priceInr: 99, badge: 'Best Value' },
] as const;

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function isUserPlusActive(
  user: { isPlus: boolean; plusExpiresAt?: Date | null },
  now: Date = new Date()
): boolean {
  if (!user.isPlus) return false;
  if (!user.plusExpiresAt) return true;
  return user.plusExpiresAt > now;
}

export async function getDailyVoiceUsedSeconds(userId: string, now: Date = new Date()): Promise<number> {
  const dayStart = startOfUtcDay(now);
  const sessions = await prisma.voiceCallSession.findMany({
    where: {
      startedAt: { gte: dayStart },
      OR: [{ callerId: userId }, { calleeId: userId }],
    },
    select: { durationSeconds: true, startedAt: true, endedAt: true, expiresAt: true },
  });

  let used = 0;
  for (const s of sessions) {
    if (s.endedAt) {
      used += Math.max(0, s.durationSeconds);
    } else if (s.expiresAt > now) {
      used += Math.max(0, Math.floor((now.getTime() - s.startedAt.getTime()) / 1000));
    } else {
      used += Math.max(0, Math.floor((s.expiresAt.getTime() - s.startedAt.getTime()) / 1000));
    }
  }
  return used;
}

export interface UserEntitlements {
  isPlus: boolean;
  plusPlan: string | null;
  plusExpiresAt: string | null;
  speakingLevel: string;
  dailyCallLimitMinutes: number | null;
  dailyCallBonusMinutes: number;
  paidCallWalletMinutes: number;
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

export async function getUserEntitlements(userId: string): Promise<UserEntitlements> {
  const now = new Date();
  const dayStart = startOfUtcDay(now);

  let user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      isPlus: true,
      plusPlan: true,
      plusExpiresAt: true,
      speakingLevel: true,
      dailyCallBonusSeconds: true,
      paidCallSecondsBalance: true,
      dailyMatchesUsed: true,
      dailySpacesHosted: true,
      usageResetDate: true,
    },
  });

  if (!user) throw new Error('User not found');

  const needsReset = !user.usageResetDate || user.usageResetDate < dayStart;
  const expiredPlus = Boolean(user.isPlus && user.plusExpiresAt && user.plusExpiresAt <= now);

  if (needsReset || expiredPlus) {
    user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(needsReset
          ? {
              dailyCallBonusSeconds: 0,
              dailyMatchesUsed: 0,
              dailySpacesHosted: 0,
              usageResetDate: now,
            }
          : {}),
        ...(expiredPlus ? { isPlus: false, plusPlan: null } : {}),
      },
      select: {
        id: true,
        isPlus: true,
        plusPlan: true,
        plusExpiresAt: true,
        speakingLevel: true,
        dailyCallBonusSeconds: true,
        paidCallSecondsBalance: true,
        dailyMatchesUsed: true,
        dailySpacesHosted: true,
        usageResetDate: true,
      },
    });
  }

  const plusActive = isUserPlusActive(user, now) || user.paidCallSecondsBalance > 0;
  const usedSeconds = await getDailyVoiceUsedSeconds(userId, now);
  const totalAvailableSeconds =
    FREE_DAILY_CALL_SECONDS + user.dailyCallBonusSeconds + user.paidCallSecondsBalance;
  const remainingCallSeconds = plusActive
    ? PLUS_CALL_SESSION_SECONDS
    : Math.max(0, totalAvailableSeconds - usedSeconds);

  return {
    isPlus: plusActive,
    plusPlan: plusActive ? user.plusPlan || 'wallet_pro' : null,
    plusExpiresAt: plusActive && user.plusExpiresAt ? user.plusExpiresAt.toISOString() : null,
    speakingLevel: user.speakingLevel || 'beginner',
    dailyCallLimitMinutes: plusActive ? null : Math.round(totalAvailableSeconds / 60),
    dailyCallBonusMinutes: Math.round(user.dailyCallBonusSeconds / 60),
    paidCallWalletMinutes: Math.round(user.paidCallSecondsBalance / 60),
    dailyCallUsedSeconds: usedSeconds,
    dailyCallRemainingSeconds: remainingCallSeconds,
    // No daily cap per user on rewarded +5 min ads
    canClaimRewardedBonus: true,
    dailyMatchesLimit: plusActive ? null : FREE_DAILY_MATCHES,
    dailyMatchesUsed: user.dailyMatchesUsed,
    dailyMatchesRemaining: plusActive ? null : Math.max(0, FREE_DAILY_MATCHES - user.dailyMatchesUsed),
    dailySpacesLimit: plusActive ? null : FREE_DAILY_SPACES_HOSTED,
    dailySpacesHosted: user.dailySpacesHosted,
    dailySpacesRemaining: plusActive ? null : Math.max(0, FREE_DAILY_SPACES_HOSTED - user.dailySpacesHosted),
    canCreatePrivateGroups: plusActive,
    canUseMatchFilters: plusActive,
    hasProHostBadge: plusActive,
  };
}
