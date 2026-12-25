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
import { sendExpoPush } from '../services/push.service';

export const chatRouter = Router();

// Free tier daily voice practice limit (ready for Pro tier monetization later)
const FREE_DAILY_VOICE_MINUTES = 10;
const FREE_DAILY_VOICE_SECONDS = FREE_DAILY_VOICE_MINUTES * 60;

// In-memory WebRTC signaling mailbox keyed by callId (auto-purged after call ends/expires)
interface SignalEvent {
  seq: number;
  senderId: string;
  type: 'offer' | 'answer' | 'ice' | 'bye';
  payload: unknown;
  createdAt: number;
}
const signalStore = new Map<string, SignalEvent[]>();

function pruneSignalStore() {
  const cutoff = Date.now() - 20 * 60 * 1000;
  for (const [callId, events] of signalStore.entries()) {
    const last = events[events.length - 1];
    if (!last || last.createdAt < cutoff) {
      signalStore.delete(callId);
    }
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

function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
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
      expoPushToken: true,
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

// Self-hosted invisible WebRTC audio-only bridge loaded inside BhashaQuest's VoiceCallScreen WebView
// Runs strictly audio-only (no video) with HD Opus + echoCancellation + noiseSuppression + autoGainControl
chatRouter.get('/voice-bridge', (_req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'unsafe-inline'; connect-src 'self' https:; media-src 'self' blob:;"
  );
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="background:#0B1220;color:#fff;margin:0;padding:0;">
<audio id="remoteAudio" autoplay playsinline></audio>
<script>
(function() {
  let pc = null;
  let localStream = null;
  let pollTimer = null;
  let lastSeq = 0;
  let stopped = false;

  function emit(type, data) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, ...(data || {}) }));
    }
  }

  function preferHighQualityOpus(sdp) {
    // Tune Opus for crystal-clear voice (FEC, DTX, 48kHz, 40kbps)
    return sdp.replace(/a=fmtp:111 /g, 'a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=40000;');
  }

  async function postSignal(cfg, type, payload) {
    await fetch(cfg.apiBaseUrl + '/chat/' + encodeURIComponent(cfg.username) + '/call/signal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.token
      },
      body: JSON.stringify({ callId: cfg.callId, type, payload })
    });
  }

  window.startBhashaVoice = async function(cfg) {
    try {
      emit('status', { state: 'mic' });
      localStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 48000
        }
      });

      pc = new RTCPeerConnection({ iceServers: cfg.iceServers || [] });
      localStream.getAudioTracks().forEach(track => pc.addTrack(track, localStream));

      pc.ontrack = (event) => {
        const audioEl = document.getElementById('remoteAudio');
        if (audioEl && event.streams && event.streams[0]) {
          audioEl.srcObject = event.streams[0];
          audioEl.play().catch(() => {});
        }
        emit('status', { state: 'connected' });
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          postSignal(cfg, 'ice', event.candidate).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') emit('status', { state: 'connected' });
        else if (st === 'disconnected' || st === 'failed' || st === 'closed') {
          emit('status', { state: st });
        }
      };

      if (cfg.isCaller) {
        emit('status', { state: 'ringing' });
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
        offer.sdp = preferHighQualityOpus(offer.sdp);
        await pc.setLocalDescription(offer);
        await postSignal(cfg, 'offer', offer);
      } else {
        emit('status', { state: 'connecting' });
      }

      const pendingIce = [];

      const poll = async () => {
        if (stopped) return;
        try {
          const resp = await fetch(
            cfg.apiBaseUrl + '/chat/' + encodeURIComponent(cfg.username) + '/call/signal?callId=' + encodeURIComponent(cfg.callId) + '&after=' + lastSeq,
            { headers: { 'Authorization': 'Bearer ' + cfg.token } }
          );
          if (!resp.ok) return;
          const data = await resp.json();
          if (data.ended) {
            emit('status', { state: 'ended' });
            window.stopBhashaVoice();
            return;
          }
          for (const ev of (data.events || [])) {
            if (ev.seq > lastSeq) lastSeq = ev.seq;
            if (ev.type === 'bye') {
              emit('status', { state: 'ended' });
              window.stopBhashaVoice();
              return;
            }
            if (ev.type === 'offer' && !cfg.isCaller) {
              await pc.setRemoteDescription(new RTCSessionDescription(ev.payload));
              for (const c of pendingIce.splice(0)) {
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
              const answer = await pc.createAnswer();
              answer.sdp = preferHighQualityOpus(answer.sdp);
              await pc.setLocalDescription(answer);
              await postSignal(cfg, 'answer', answer);
            } else if (ev.type === 'answer' && cfg.isCaller) {
              await pc.setRemoteDescription(new RTCSessionDescription(ev.payload));
              for (const c of pendingIce.splice(0)) {
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
            } else if (ev.type === 'ice') {
              if (pc.remoteDescription && pc.remoteDescription.type) {
                await pc.addIceCandidate(new RTCIceCandidate(ev.payload)).catch(() => {});
              } else {
                pendingIce.push(ev.payload);
              }
            }
          }
        } catch (e) {}
      };

      await poll();
      pollTimer = setInterval(poll, 700);
    } catch (err) {
      emit('error', { message: err && err.message ? err.message : 'Microphone or WebRTC error' });
    }
  };

  window.setBhashaMuted = function(muted) {
    if (!localStream) return;
    localStream.getAudioTracks().forEach(t => { t.enabled = !muted; });
  };

  window.stopBhashaVoice = function() {
    stopped = true;
    if (pollTimer) clearInterval(pollTimer);
    if (pc) { try { pc.close(); } catch {} pc = null; }
    if (localStream) {
      localStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
      localStream = null;
    }
  };

  emit('ready', {});
})();
</script>
</body>
</html>`);
});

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
            startedByMe: activeCall.callerId === userId,
            expiresAt: activeCall.expiresAt.toISOString(),
            iceServers: getIceServers(),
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

      const sender = await prisma.user.findUnique({
        where: { id: userId },
        select: { username: true, displayName: true },
      });
      void sendExpoPush({
        to: friend.expoPushToken,
        title: `💬 ${sender?.displayName || 'Your friend'}`,
        body: 'Sent you an encrypted 30-min message 🔒',
        channelId: 'messages',
        priority: 'high',
        data: {
          screen: 'Chat',
          username: sender?.username || '',
          displayName: sender?.displayName || '',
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

// Start or join an in-app audio-only WebRTC voice practice call (free tier: 10 mins/day)
chatRouter.post('/:username/call/start', requireAuth, async (req, res, next) => {
  try {
    pruneSignalStore();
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
      const roomToken = `bqvoice_${crypto.randomBytes(16).toString('hex')}`;
      const expiresAt = new Date(now.getTime() + remainingSeconds * 1000);
      session = await prisma.voiceCallSession.create({
        data: {
          callerId: userId,
          calleeId: friend.id,
          roomToken,
          expiresAt,
        },
      });
      signalStore.set(session.id, []);

      const inviteText = '📞 Started an in-app Voice Practice Call — tap "Join Call" above to speak!';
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

      const caller = await prisma.user.findUnique({
        where: { id: userId },
        select: { username: true, displayName: true },
      });
      void sendExpoPush({
        to: friend.expoPushToken,
        title: `📞 Voice Call from ${caller?.displayName || 'Your friend'}`,
        body: 'Tap to join your private BhashaQuest voice practice call!',
        channelId: 'calls',
        priority: 'high',
        data: {
          screen: 'Chat',
          username: caller?.username || '',
          displayName: caller?.displayName || '',
        },
      });
    }

    res.status(201).json({
      call: {
        id: session.id,
        startedByMe: session.callerId === userId,
        expiresAt: session.expiresAt.toISOString(),
        iceServers: getIceServers(),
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

// Post WebRTC SDP offer / answer / ICE candidate for active call
chatRouter.post('/:username/call/signal', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const { callId, type, payload } = req.body || {};
    if (!callId || !['offer', 'answer', 'ice', 'bye'].includes(type)) {
      throw new AppError(400, 'Invalid signal payload');
    }

    const session = await prisma.voiceCallSession.findUnique({ where: { id: String(callId) } });
    if (
      !session ||
      !((session.callerId === userId && session.calleeId === friend.id) ||
        (session.callerId === friend.id && session.calleeId === userId))
    ) {
      throw new AppError(404, 'Call session not found');
    }

    const list = signalStore.get(session.id) || [];
    const seq = list.length + 1;
    list.push({ seq, senderId: userId, type, payload, createdAt: Date.now() });
    signalStore.set(session.id, list);

    res.status(201).json({ seq });
  } catch (err) {
    next(err);
  }
});

// Poll WebRTC signals sent by the other participant
chatRouter.get('/:username/call/signal', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const friend = await resolveFriendForChat(userId, String(req.params.username));
    const callId = String(req.query.callId || '');
    const after = Number(req.query.after || 0);

    const session = await prisma.voiceCallSession.findUnique({ where: { id: callId } });
    if (
      !session ||
      !((session.callerId === userId && session.calleeId === friend.id) ||
        (session.callerId === friend.id && session.calleeId === userId))
    ) {
      res.json({ ended: true, events: [] });
      return;
    }

    const now = new Date();
    if (session.endedAt || session.expiresAt <= now) {
      res.json({ ended: true, events: [] });
      return;
    }

    const list = signalStore.get(session.id) || [];
    const events = list.filter((e) => e.seq > after && e.senderId !== userId);
    res.json({ ended: false, events });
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
      const list = signalStore.get(active.id) || [];
      list.push({ seq: list.length + 1, senderId: userId, type: 'bye', payload: null, createdAt: Date.now() });
      signalStore.set(active.id, list);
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
