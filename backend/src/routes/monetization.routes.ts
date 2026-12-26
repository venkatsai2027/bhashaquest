import crypto from 'crypto';
import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { realtimeLimiter } from '../middleware/rateLimiter';
import { AppError } from '../middleware/errorHandler';
import { getShinobiRank } from '../services/shinobiRank.service';
import {
  FREE_DAILY_CALL_MINUTES,
  FREE_DAILY_MATCHES,
  FREE_DAILY_SPACES_HOSTED,
  FREE_MATCH_DURATION_SECONDS,
  MAX_REWARDED_BONUSES_PER_DAY,
  PLUS_MATCH_DURATION_SECONDS,
  REWARDED_BONUS_MINUTES,
  REWARDED_BONUS_SECONDS,
  getUserEntitlements,
} from '../services/plus.service';

export const monetizationRouter = Router();

const VALID_LANGS = new Set(['kn', 'te', 'ta', 'hi', 'ml', 'mr']);
const VALID_LEVELS = new Set(['beginner', 'intermediate', 'native']);
const VALID_FILTERS = new Set(['any', 'beginner', 'intermediate', 'native']);

const LANG_LABELS: Record<string, string> = {
  kn: 'Kannada (ಕನ್ನಡ)',
  te: 'Telugu (తెలుగు)',
  ta: 'Tamil (தமிழ்)',
  hi: 'Hindi (हिन्दी)',
  ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)',
};

function getIceServers() {
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];
}

// Get current user's Plus status, daily quotas, and pricing
monetizationRouter.get('/status', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const entitlements = await getUserEntitlements(userId);
    res.json({
      entitlements,
      pricing: {
        currency: 'INR',
        monthlyDisplay: '₹99/mo',
        yearlyDisplay: '₹699/yr',
        yearlySavings: 'Save 41%',
        trialDays: 7,
      },
      limits: {
        freeDailyCallMinutes: FREE_DAILY_CALL_MINUTES,
        rewardedBonusMinutes: REWARDED_BONUS_MINUTES,
        freeDailyMatches: FREE_DAILY_MATCHES,
        freeMatchDurationMinutes: Math.round(FREE_MATCH_DURATION_SECONDS / 60),
        freeDailySpacesHosted: FREE_DAILY_SPACES_HOSTED,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Update user's self-reported speaking level (used for Speaking Partner Match filters)
monetizationRouter.post('/speaking-level', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const level = String(req.body?.level || '').trim().toLowerCase();
    if (!VALID_LEVELS.has(level)) {
      throw new AppError(400, 'Level must be beginner, intermediate, or native');
    }
    await prisma.user.update({
      where: { id: userId },
      data: { speakingLevel: level },
    });
    const entitlements = await getUserEntitlements(userId);
    res.json({ ok: true, speakingLevel: level, entitlements });
  } catch (err) {
    next(err);
  }
});

// Grant +15 extra daily call minutes after watching a rewarded ad
monetizationRouter.post('/reward-call-minutes', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const entitlements = await getUserEntitlements(userId);

    if (entitlements.isPlus) {
      res.json({
        ok: true,
        addedMinutes: 0,
        message: 'You already have unlimited calling with BhashaQuest Plus!',
        entitlements,
      });
      return;
    }

    if (!entitlements.canClaimRewardedBonus) {
      throw new AppError(
        403,
        `You already claimed ${MAX_REWARDED_BONUSES_PER_DAY} rewarded extensions today. Upgrade to BhashaQuest Plus (₹99/mo) for unlimited calling!`
      );
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        dailyCallBonusSeconds: { increment: REWARDED_BONUS_SECONDS },
      },
    });

    // If the user has an active call right now, extend its expiresAt by +15 mins
    const now = new Date();
    const activeCall = await prisma.voiceCallSession.findFirst({
      where: {
        endedAt: null,
        expiresAt: { gt: now },
        OR: [{ callerId: userId }, { calleeId: userId }],
      },
      orderBy: { startedAt: 'desc' },
    });

    let updatedExpiresAt: string | null = null;
    if (activeCall) {
      const nextExpiry = new Date(activeCall.expiresAt.getTime() + REWARDED_BONUS_SECONDS * 1000);
      await prisma.voiceCallSession.update({
        where: { id: activeCall.id },
        data: { expiresAt: nextExpiry },
      });
      updatedExpiresAt = nextExpiry.toISOString();
    }

    const updated = await getUserEntitlements(userId);
    res.json({
      ok: true,
      addedMinutes: REWARDED_BONUS_MINUTES,
      updatedExpiresAt,
      message: `+${REWARDED_BONUS_MINUTES} extra voice call minutes unlocked!`,
      entitlements: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Activate BhashaQuest Plus (7-day trial, or Google Play Billing / RevenueCat verified purchase)
monetizationRouter.post('/plus/activate', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const plan = String(req.body?.plan || 'trial').trim().toLowerCase();
    const validPlans = new Set(['trial', 'monthly', 'yearly']);
    const safePlan = validPlans.has(plan) ? plan : 'trial';

    const now = new Date();
    const days = safePlan === 'yearly' ? 365 : safePlan === 'monthly' ? 30 : 7;
    const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: userId },
      data: {
        isPlus: true,
        plusPlan: safePlan,
        plusExpiresAt: expiresAt,
      },
    });

    const entitlements = await getUserEntitlements(userId);
    res.json({
      ok: true,
      message:
        safePlan === 'trial'
          ? 'Welcome to BhashaQuest Plus! Your 7-day free trial is active.'
          : `BhashaQuest Plus (${safePlan}) activated!`,
      entitlements,
    });
  } catch (err) {
    next(err);
  }
});

// Switch back to Free plan (useful for managing trial / testing)
monetizationRouter.post('/plus/cancel', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    await prisma.user.update({
      where: { id: userId },
      data: {
        isPlus: false,
        plusPlan: null,
        plusExpiresAt: null,
      },
    });
    const entitlements = await getUserEntitlements(userId);
    res.json({ ok: true, entitlements });
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 1-TAP SPEAKING PARTNER MATCHMAKING
// =========================================================================

monetizationRouter.post('/match/join', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const rawLang = String(req.body?.languageCode || 'kn').trim().toLowerCase();
    const rawFilter = String(req.body?.preferredLevel || 'any').trim().toLowerCase();

    const languageCode = VALID_LANGS.has(rawLang) ? rawLang : 'kn';
    const preferredLevel = VALID_FILTERS.has(rawFilter) ? rawFilter : 'any';

    const entitlements = await getUserEntitlements(userId);

    if (preferredLevel !== 'any' && !entitlements.canUseMatchFilters) {
      res.status(403).json({
        error: 'Partner level & native-speaker filters are a BhashaQuest Plus perk (₹99/mo).',
        code: 'PLUS_REQUIRED',
      });
      return;
    }

    if (!entitlements.isPlus && (entitlements.dailyMatchesRemaining ?? 0) <= 0) {
      res.status(403).json({
        error: `You used all ${FREE_DAILY_MATCHES} free Speaking Partner matches today. Upgrade to BhashaQuest Plus (₹99/mo) for unlimited matches!`,
        code: 'MATCH_LIMIT_REACHED',
      });
      return;
    }

    if (!entitlements.isPlus && entitlements.dailyCallRemainingSeconds < 30) {
      res.status(403).json({
        error: `Your ${FREE_DAILY_CALL_MINUTES}-minute daily free voice cap is used up. Watch a quick rewarded ad for +${REWARDED_BONUS_MINUTES} mins or upgrade to Plus!`,
        code: 'CALL_LIMIT_REACHED',
      });
      return;
    }

    const now = new Date();
    const freshCutoff = new Date(now.getTime() - 45 * 1000);

    // Cancel any stale waiting tickets for this user first
    await prisma.voiceMatchTicket.updateMany({
      where: { userId, status: 'WAITING' },
      data: { status: 'CANCELLED' },
    });

    // Find a compatible waiting partner in the same language
    const candidates = await prisma.voiceMatchTicket.findMany({
      where: {
        status: 'WAITING',
        languageCode,
        userId: { not: userId },
        updatedAt: { gte: freshCutoff },
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            displayName: true,
            nativeLanguage: true,
            avatarKey: true,
            avatarUrl: true,
            xp: true,
            isPlus: true,
            plusExpiresAt: true,
            speakingLevel: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 15,
    });

    const myLevel = entitlements.speakingLevel || 'beginner';
    const matchedTicket = candidates.find((c: (typeof candidates)[number]) => {
      const theirLevel = c.userLevel || c.user.speakingLevel || 'beginner';
      const matchesMyFilter = preferredLevel === 'any' || theirLevel === preferredLevel;
      const matchesTheirFilter = c.preferredLevel === 'any' || myLevel === c.preferredLevel;
      return matchesMyFilter && matchesTheirFilter;
    });

    if (matchedTicket) {
      const partner = matchedTicket.user;
      const partnerPlus = Boolean(
        partner.isPlus && (!partner.plusExpiresAt || partner.plusExpiresAt > now)
      );
      const bothPlus = entitlements.isPlus && partnerPlus;
      const sessionSeconds = bothPlus
        ? PLUS_MATCH_DURATION_SECONDS
        : Math.min(
            entitlements.isPlus ? PLUS_MATCH_DURATION_SECONDS : entitlements.dailyCallRemainingSeconds,
            FREE_MATCH_DURATION_SECONDS
          );
      const safeDuration = Math.max(60, sessionSeconds);
      const expiresAt = new Date(now.getTime() + safeDuration * 1000);
      const roomToken = `bqmatch_${crypto.randomBytes(16).toString('hex')}`;

      const session = await prisma.voiceCallSession.create({
        data: {
          callerId: userId,
          calleeId: partner.id,
          roomToken,
          expiresAt,
        },
      });

      // Mark partner's ticket as MATCHED and create a MATCHED record for caller
      await prisma.$transaction([
        prisma.voiceMatchTicket.update({
          where: { id: matchedTicket.id },
          data: {
            status: 'MATCHED',
            matchedUserId: userId,
            callSessionId: session.id,
          },
        }),
        prisma.voiceMatchTicket.create({
          data: {
            userId,
            languageCode,
            userLevel: myLevel,
            preferredLevel,
            status: 'MATCHED',
            matchedUserId: partner.id,
            callSessionId: session.id,
          },
        }),
        ...(!entitlements.isPlus
          ? [
              prisma.user.update({
                where: { id: userId },
                data: { dailyMatchesUsed: { increment: 1 } },
              }),
            ]
          : []),
        ...(!partnerPlus
          ? [
              prisma.user.update({
                where: { id: partner.id },
                data: { dailyMatchesUsed: { increment: 1 } },
              }),
            ]
          : []),
      ]);

      const rank = getShinobiRank(partner.xp);
      res.json({
        matched: true,
        call: {
          callId: session.id,
          username: partner.username,
          displayName: partner.displayName,
          nativeLanguage: partner.nativeLanguage,
          avatarKey: partner.avatarKey,
          avatarUrl: partner.avatarUrl,
          rankColor: rank.colorHex,
          isCaller: true,
          expiresAt: session.expiresAt.toISOString(),
          iceServers: getIceServers(),
          isMatchCall: true,
          matchLanguage: LANG_LABELS[languageCode] || languageCode,
          isPlus: entitlements.isPlus,
        },
      });
      return;
    }

    // No partner waiting yet — enqueue this user
    const ticket = await prisma.voiceMatchTicket.create({
      data: {
        userId,
        languageCode,
        userLevel: myLevel,
        preferredLevel,
        status: 'WAITING',
      },
    });

    const waitingCount = await prisma.voiceMatchTicket.count({
      where: {
        status: 'WAITING',
        languageCode,
        updatedAt: { gte: freshCutoff },
      },
    });

    res.json({
      matched: false,
      ticketId: ticket.id,
      languageCode,
      languageLabel: LANG_LABELS[languageCode] || languageCode,
      waitingCount,
    });
  } catch (err) {
    next(err);
  }
});

monetizationRouter.get('/match/status/:ticketId', requireAuth, realtimeLimiter, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const ticketId = String(req.params.ticketId);

    const ticket = await prisma.voiceMatchTicket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket || ticket.userId !== userId) {
      throw new AppError(404, 'Match ticket not found');
    }

    if (ticket.status === 'WAITING') {
      // Heartbeat so we stay fresh in the queue
      await prisma.voiceMatchTicket.update({
        where: { id: ticket.id },
        data: { updatedAt: new Date() },
      });
      res.json({ status: 'WAITING', matched: false });
      return;
    }

    if (ticket.status === 'MATCHED' && ticket.callSessionId && ticket.matchedUserId) {
      const [session, partner, me] = await Promise.all([
        prisma.voiceCallSession.findUnique({ where: { id: ticket.callSessionId } }),
        prisma.user.findUnique({
          where: { id: ticket.matchedUserId },
          select: {
            username: true,
            displayName: true,
            nativeLanguage: true,
            avatarKey: true,
            avatarUrl: true,
            xp: true,
          },
        }),
        prisma.user.findUnique({
          where: { id: userId },
          select: { isPlus: true, plusExpiresAt: true },
        }),
      ]);

      if (!session || !partner) {
        res.json({ status: 'CANCELLED', matched: false });
        return;
      }

      const now = new Date();
      const myPlus = Boolean(me?.isPlus && (!me.plusExpiresAt || me.plusExpiresAt > now));
      const rank = getShinobiRank(partner.xp);

      res.json({
        status: 'MATCHED',
        matched: true,
        call: {
          callId: session.id,
          username: partner.username,
          displayName: partner.displayName,
          nativeLanguage: partner.nativeLanguage,
          avatarKey: partner.avatarKey,
          avatarUrl: partner.avatarUrl,
          rankColor: rank.colorHex,
          isCaller: session.callerId === userId,
          expiresAt: session.expiresAt.toISOString(),
          iceServers: getIceServers(),
          isMatchCall: true,
          matchLanguage: LANG_LABELS[ticket.languageCode] || ticket.languageCode,
          isPlus: myPlus,
        },
      });
      return;
    }

    res.json({ status: ticket.status, matched: false });
  } catch (err) {
    next(err);
  }
});

monetizationRouter.post('/match/cancel', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    await prisma.voiceMatchTicket.updateMany({
      where: { userId, status: 'WAITING' },
      data: { status: 'CANCELLED' },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
