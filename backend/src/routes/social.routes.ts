import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { followFriendSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import { getShinobiRank } from '../services/shinobiRank.service';
import { sendExpoPush } from '../services/push.service';
import { createAppNotification } from './notifications.routes';

export const socialRouter = Router();

// Live dynamic user search with Facebook-style friendship status
socialRouter.get('/search', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const rawQ = String(req.query.q ?? '').trim().replace(/^@/, '');
    if (rawQ.length < 1) {
      res.json({ users: [] });
      return;
    }

    const [matches, relations] = await Promise.all([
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
        where: {
          OR: [{ followerId: userId }, { followingId: userId }],
        },
        select: { followerId: true, followingId: true, status: true },
      }),
    ]);

    const statusByUser = new Map<string, 'ACCEPTED' | 'PENDING_SENT' | 'PENDING_RECEIVED'>();
    for (const r of relations) {
      const otherId = r.followerId === userId ? r.followingId : r.followerId;
      if (r.status === 'ACCEPTED') {
        statusByUser.set(otherId, 'ACCEPTED');
      } else if (r.status === 'PENDING' && statusByUser.get(otherId) !== 'ACCEPTED') {
        statusByUser.set(
          otherId,
          r.followerId === userId ? 'PENDING_SENT' : 'PENDING_RECEIVED'
        );
      }
    }

    res.json({
      users: matches.map((u) => {
        const friendStatus = statusByUser.get(u.id) || 'NONE';
        return {
          username: u.username,
          displayName: u.displayName,
          nativeLanguage: u.nativeLanguage,
          bio: u.bio,
          avatarKey: u.avatarKey,
          avatarUrl: u.avatarUrl,
          xp: u.xp,
          currentStreak: u.currentStreak,
          friendStatus,
          isFollowing: friendStatus === 'ACCEPTED',
          shinobiRank: getShinobiRank(u.xp),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

socialRouter.get('/friends', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;

    const userSelect = {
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
    };

    const allRelations = await prisma.friendship.findMany({
      where: {
        OR: [{ followerId: userId }, { followingId: userId }],
      },
      include: {
        follower: { select: userSelect },
        following: { select: userSelect },
      },
      orderBy: { createdAt: 'desc' },
    });

    const acceptedMap = new Map<string, typeof allRelations[number]['follower']>();
    const incomingRequests: Array<typeof allRelations[number]['follower']> = [];
    const sentRequests: Array<typeof allRelations[number]['following']> = [];

    for (const rel of allRelations) {
      if (rel.status === 'ACCEPTED') {
        const other = rel.followerId === userId ? rel.following : rel.follower;
        if (!acceptedMap.has(other.id)) {
          acceptedMap.set(other.id, other);
        }
      } else if (rel.status === 'PENDING') {
        if (rel.followingId === userId && !acceptedMap.has(rel.follower.id)) {
          incomingRequests.push(rel.follower);
        } else if (rel.followerId === userId && !acceptedMap.has(rel.following.id)) {
          sentRequests.push(rel.following);
        }
      }
    }

    const acceptedUsers = Array.from(acceptedMap.values());
    const friendIds = acceptedUsers.map((u) => u.id);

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

    const serialize = (u: typeof allRelations[number]['follower']) => ({
      username: u.username,
      displayName: u.displayName,
      nativeLanguage: u.nativeLanguage,
      bio: u.bio,
      avatarKey: u.avatarKey,
      avatarUrl: u.avatarUrl,
      favoriteSongTitle: u.favoriteSongTitle,
      favoriteSongArtist: u.favoriteSongArtist,
      xp: u.xp,
      currentStreak: u.currentStreak,
      activeLanguageCode: u.activeLanguageCode,
      shinobiRank: getShinobiRank(u.xp),
    });

    const friendsList = acceptedUsers.map(serialize);

    res.json({
      followersCount: friendsList.length,
      following: friendsList,
      friends: friendsList,
      incomingRequests: incomingRequests.map(serialize),
      sentRequests: sentRequests.map(serialize),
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

// Send a Facebook-style Friend Request (auto-accepts if they already requested you)
async function handleSendRequest(userId: string, username: string) {
  const target = await prisma.user.findUnique({
    where: { username },
    select: { id: true, username: true, displayName: true, expoPushToken: true },
  });

  if (!target) {
    throw new AppError(404, `No learner found with username "${username}"`);
  }
  if (target.id === userId) {
    throw new AppError(400, 'You cannot send a friend request to yourself');
  }

  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, displayName: true },
  });

  // Check if already accepted friends
  const existingAccepted = await prisma.friendship.findFirst({
    where: {
      status: 'ACCEPTED',
      OR: [
        { followerId: userId, followingId: target.id },
        { followerId: target.id, followingId: userId },
      ],
    },
  });
  if (existingAccepted) {
    return { status: 'ACCEPTED', message: `You and ${target.displayName} are already friends!` };
  }

  // Check if target ALREADY sent a pending request to me -> accept immediately
  const reversePending = await prisma.friendship.findFirst({
    where: { followerId: target.id, followingId: userId, status: 'PENDING' },
  });
  if (reversePending) {
    await prisma.friendship.update({
      where: { id: reversePending.id },
      data: { status: 'ACCEPTED' },
    });

    await createAppNotification({
      userId: target.id,
      actorId: userId,
      type: 'FRIEND_ACCEPTED',
      title: '🤝 Friend Request Accepted!',
      body: `${me?.displayName || 'Your friend'} (@${me?.username || ''}) accepted your friend request.`,
      data: { screen: 'Chat', username: me?.username || '', displayName: me?.displayName || '' },
    });

    void sendExpoPush({
      to: target.expoPushToken,
      title: '🤝 Friend Request Accepted!',
      body: `${me?.displayName || 'Your friend'} (@${me?.username || ''}) is now your BhashaQuest friend!`,
      channelId: 'social',
      priority: 'high',
      data: { screen: 'Friends' },
    });

    return { status: 'ACCEPTED', message: `You and ${target.displayName} are now friends!` };
  }

  // Otherwise create/keep PENDING request
  await prisma.friendship.upsert({
    where: {
      followerId_followingId: { followerId: userId, followingId: target.id },
    },
    update: { status: 'PENDING' },
    create: {
      followerId: userId,
      followingId: target.id,
      status: 'PENDING',
    },
  });

  await createAppNotification({
    userId: target.id,
    actorId: userId,
    type: 'FRIEND_REQUEST',
    title: '👋 New Friend Request',
    body: `${me?.displayName || 'A learner'} (@${me?.username || ''}) sent you a friend request.`,
    data: { screen: 'Friends', username: me?.username || '' },
  });

  void sendExpoPush({
    to: target.expoPushToken,
    title: '👋 New Friend Request',
    body: `${me?.displayName || 'A learner'} (@${me?.username || ''}) wants to be friends on BhashaQuest.`,
    channelId: 'social',
    priority: 'high',
    data: { screen: 'Friends' },
  });

  return {
    status: 'PENDING_SENT',
    message: `Friend request sent to ${target.displayName} (@${target.username})`,
  };
}

socialRouter.post(
  '/follow',
  requireAuth,
  validateBody(followFriendSchema),
  async (req, res, next) => {
    try {
      const result = await handleSendRequest(req.user!.sub, req.body.username);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

socialRouter.post(
  '/request',
  requireAuth,
  validateBody(followFriendSchema),
  async (req, res, next) => {
    try {
      const result = await handleSendRequest(req.user!.sub, req.body.username);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

// Accept an incoming friend request
socialRouter.post('/requests/:username/accept', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const requester = await prisma.user.findUnique({
      where: { username: String(req.params.username) },
      select: { id: true, username: true, displayName: true, expoPushToken: true },
    });
    if (!requester) {
      throw new AppError(404, 'User not found');
    }

    const reqRow = await prisma.friendship.findFirst({
      where: { followerId: requester.id, followingId: userId, status: 'PENDING' },
    });
    if (!reqRow) {
      throw new AppError(404, 'No pending friend request from this user');
    }

    await prisma.friendship.update({
      where: { id: reqRow.id },
      data: { status: 'ACCEPTED' },
    });

    // Mark related friend request notifications as read
    await prisma.appNotification.updateMany({
      where: { userId, actorId: requester.id, type: 'FRIEND_REQUEST', isRead: false },
      data: { isRead: true },
    });

    const me = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, displayName: true },
    });

    await createAppNotification({
      userId: requester.id,
      actorId: userId,
      type: 'FRIEND_ACCEPTED',
      title: '🤝 Friend Request Accepted!',
      body: `${me?.displayName || 'Your friend'} (@${me?.username || ''}) accepted your friend request.`,
      data: { screen: 'Chat', username: me?.username || '', displayName: me?.displayName || '' },
    });

    void sendExpoPush({
      to: requester.expoPushToken,
      title: '🤝 Friend Request Accepted!',
      body: `${me?.displayName || 'Your friend'} (@${me?.username || ''}) accepted your friend request!`,
      channelId: 'social',
      priority: 'high',
      data: { screen: 'Friends' },
    });

    res.json({ status: 'ACCEPTED', message: `You and ${requester.displayName} are now friends!` });
  } catch (err) {
    next(err);
  }
});

// Decline an incoming friend request
socialRouter.post('/requests/:username/decline', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const requester = await prisma.user.findUnique({
      where: { username: String(req.params.username) },
      select: { id: true },
    });
    if (requester) {
      await prisma.friendship.deleteMany({
        where: { followerId: requester.id, followingId: userId, status: 'PENDING' },
      });
      await prisma.appNotification.updateMany({
        where: { userId, actorId: requester.id, type: 'FRIEND_REQUEST', isRead: false },
        data: { isRead: true },
      });
    }
    res.json({ declined: true });
  } catch (err) {
    next(err);
  }
});

// Cancel sent request or unfriend (deletes friendship in either direction)
socialRouter.delete('/follow/:username', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const target = await prisma.user.findUnique({
      where: { username: String(req.params.username) },
      select: { id: true },
    });
    if (target) {
      await prisma.friendship.deleteMany({
        where: {
          OR: [
            { followerId: userId, followingId: target.id },
            { followerId: target.id, followingId: userId },
          ],
        },
      });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
