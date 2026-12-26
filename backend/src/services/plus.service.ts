import { prisma } from '../config/prisma';

export const FREE_DAILY_CALL_MINUTES = 20;
export const FREE_DAILY_CALL_SECONDS = FREE_DAILY_CALL_MINUTES * 60;
export const REWARDED_BONUS_MINUTES = 15;
export const REWARDED_BONUS_SECONDS = REWARDED_BONUS_MINUTES * 60;
export const MAX_REWARDED_BONUSES_PER_DAY = 3;
export const FREE_DAILY_MATCHES = 2;
export const FREE_MATCH_DURATION_SECONDS = 5 * 60; // 5 mins for free speaking partner match
export const PLUS_MATCH_DURATION_SECONDS = 60 * 60; // 60 mins per session for Plus
export const FREE_DAILY_SPACES_HOSTED = 1;
export const PLUS_CALL_SESSION_SECONDS = 4 * 60 * 60; // 4 hours per session ceiling

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function isUserPlusActive(user: {
  isPlus: boolean;
  plusExpiresAt?: Date | null;
}, now: Date = new Date()): boolean {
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
  dailyCallLimitMinutes: number | null; // null = unlimited
  dailyCallBonusMinutes: number;
  dailyCallUsedSeconds: number;
  dailyCallRemainingSeconds: number;
  canClaimRewardedBonus: boolean;
  dailyMatchesLimit: number | null; // null = unlimited
  dailyMatchesUsed: number;
  dailyMatchesRemaining: number | null;
  dailySpacesLimit: number | null; // null = unlimited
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
      dailyMatchesUsed: true,
      dailySpacesHosted: true,
      usageResetDate: true,
    },
  });

  if (!user) {
    throw new Error('User not found');
  }

  // Reset daily counters if usageResetDate is from a previous UTC day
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
        ...(expiredPlus
          ? {
              isPlus: false,
              plusPlan: null,
            }
          : {}),
      },
      select: {
        id: true,
        isPlus: true,
        plusPlan: true,
        plusExpiresAt: true,
        speakingLevel: true,
        dailyCallBonusSeconds: true,
        dailyMatchesUsed: true,
        dailySpacesHosted: true,
        usageResetDate: true,
      },
    });
  }

  const plusActive = isUserPlusActive(user, now);
  const usedSeconds = await getDailyVoiceUsedSeconds(userId, now);
  const totalFreeSeconds = FREE_DAILY_CALL_SECONDS + user.dailyCallBonusSeconds;
  const remainingCallSeconds = plusActive
    ? PLUS_CALL_SESSION_SECONDS
    : Math.max(0, totalFreeSeconds - usedSeconds);

  const bonusCountToday = Math.floor(user.dailyCallBonusSeconds / REWARDED_BONUS_SECONDS);

  return {
    isPlus: plusActive,
    plusPlan: plusActive ? user.plusPlan || 'monthly' : null,
    plusExpiresAt: plusActive && user.plusExpiresAt ? user.plusExpiresAt.toISOString() : null,
    speakingLevel: user.speakingLevel || 'beginner',
    dailyCallLimitMinutes: plusActive ? null : Math.round(totalFreeSeconds / 60),
    dailyCallBonusMinutes: Math.round(user.dailyCallBonusSeconds / 60),
    dailyCallUsedSeconds: usedSeconds,
    dailyCallRemainingSeconds: remainingCallSeconds,
    canClaimRewardedBonus: !plusActive && bonusCountToday < MAX_REWARDED_BONUSES_PER_DAY,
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
