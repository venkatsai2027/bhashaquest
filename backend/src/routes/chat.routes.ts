import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { sendChatMessageSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import {
  CHAT_TTL_MINUTES,
  CHAT_TTL_MS,
  decryptChatText,
  encryptChatText,
  purgeExpiredChatMessages,
} from '../services/chatCrypto.service';
import { getShinobiRank } from '../services/shinobiRank.service';

export const chatRouter = Router();

async function resolveFriendForChat(currentUserId: string, username: string) {
  const friend = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarKey: true,
      avatarUrl: true,
      xp: true,
    },
  });

  if (!friend) {
    throw new AppError(404, `No learner found with username @${username}`);
  }
  if (friend.id === currentUserId) {
    throw new AppError(400, 'You cannot start a disappearing chat with yourself');
  }

  // Require an active friendship link (either following or followed) so strangers cannot DM
  const connection = await prisma.friendship.findFirst({
    where: {
      OR: [
        { followerId: currentUserId, followingId: friend.id },
        { followerId: friend.id, followingId: currentUserId },
      ],
    },
    select: { id: true },
  });

  if (!connection) {
    throw new AppError(403, 'Follow this friend first to start an encrypted 30-min chat.');
  }

  return friend;
}

chatRouter.get('/:username', requireAuth, async (req, res, next) => {
  try {
    await purgeExpiredChatMessages();
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const now = new Date();

    const rows = await prisma.chatMessage.findMany({
      where: {
        expiresAt: { gt: now },
        OR: [
          { senderId: userId, recipientId: friend.id },
          { senderId: friend.id, recipientId: userId },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    const messages = rows.map((m) => {
      let text = '[Encrypted message unavailable]';
      try {
        text = decryptChatText({ ciphertext: m.ciphertext, iv: m.iv, authTag: m.authTag });
      } catch {
        // leave fallback if key rotated
      }
      return {
        id: m.id,
        fromMe: m.senderId === userId,
        text,
        createdAt: m.createdAt.toISOString(),
        expiresAt: m.expiresAt.toISOString(),
        secondsRemaining: Math.max(0, Math.floor((m.expiresAt.getTime() - now.getTime()) / 1000)),
      };
    });

    res.json({
      ttlMinutes: CHAT_TTL_MINUTES,
      encrypted: true,
      friend: {
        username: friend.username,
        displayName: friend.displayName,
        avatarKey: friend.avatarKey,
        avatarUrl: friend.avatarUrl,
        shinobiRank: getShinobiRank(friend.xp),
      },
      messages,
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.post(
  '/:username',
  requireAuth,
  validateBody(sendChatMessageSchema),
  async (req, res, next) => {
    try {
      await purgeExpiredChatMessages();
      const userId = req.user!.sub;
      const friend = await resolveFriendForChat(userId, String(req.params.username));

      const cleanText = req.body.text.trim();
      const enc = encryptChatText(cleanText);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + CHAT_TTL_MS);

      const created = await prisma.chatMessage.create({
        data: {
          senderId: userId,
          recipientId: friend.id,
          ciphertext: enc.ciphertext,
          iv: enc.iv,
          authTag: enc.authTag,
          expiresAt,
        },
      });

      res.status(201).json({
        message: {
          id: created.id,
          fromMe: true,
          text: cleanText,
          createdAt: created.createdAt.toISOString(),
          expiresAt: created.expiresAt.toISOString(),
          secondsRemaining: CHAT_TTL_MINUTES * 60,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

chatRouter.delete('/:username', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));

    await prisma.chatMessage.deleteMany({
      where: { senderId: userId, recipientId: friend.id },
    });

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
