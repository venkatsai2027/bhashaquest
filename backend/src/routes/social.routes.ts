import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { followFriendSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import { getShinobiRank } from '../services/shinobiRank.service';
import { sendExpoPush } from '../services/push.service';

export const socialRouter = Router();

// Instagram-style live dynamic user search by partial username or display name
socialRouter.get('/search', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const rawQ = String(req.query.q ?? '').trim().replace(/^@/, '');
    if (rawQ.length < 1) {
      res.json({ users: [] });
      return;
    }

    const [matches, myFollows] = await Promise.all([
      prisma.user.findMany({
        where: {
          id: { not: userId },
          OR: [
            { username: { contains: rawQ, mode: 'insensitive' } },
            { displayName: { contains: rawQ, mode: 'insensitive' } },
          ],
        },
        orderBy: { xp: 'desc' },
        take: 15,
        select: {
          id: true,
          username: true,
          displayName: true,
          nativeLanguage: true,
          bio: true,
          avatarKey: true,
          avatarUrl: true,
          xp: true,
          currentStreak: true,
        },
      }),
      prisma.friendship.findMany({
        where: { followerId: userId },
        select: { followingId: true },
      }),
    ]);

    const followingSet = new Set(myFollows.map((f) => f.followingId));

    res.json({
      users: matches.map((u) => ({
        username: u.username,
        displayName: u.displayName,
        nativeLanguage: u.nativeLanguage,
        bio: u.bio,
        avatarKey: u.avatarKey,
        avatarUrl: u.avatarUrl,
        xp: u.xp,
        currentStreak: u.currentStreak,
        isFollowing: followingSet.has(u.id),
        shinobiRank: getShinobiRank(u.xp),
      })),
    });
  } catch (err) {
    next(err);
  }
});

socialRouter.get('/friends', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;

    const [followingRows, followersCount] = await Promise.all([
      prisma.friendship.findMany({
        where: { followerId: userId },
        include: {
          following: {
            select: {
              id: true,
              username: true,
              displayName: true,
              nativeLanguage: true,
              bio: true,
              avatarKey: true,
              avatarUrl: true,
              favoriteSongTitle: true,
              favoriteSongArtist: true,
              xp: true,
              currentStreak: true,
              activeLanguageCode: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.friendship.count({ where: { followingId: userId } }),
    ]);

    const friendIds = followingRows.map((r) => r.following.id);

    const recentProgress =
      friendIds.length > 0
        ? await prisma.lessonProgress.findMany({
            where: { userId: { in: friendIds }, completed: true },
            orderBy: { completedAt: 'desc' },
            take: 15,
            include: {
              user: { select: { username: true, displayName: true } },
              lesson: { select: { title: true } },
            },
          })
        : [];

    res.json({
      followersCount,
      following: followingRows.map((r) => ({
        username: r.following.username,
        displayName: r.following.displayName,
        nativeLanguage: r.following.nativeLanguage,
        bio: r.following.bio,
        avatarKey: r.following.avatarKey,
        avatarUrl: r.following.avatarUrl,
        favoriteSongTitle: r.following.favoriteSongTitle,
        favoriteSongArtist: r.following.favoriteSongArtist,
        xp: r.following.xp,
        currentStreak: r.following.currentStreak,
        activeLanguageCode: r.following.activeLanguageCode,
        shinobiRank: getShinobiRank(r.following.xp),
      })),
      feed: recentProgress.map((p) => ({
        id: p.id,
        username: p.user.username,
        displayName: p.user.displayName,
        message: `Completed "${p.lesson.title}" (${p.bestAccuracy}%)`,
        completedAt: p.completedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

socialRouter.post(
  '/follow',
  requireAuth,
  validateBody(followFriendSchema),
  async (req, res, next) => {
    try {
      const target = await prisma.user.findUnique({
        where: { username: req.body.username },
        select: { id: true, username: true, displayName: true, expoPushToken: true },
      });

      if (!target) {
        throw new AppError(404, `No learner found with username "${req.body.username}"`);
      }
      if (target.id === req.user!.sub) {
        throw new AppError(400, 'You cannot follow yourself');
      }

      await prisma.friendship.upsert({
        where: {
          followerId_followingId: { followerId: req.user!.sub, followingId: target.id },
        },
        update: {},
        create: {
          followerId: req.user!.sub,
          followingId: target.id,
        },
      });

      const me = await prisma.user.findUnique({
        where: { id: req.user!.sub },
        select: { username: true, displayName: true },
      });
      void sendExpoPush({
        to: target.expoPushToken,
        title: '🎉 New Shinobi Friend!',
        body: `${me?.displayName || 'A learner'} (@${me?.username || ''}) started following you on BhashaQuest.`,
        channelId: 'social',
        priority: 'default',
        data: { screen: 'Friends' },
      });

      res.status(201).json({
        message: `Now following ${target.displayName} (@${target.username})`,
      });
    } catch (err) {
      next(err);
    }
  }
);

socialRouter.delete('/follow/:username', requireAuth, async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { username: String(req.params.username) },
      select: { id: true },
    });
    if (target) {
      await prisma.friendship.deleteMany({
        where: { followerId: req.user!.sub, followingId: target.id },
      });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
