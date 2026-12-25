import crypto from 'crypto';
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

// Free tier daily voice practice call limit (ready for Pro tier monetization later)
const FREE_DAILY_VOICE_MINUTES = 10;
const FREE_DAILY_VOICE_SECONDS = FREE_DAILY_VOICE_MINUTES * 60;

function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function buildVoiceRoomUrl(roomToken: string): string {
  return `https://meet.jit.si/${roomToken}#config.startWithVideoMuted=true&config.startWithAudioMuted=false&config.prejoinPageEnabled=false&config.disableDeepLinking=true`;
}

async function getDailyVoiceUsedSeconds(userId: string, now: Date): Promise<number> {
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

async function resolveFriendForChat(currentUserId: string, username: string) {
  const friend = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      displayName: true,
      nativeLanguage: true,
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
    throw new AppError(403, 'Follow this friend first to start an encrypted chat or voice call.');
  }

  return friend;
}

chatRouter.get('/:username', requireAuth, async (req, res, next) => {
  try {
    await purgeExpiredChatMessages();
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const now = new Date();

    const [rows, activeCall, usedSecondsToday] = await Promise.all([
      prisma.chatMessage.findMany({
        where: {
          expiresAt: { gt: now },
          OR: [
            { senderId: userId, recipientId: friend.id },
            { senderId: friend.id, recipientId: userId },
          ],
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
      }),
      prisma.voiceCallSession.findFirst({
        where: {
          endedAt: null,
          expiresAt: { gt: now },
          OR: [
            { callerId: userId, calleeId: friend.id },
            { callerId: friend.id, calleeId: userId },
          ],
        },
        orderBy: { startedAt: 'desc' },
      }),
      getDailyVoiceUsedSeconds(userId, now),
    ]);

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

    const remainingSecondsToday = Math.max(0, FREE_DAILY_VOICE_SECONDS - usedSecondsToday);

    res.json({
      ttlMinutes: CHAT_TTL_MINUTES,
      encrypted: true,
      friend: {
        username: friend.username,
        displayName: friend.displayName,
        nativeLanguage: friend.nativeLanguage,
        avatarKey: friend.avatarKey,
        avatarUrl: friend.avatarUrl,
        shinobiRank: getShinobiRank(friend.xp),
      },
      voiceQuota: {
        dailyLimitMinutes: FREE_DAILY_VOICE_MINUTES,
        usedSecondsToday,
        remainingSecondsToday,
      },
      activeCall: activeCall
        ? {
            id: activeCall.id,
            roomUrl: buildVoiceRoomUrl(activeCall.roomToken),
            startedByMe: activeCall.callerId === userId,
            expiresAt: activeCall.expiresAt.toISOString(),
          }
        : null,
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
      const now = new Date();
      const expiresAt = new Date(now.getTime() + CHAT_TTL_MS);

      const encrypted = encryptChatText(req.body.text);

      const created = await prisma.chatMessage.create({
        data: {
          senderId: userId,
          recipientId: friend.id,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          expiresAt,
        },
      });

      res.status(201).json({
        id: created.id,
        fromMe: true,
        text: req.body.text,
        createdAt: created.createdAt.toISOString(),
        expiresAt: created.expiresAt.toISOString(),
        secondsRemaining: CHAT_TTL_MINUTES * 60,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Start a private, zero-phone-number WebRTC voice practice call (free tier: 10 mins/day)
chatRouter.post('/:username/call/start', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const now = new Date();

    const usedSecondsToday = await getDailyVoiceUsedSeconds(userId, now);
    const remainingSeconds = Math.max(0, FREE_DAILY_VOICE_SECONDS - usedSecondsToday);

    if (remainingSeconds < 30) {
      throw new AppError(
        403,
        `Daily free voice practice limit reached (${FREE_DAILY_VOICE_MINUTES} mins/day). Unlimited Pro voice calls coming soon!`
      );
    }

    // Reuse an already-live call between these two friends if one exists
    let session = await prisma.voiceCallSession.findFirst({
      where: {
        endedAt: null,
        expiresAt: { gt: now },
        OR: [
          { callerId: userId, calleeId: friend.id },
          { callerId: friend.id, calleeId: userId },
        ],
      },
      orderBy: { startedAt: 'desc' },
    });

    if (!session) {
      const roomToken = `BhashaQuestVoice-${crypto.randomBytes(16).toString('hex')}`;
      const expiresAt = new Date(now.getTime() + remainingSeconds * 1000);
      session = await prisma.voiceCallSession.create({
        data: {
          callerId: userId,
          calleeId: friend.id,
          roomToken,
          expiresAt,
        },
      });

      // Drop an encrypted 30-min chat notification so the friend sees it immediately
      const inviteText = '📞 Started a private Voice Practice Call — tap "Join Call" above to speak!';
      const encrypted = encryptChatText(inviteText);
      await prisma.chatMessage.create({
        data: {
          senderId: userId,
          recipientId: friend.id,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          expiresAt: new Date(now.getTime() + CHAT_TTL_MS),
        },
      });
    }

    res.status(201).json({
      call: {
        id: session.id,
        roomUrl: buildVoiceRoomUrl(session.roomToken),
        startedByMe: session.callerId === userId,
        expiresAt: session.expiresAt.toISOString(),
      },
      voiceQuota: {
        dailyLimitMinutes: FREE_DAILY_VOICE_MINUTES,
        usedSecondsToday,
        remainingSecondsToday: remainingSeconds,
      },
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/:username/call/end', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const now = new Date();

    const active = await prisma.voiceCallSession.findFirst({
      where: {
        endedAt: null,
        OR: [
          { callerId: userId, calleeId: friend.id },
          { callerId: friend.id, calleeId: userId },
        ],
      },
      orderBy: { startedAt: 'desc' },
    });

    if (active) {
      const elapsed = Math.min(
        FREE_DAILY_VOICE_SECONDS,
        Math.max(1, Math.floor((now.getTime() - active.startedAt.getTime()) / 1000))
      );
      await prisma.voiceCallSession.update({
        where: { id: active.id },
        data: { endedAt: now, durationSeconds: elapsed },
      });
    }

    const usedSecondsToday = await getDailyVoiceUsedSeconds(userId, now);
    res.json({
      ended: true,
      voiceQuota: {
        dailyLimitMinutes: FREE_DAILY_VOICE_MINUTES,
        usedSecondsToday,
        remainingSecondsToday: Math.max(0, FREE_DAILY_VOICE_SECONDS - usedSecondsToday),
      },
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/:username', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    await prisma.chatMessage.deleteMany({
      where: {
        OR: [
          { senderId: userId, recipientId: friend.id },
          { senderId: friend.id, recipientId: userId },
        ],
      },
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
