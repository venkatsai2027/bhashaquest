import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { updateProfileSchema, updateSettingsSchema } from '../validators/schemas';
import { syncUserHearts } from '../services/gamification.service';
import { getShinobiRank, SHINOBI_RANKS } from '../services/shinobiRank.service';

export const progressRouter = Router();

function isTodayUtc(d: Date | null): boolean {
  if (!d) return false;
  const now = new Date();
  return (
    d.getUTCFullYear() === now.getUTCFullYear() &&
    d.getUTCMonth() === now.getUTCMonth() &&
    d.getUTCDate() === now.getUTCDate()
  );
}

progressRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await syncUserHearts(req.user!.sub);
    const completedCount = await prisma.lessonProgress.count({
      where: { userId: user.id, completed: true },
    });

    const dailyXpEarned = isTodayUtc(user.dailyXpDate) ? user.dailyXpEarned : 0;
    const xpBoostActive = Boolean(user.xpBoostUntil && user.xpBoostUntil > new Date());
    const shinobiRank = getShinobiRank(user.xp);

    res.json({
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      bio: user.bio,
      nativeLanguage: user.nativeLanguage,
      avatarKey: user.avatarKey,
      avatarUrl: user.avatarUrl,
      favoriteSongTitle: user.favoriteSongTitle,
      favoriteSongArtist: user.favoriteSongArtist,
      favoriteSongUrl: user.favoriteSongUrl,
      activeLanguageCode: user.activeLanguageCode,
      xp: user.xp,
      gems: user.gems,
      streakFreezes: user.streakFreezes,
      xpBoostActive,
      dailyXpGoal: user.dailyXpGoal,
      dailyXpEarned,
      soundEnabled: user.soundEnabled,
      hapticsEnabled: user.hapticsEnabled,
      hearts: user.hearts,
      maxHearts: user.maxHearts,
      currentStreak: user.currentStreak,
      longestStreak: user.longestStreak,
      completedLessons: completedCount,
      shinobiRank,
    });
  } catch (err) {
    next(err);
  }
});

progressRouter.patch(
  '/profile',
  requireAuth,
  validateBody(updateProfileSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.user.update({
        where: { id: req.user!.sub },
        data: {
          ...(req.body.displayName !== undefined ? { displayName: req.body.displayName } : {}),
          ...(req.body.bio !== undefined ? { bio: req.body.bio || null } : {}),
          ...(req.body.nativeLanguage !== undefined ? { nativeLanguage: req.body.nativeLanguage || null } : {}),
          ...(req.body.avatarKey !== undefined ? { avatarKey: req.body.avatarKey } : {}),
          ...(req.body.avatarUrl !== undefined ? { avatarUrl: req.body.avatarUrl || null } : {}),
          ...(req.body.favoriteSongTitle !== undefined
            ? { favoriteSongTitle: req.body.favoriteSongTitle || null }
            : {}),
          ...(req.body.favoriteSongArtist !== undefined
            ? { favoriteSongArtist: req.body.favoriteSongArtist || null }
            : {}),
          ...(req.body.favoriteSongUrl !== undefined
            ? { favoriteSongUrl: req.body.favoriteSongUrl || null }
            : {}),
        },
        select: {
          displayName: true,
          bio: true,
          nativeLanguage: true,
          avatarKey: true,
          avatarUrl: true,
          favoriteSongTitle: true,
          favoriteSongArtist: true,
          favoriteSongUrl: true,
        },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

progressRouter.patch(
  '/settings',
  requireAuth,
  validateBody(updateSettingsSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.user.update({
        where: { id: req.user!.sub },
        data: {
          ...(req.body.displayName !== undefined ? { displayName: req.body.displayName } : {}),
          ...(req.body.dailyXpGoal !== undefined ? { dailyXpGoal: req.body.dailyXpGoal } : {}),
          ...(req.body.soundEnabled !== undefined ? { soundEnabled: req.body.soundEnabled } : {}),
          ...(req.body.hapticsEnabled !== undefined ? { hapticsEnabled: req.body.hapticsEnabled } : {}),
        },
        select: {
          displayName: true,
          dailyXpGoal: true,
          soundEnabled: true,
          hapticsEnabled: true,
        },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

progressRouter.get('/achievements', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
    const [completedLessons, perfectLessons] = await Promise.all([
      prisma.lessonProgress.count({ where: { userId: user.id, completed: true } }),
      prisma.lessonProgress.count({
        where: { userId: user.id, completed: true, bestAccuracy: 100 },
      }),
    ]);

    const achievements = [
      {
        id: 'first-step',
        title: 'Namaskāra!',
        description: 'Complete your first language lesson',
        icon: '🌱',
        current: Math.min(completedLessons, 1),
        target: 1,
        unlocked: completedLessons >= 1,
      },
      {
        id: 'scholar',
        title: 'Genin Graduate',
        description: 'Complete 5 lessons on your path',
        icon: '🍃',
        current: Math.min(completedLessons, 5),
        target: 5,
        unlocked: completedLessons >= 5,
      },
      {
        id: 'wildfire',
        title: 'Will of Fire Streak',
        description: 'Reach a 3-day learning streak',
        icon: '🔥',
        current: Math.min(user.longestStreak, 3),
        target: 3,
        unlocked: user.longestStreak >= 3,
      },
      {
        id: 'xp-hunter',
        title: 'Chunin Challenger',
        description: 'Earn 300 total XP to reach Chunin rank',
        icon: '⚔️',
        current: Math.min(user.xp, 300),
        target: 300,
        unlocked: user.xp >= 300,
      },
      {
        id: 'perfectionist',
        title: 'Precision Shinobi',
        description: 'Finish 2 lessons with 100% accuracy',
        icon: '🎯',
        current: Math.min(perfectLessons, 2),
        target: 2,
        unlocked: perfectLessons >= 2,
      },
      {
        id: 'gem-collector',
        title: 'Gem Collector',
        description: 'Hold 100 or more Gems',
        icon: '💎',
        current: Math.min(user.gems, 100),
        target: 100,
        unlocked: user.gems >= 100,
      },
    ];

    res.json({ achievements });
  } catch (err) {
    next(err);
  }
});

progressRouter.get('/quests', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const lessonsCompletedToday = await prisma.lessonProgress.count({
      where: {
        userId: user.id,
        completed: true,
        completedAt: { gte: todayStart },
      },
    });

    const perfectLessonsToday = await prisma.lessonProgress.count({
      where: {
        userId: user.id,
        completed: true,
        bestAccuracy: 100,
        completedAt: { gte: todayStart },
      },
    });

    const dailyXp = isTodayUtc(user.dailyXpDate) ? user.dailyXpEarned : 0;

    res.json({
      quests: [
        {
          id: 'daily-xp',
          title: `Earn ${user.dailyXpGoal} XP today`,
          icon: '⚡',
          current: Math.min(dailyXp, user.dailyXpGoal),
          target: user.dailyXpGoal,
          rewardGems: 15,
          completed: dailyXp >= user.dailyXpGoal,
        },
        {
          id: 'daily-lesson',
          title: 'Complete 2 language lessons',
          icon: '📘',
          current: Math.min(lessonsCompletedToday, 2),
          target: 2,
          rewardGems: 20,
          completed: lessonsCompletedToday >= 2,
        },
        {
          id: 'daily-perfect',
          title: 'Score 100% on a lesson',
          icon: '🎯',
          current: Math.min(perfectLessonsToday, 1),
          target: 1,
          rewardGems: 25,
          completed: perfectLessonsToday >= 1,
        },
      ],
    });
  } catch (err) {
    next(err);
  }
});

progressRouter.get('/leaderboard', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const [me, connections] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } }),
      prisma.friendship.findMany({
        where: {
          status: 'ACCEPTED',
          OR: [{ followerId: userId }, { followingId: userId }],
        },
        select: { followerId: true, followingId: true },
      }),
    ]);

    const friendIdSet = new Set<string>([userId]);
    for (const c of connections) {
      friendIdSet.add(c.followerId);
      friendIdSet.add(c.followingId);
    }

    const friendsOnly = await prisma.user.findMany({
      where: { id: { in: Array.from(friendIdSet) } },
      orderBy: { xp: 'desc' },
      take: 50,
      select: {
        id: true,
        username: true,
        displayName: true,
        nativeLanguage: true,
        avatarKey: true,
        avatarUrl: true,
        xp: true,
        currentStreak: true,
      },
    });

    const myRank = getShinobiRank(me.xp);

    res.json({
      leagueName: `Friends Shinobi Ranks • ${myRank.badge} ${myRank.name}`,
      myRank,
      rankTiers: SHINOBI_RANKS,
      friendsOnly: true,
      leaderboard: friendsOnly.map((u, idx) => ({
        rank: idx + 1,
        username: u.username,
        displayName: u.displayName,
        nativeLanguage: u.nativeLanguage,
        avatarKey: u.avatarKey,
        avatarUrl: u.avatarUrl,
        xp: u.xp,
        currentStreak: u.currentStreak,
        shinobiRank: getShinobiRank(u.xp),
        isCurrentUser: u.id === userId,
      })),
    });
  } catch (err) {
    next(err);
  }
});

progressRouter.post('/push-token', requireAuth, async (req, res, next) => {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken || rawToken.length > 256) {
      res.status(400).json({ error: 'Invalid push token' });
      return;
    }

    await prisma.user.update({
      where: { id: req.user!.sub },
      data: { expoPushToken: rawToken },
    });

    res.json({ saved: true });
  } catch (err) {
    next(err);
  }
});
