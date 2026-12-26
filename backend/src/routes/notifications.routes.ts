import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { realtimeLimiter } from '../middleware/rateLimiter';
import { getShinobiRank } from '../services/shinobiRank.service';

export const notificationsRouter = Router();

export async function createAppNotification(params: {
  userId: string;
  actorId?: string | null;
  type: 'FRIEND_REQUEST' | 'FRIEND_ACCEPTED' | 'MESSAGE' | 'CALL';
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  try {
    await prisma.appNotification.create({
      data: {
        userId: params.userId,
        actorId: params.actorId || null,
        type: params.type,
        title: params.title,
        body: params.body,
        dataJson: (params.data || {}) as object,
      },
    });
  } catch {
    // Never fail primary request if notification logging fails
  }
}

function getIceServers() {
  const servers: Array<Record<string, unknown>> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  if (process.env.TURN_URL) {
    servers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

// Ultra-lightweight summary for live badges + WhatsApp-style incoming call popup
notificationsRouter.get('/summary', realtimeLimiter, requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const now = new Date();
    const recentCallCutoff = new Date(now.getTime() - 90_000);

    const [unreadNotifications, unreadMessages, pendingFriendRequests, activeIncomingCall, liveSpacesCount] =
      await Promise.all([
        prisma.appNotification.count({
          where: { userId, isRead: false },
        }),
        prisma.chatMessage.count({
          where: {
            recipientId: userId,
            readAt: null,
            expiresAt: { gt: now },
          },
        }),
        prisma.friendship.count({
          where: {
            followingId: userId,
            status: 'PENDING',
          },
        }),
        prisma.voiceCallSession.findFirst({
          where: {
            calleeId: userId,
            endedAt: null,
            expiresAt: { gt: now },
            startedAt: { gte: recentCallCutoff },
          },
          orderBy: { startedAt: 'desc' },
          include: {
            caller: {
              select: {
                username: true,
                displayName: true,
                nativeLanguage: true,
                avatarKey: true,
                avatarUrl: true,
                xp: true,
              },
            },
          },
        }),
        prisma.audioSpace.count({
          where: {
            isLive: true,
            OR: [
              { group: { isPublic: true } },
              { group: { members: { some: { userId } } } },
            ],
          },
        }),
      ]);

    res.json({
      unreadNotifications,
      liveSpacesCount,
      unreadMessages,
      pendingFriendRequests,
      incomingCall: activeIncomingCall
        ? {
            callId: activeIncomingCall.id,
            username: activeIncomingCall.caller.username,
            displayName: activeIncomingCall.caller.displayName,
            nativeLanguage: activeIncomingCall.caller.nativeLanguage,
            avatarKey: activeIncomingCall.caller.avatarKey,
            avatarUrl: activeIncomingCall.caller.avatarUrl,
            rankColor: getShinobiRank(activeIncomingCall.caller.xp).colorHex,
            expiresAt: activeIncomingCall.expiresAt.toISOString(),
            iceServers: getIceServers(),
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const rows = await prisma.appNotification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: {
        actor: {
          select: {
            username: true,
            displayName: true,
            nativeLanguage: true,
            avatarKey: true,
            avatarUrl: true,
            xp: true,
          },
        },
      },
    });

    // Check which FRIEND_REQUEST notifications are still pending
    const pendingReqs = await prisma.friendship.findMany({
      where: { followingId: userId, status: 'PENDING' },
      select: { follower: { select: { username: true } } },
    });
    const pendingUsernames = new Set(pendingReqs.map((r) => r.follower.username));

    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        data: (n.dataJson || {}) as Record<string, unknown>,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
        isPendingRequest:
          n.type === 'FRIEND_REQUEST' && n.actor ? pendingUsernames.has(n.actor.username) : false,
        actor: n.actor
          ? {
              username: n.actor.username,
              displayName: n.actor.displayName,
              nativeLanguage: n.actor.nativeLanguage,
              avatarKey: n.actor.avatarKey,
              avatarUrl: n.actor.avatarUrl,
              shinobiRank: getShinobiRank(n.actor.xp),
            }
          : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    await prisma.appNotification.updateMany({
      where: { userId: req.user!.sub, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    await prisma.appNotification.updateMany({
      where: { id: String(req.params.id), userId: req.user!.sub },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
