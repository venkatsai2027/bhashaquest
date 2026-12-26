import crypto from 'crypto';
import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { realtimeLimiter } from '../middleware/rateLimiter';
import { AppError } from '../middleware/errorHandler';
import { decryptChatText, encryptChatText } from '../services/chatCrypto.service';
import { getShinobiRank } from '../services/shinobiRank.service';
import { sendExpoPush } from '../services/push.service';
import { FREE_DAILY_SPACES_HOSTED, getUserEntitlements, isUserPlusActive } from '../services/plus.service';
import { createAppNotification } from './notifications.routes';

export const groupsRouter = Router();

const VALID_LANGS = new Set(['kn', 'te', 'ta', 'hi', 'ml', 'mr', 'all']);
const LANG_LABELS: Record<string, string> = {
  kn: 'Kannada (ಕನ್ನಡ)',
  te: 'Telugu (తెలుగు)',
  ta: 'Tamil (தமிழ்)',
  hi: 'Hindi (हिन्दी)',
  ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)',
  all: 'All Indian Languages',
};

function generateInviteCode(lang: string): string {
  const prefix = (lang === 'all' ? 'BQ' : lang.toUpperCase()).slice(0, 2);
  return `${prefix}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function getIceServers() {
  const servers: Array<Record<string, unknown>> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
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

// Directed signaling store for multi-peer Spaces: spaceId -> events
interface SpaceSignalEvent {
  seq: number;
  fromUserId: string;
  toUserId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
  createdAt: number;
}
const spaceSignalStore = new Map<string, SpaceSignalEvent[]>();

function pruneSpaceSignals() {
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [sid, list] of spaceSignalStore.entries()) {
    const last = list[list.length - 1];
    if (!last || last.createdAt < cutoff) {
      spaceSignalStore.delete(sid);
    }
  }
}

// Self-hosted multi-peer Stage-to-Audience WebRTC bridge for Twitter-style Audio Spaces
// Speakers connect to Speakers (sendrecv) and Listeners (sendonly); Listeners NEVER connect to each other.
groupsRouter.get('/space-bridge', (_req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'unsafe-inline'; connect-src 'self' https:; media-src 'self' blob:;"
  );
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="background:#0B1220;color:#fff;margin:0;padding:0;">
<div id="audioBin"></div>
<script>
(function() {
  let cfg = null;
  let myRole = 'LISTENER';
  let muted = true;
  let speakerOn = true;
  let localStream = null;
  let audioCtx = null;
  let stopped = false;
  let pollTimer = null;
  let lastSeq = 0;

  // peerId -> { pc, pendingIce, gainNode, audioEl }
  const peers = new Map();

  function emit(type, data) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, ...(data || {}) }));
    }
  }

  function isSpeakerRole(r) {
    return r === 'HOST' || r === 'SPEAKER';
  }

  async function ensureLocalMic() {
    if (localStream) return localStream;
    localStream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    localStream.getAudioTracks().forEach(t => { t.enabled = !muted; });
    emit('audio', { micReady: true });
    return localStream;
  }

  function stopLocalMic() {
    if (localStream) {
      localStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
      localStream = null;
    }
    emit('audio', { micReady: false });
  }

  async function postSignal(toUserId, type, payload, attempt) {
    const tries = attempt || 1;
    try {
      const resp = await fetch(cfg.apiBaseUrl + '/groups/spaces/' + encodeURIComponent(cfg.spaceId) + '/signal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.token
        },
        body: JSON.stringify({ toUserId, type, payload })
      });
      if (!resp.ok && tries < 3) {
        await new Promise(r => setTimeout(r, 300 * tries));
        return postSignal(toUserId, type, payload, tries + 1);
      }
    } catch (e) {
      if (tries < 3) {
        await new Promise(r => setTimeout(r, 300 * tries));
        return postSignal(toUserId, type, payload, tries + 1);
      }
    }
  }

  function applyGainToPeer(entry) {
    if (entry.audioEl) {
      entry.audioEl.muted = false;
      entry.audioEl.volume = speakerOn ? 1.0 : 0.45;
    }
    if (entry.gainNode && audioCtx) {
      try {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        entry.gainNode.gain.setValueAtTime(speakerOn ? 1.8 : 0.45, audioCtx.currentTime);
      } catch (e) {}
    }
  }

  function closePeer(peerId) {
    const entry = peers.get(peerId);
    if (!entry) return;
    try { entry.pc.close(); } catch {}
    if (entry.audioEl && entry.audioEl.parentNode) {
      entry.audioEl.parentNode.removeChild(entry.audioEl);
    }
    peers.delete(peerId);
  }

  async function getOrCreatePeer(peerId, shouldInitiateOffer) {
    let entry = peers.get(peerId);
    if (entry) return entry;

    const pc = new RTCPeerConnection({
      iceServers: cfg.iceServers || [],
      iceCandidatePoolSize: 4
    });

    entry = { pc, pendingIce: [], gainNode: null, audioEl: null };
    peers.set(peerId, entry);

    if (isSpeakerRole(myRole)) {
      try {
        const stream = await ensureLocalMic();
        stream.getAudioTracks().forEach(t => pc.addTrack(t, stream));
      } catch (e) {
        emit('error', { message: 'Microphone access failed.' });
      }
    }

    pc.ontrack = (event) => {
      const stream = (event.streams && event.streams[0])
        ? event.streams[0]
        : new MediaStream([event.track]);
      let audioEl = entry.audioEl;
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        document.getElementById('audioBin').appendChild(audioEl);
        entry.audioEl = audioEl;
      }
      audioEl.srcObject = stream;
      audioEl.muted = false;
      audioEl.volume = speakerOn ? 1.0 : 0.45;
      audioEl.play().catch(() => {});

      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          if (!audioCtx) audioCtx = new Ctx();
          if (audioCtx.state === 'suspended') audioCtx.resume();
          const src = audioCtx.createMediaStreamSource(stream);
          const gainNode = audioCtx.createGain();
          gainNode.gain.value = speakerOn ? 1.8 : 0.45;
          src.connect(gainNode);
          gainNode.connect(audioCtx.destination);
          entry.gainNode = gainNode;
        }
      } catch (e) {}

      emit('audio', { activeSpeakers: peers.size });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        postSignal(peerId, 'ice', event.candidate);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        closePeer(peerId);
      }
    };

    if (shouldInitiateOffer) {
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
      await pc.setLocalDescription(offer);
      await postSignal(peerId, 'offer', offer);
    }

    return entry;
  }

  async function syncTopology(participants) {
    const activeIds = new Set();
    const myId = cfg.myUserId;
    const amSpeaker = isSpeakerRole(myRole);

    for (const p of participants) {
      if (p.userId === myId) continue;
      const peerIsSpeaker = isSpeakerRole(p.role);
      // Skip Listener <-> Listener pairs!
      if (!amSpeaker && !peerIsSpeaker) continue;

      activeIds.add(p.userId);
      if (!peers.has(p.userId)) {
        // Deterministic offerer: Speaker offers to Listener; between two Speakers, smaller userId offers
        const shouldOffer =
          (amSpeaker && !peerIsSpeaker) ||
          (amSpeaker && peerIsSpeaker && myId < p.userId);
        if (shouldOffer) {
          await getOrCreatePeer(p.userId, true).catch(() => {});
        }
      }
    }

    // Close connections to anyone who left or is no longer relevant
    for (const peerId of Array.from(peers.keys())) {
      if (!activeIds.has(peerId)) {
        closePeer(peerId);
      }
    }
  }

  async function poll() {
    if (stopped) return;
    try {
      const resp = await fetch(
        cfg.apiBaseUrl + '/groups/spaces/' + encodeURIComponent(cfg.spaceId) + '/signal?after=' + lastSeq,
        { headers: { 'Authorization': 'Bearer ' + cfg.token } }
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data.ended) {
          emit('status', { state: 'ended' });
          window.stopSpaceAudio();
          return;
        }

        // Check if host promoted or demoted us!
        if (data.myRole && data.myRole !== myRole) {
          const wasSpeaker = isSpeakerRole(myRole);
          const nowSpeaker = isSpeakerRole(data.myRole);
          myRole = data.myRole;
          if (wasSpeaker !== nowSpeaker) {
            // Reset peer connections cleanly so new send/recv tracks negotiate properly
            for (const peerId of Array.from(peers.keys())) closePeer(peerId);
            if (nowSpeaker) {
              muted = false;
              await ensureLocalMic().catch(() => {});
            } else {
              muted = true;
              stopLocalMic();
            }
          }
        }

        if (Array.isArray(data.participants)) {
          await syncTopology(data.participants);
        }

        for (const ev of (data.events || [])) {
          if (ev.seq > lastSeq) lastSeq = ev.seq;
          const peerId = ev.fromUserId;
          if (ev.type === 'offer') {
            // Recreate peer cleanly on incoming fresh offer
            if (peers.has(peerId)) closePeer(peerId);
            const entry = await getOrCreatePeer(peerId, false);
            await entry.pc.setRemoteDescription(new RTCSessionDescription(ev.payload));
            for (const c of entry.pendingIce.splice(0)) {
              await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            await postSignal(peerId, 'answer', answer);
          } else if (ev.type === 'answer') {
            const entry = peers.get(peerId);
            if (entry && entry.pc.signalingState === 'have-local-offer') {
              await entry.pc.setRemoteDescription(new RTCSessionDescription(ev.payload));
              for (const c of entry.pendingIce.splice(0)) {
                await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
            }
          } else if (ev.type === 'ice') {
            const entry = peers.get(peerId);
            if (entry) {
              if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
                await entry.pc.addIceCandidate(new RTCIceCandidate(ev.payload)).catch(() => {});
              } else {
                entry.pendingIce.push(ev.payload);
              }
            }
          }
        }
      }
    } catch (e) {}
    if (!stopped) {
      pollTimer = setTimeout(poll, 1400);
    }
  }

  window.startSpaceAudio = async function(config) {
    cfg = config;
    myRole = config.role || 'LISTENER';
    muted = !isSpeakerRole(myRole);
    try {
      if (isSpeakerRole(myRole)) {
        await ensureLocalMic();
      }
      emit('status', { state: 'live' });
      await poll();
    } catch (err) {
      emit('error', { message: err && err.message ? err.message : 'Space audio failed' });
    }
  };

  window.setSpaceMuted = function(m) {
    muted = Boolean(m);
    if (localStream) {
      localStream.getAudioTracks().forEach(t => { t.enabled = !muted; });
    }
  };

  window.setSpaceSpeaker = function(on) {
    speakerOn = Boolean(on);
    for (const entry of peers.values()) {
      applyGainToPeer(entry);
    }
  };

  window.stopSpaceAudio = function() {
    stopped = true;
    if (pollTimer) clearTimeout(pollTimer);
    for (const peerId of Array.from(peers.keys())) closePeer(peerId);
    stopLocalMic();
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
  };

  emit('ready', {});
})();
</script>
</body>
</html>`);
});

// List my groups, discoverable public groups, and currently LIVE audio spaces
groupsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const langFilter = String(req.query.lang || '').trim().toLowerCase();
    const staleCutoff = new Date(Date.now() - 40_000);

    const [myMemberships, publicGroups, liveSpaces] = await Promise.all([
      prisma.groupMember.findMany({
        where: { userId },
        include: {
          group: {
            include: {
              _count: { select: { members: true } },
              spaces: {
                where: { isLive: true },
                take: 1,
                include: {
                  host: { select: { username: true, displayName: true, avatarKey: true, avatarUrl: true, isPlus: true, plusExpiresAt: true } },
                  participants: {
                    where: { lastSeenAt: { gte: staleCutoff } },
                    select: { id: true, role: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { joinedAt: 'desc' },
      }),
      prisma.languageGroup.findMany({
        where: {
          isPublic: true,
          ...(langFilter && langFilter !== 'all' ? { languageCode: langFilter } : {}),
          members: { none: { userId } },
        },
        include: {
          _count: { select: { members: true } },
          spaces: {
            where: { isLive: true },
            take: 1,
            include: {
              participants: {
                where: { lastSeenAt: { gte: staleCutoff } },
                select: { id: true },
              },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: 30,
      }),
      prisma.audioSpace.findMany({
        where: {
          isLive: true,
          ...(langFilter && langFilter !== 'all' ? { languageCode: langFilter } : {}),
          OR: [
            { group: { isPublic: true } },
            { group: { members: { some: { userId } } } },
          ],
        },
        include: {
          group: { select: { id: true, name: true, languageCode: true } },
          host: { select: { username: true, displayName: true, avatarKey: true, avatarUrl: true, xp: true, isPlus: true, plusExpiresAt: true } },
          participants: {
            where: { lastSeenAt: { gte: staleCutoff } },
            include: {
              user: { select: { username: true, displayName: true, avatarKey: true, avatarUrl: true } },
            },
          },
        },
        orderBy: { startedAt: 'desc' },
        take: 20,
      }),
    ]);

    res.json({
      liveSpaces: liveSpaces.map((s) => ({
        id: s.id,
        title: s.title,
        languageCode: s.languageCode,
        languageLabel: LANG_LABELS[s.languageCode] || s.languageCode,
        groupId: s.group.id,
        groupName: s.group.name,
        hostIsPlus: isUserPlusActive(s.host),
        host: {
          username: s.host.username,
          displayName: s.host.displayName,
          avatarKey: s.host.avatarKey,
          avatarUrl: s.host.avatarUrl,
          rankColor: getShinobiRank(s.host.xp).colorHex,
        },
        participantCount: Math.max(1, s.participants.length),
        speakerCount: Math.max(
          1,
          s.participants.filter((p) => p.role === 'HOST' || p.role === 'SPEAKER').length
        ),
      })),
      myGroups: myMemberships
        .filter((m) => !langFilter || langFilter === 'all' || m.group.languageCode === langFilter)
        .map((m) => ({
          id: m.group.id,
          name: m.group.name,
          description: m.group.description,
          languageCode: m.group.languageCode,
          languageLabel: LANG_LABELS[m.group.languageCode] || m.group.languageCode,
          isPublic: m.group.isPublic,
          inviteCode: m.group.inviteCode,
          myRole: m.role,
          memberCount: m.group._count.members,
          liveSpace: m.group.spaces[0]
            ? {
                id: m.group.spaces[0].id,
                title: m.group.spaces[0].title,
                participantCount: Math.max(1, m.group.spaces[0].participants.length),
              }
            : null,
        })),
      discoverGroups: publicGroups.map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        languageCode: g.languageCode,
        languageLabel: LANG_LABELS[g.languageCode] || g.languageCode,
        isPublic: g.isPublic,
        memberCount: g._count.members,
        liveSpace: g.spaces[0]
          ? {
              id: g.spaces[0].id,
              title: g.spaces[0].title,
              participantCount: Math.max(1, g.spaces[0].participants.length),
            }
          : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Create a new Language Group
groupsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim().slice(0, 200);
    const languageCode = String(req.body?.languageCode || 'kn').trim().toLowerCase();
    const isPublic = req.body?.isPublic !== false;

    if (name.length < 2 || name.length > 50) {
      throw new AppError(400, 'Group name must be 2 to 50 characters');
    }
    if (!isPublic) {
      const entitlements = await getUserEntitlements(userId);
      if (!entitlements.canCreatePrivateGroups) {
        res.status(403).json({
          error: 'Private invite-only Language Groups are a BhashaQuest Plus perk (₹99/mo).',
          code: 'PLUS_REQUIRED',
        });
        return;
      }
    }

    const safeLang = VALID_LANGS.has(languageCode) ? languageCode : 'kn';
    const inviteCode = generateInviteCode(safeLang);

    const group = await prisma.languageGroup.create({
      data: {
        name,
        description,
        languageCode: safeLang,
        isPublic,
        inviteCode,
        creatorId: userId,
        members: {
          create: { userId, role: 'ADMIN' },
        },
      },
    });

    res.status(201).json({
      id: group.id,
      name: group.name,
      description: group.description,
      languageCode: group.languageCode,
      languageLabel: LANG_LABELS[group.languageCode] || group.languageCode,
      isPublic: group.isPublic,
      inviteCode: group.inviteCode,
    });
  } catch (err) {
    next(err);
  }
});

// Join a group via invite code
groupsRouter.post('/join-code', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const code = String(req.body?.inviteCode || '').trim().toUpperCase();
    if (!code) throw new AppError(400, 'Enter an invite code');

    const group = await prisma.languageGroup.findUnique({ where: { inviteCode: code } });
    if (!group) throw new AppError(404, 'No group found with that invite code');

    await prisma.groupMember.upsert({
      where: { groupId_userId: { groupId: group.id, userId } },
      update: {},
      create: { groupId: group.id, userId, role: 'MEMBER' },
    });

    res.json({ id: group.id, name: group.name, joined: true });
  } catch (err) {
    next(err);
  }
});

// Join a public group
groupsRouter.post('/:groupId/join', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const groupId = String(req.params.groupId);
    const group = await prisma.languageGroup.findUnique({ where: { id: groupId } });
    if (!group) throw new AppError(404, 'Group not found');
    if (!group.isPublic) {
      throw new AppError(403, 'This is a private group. Join using its invite code.');
    }

    await prisma.groupMember.upsert({
      where: { groupId_userId: { groupId, userId } },
      update: {},
      create: { groupId, userId, role: 'MEMBER' },
    });

    res.json({ id: group.id, name: group.name, joined: true });
  } catch (err) {
    next(err);
  }
});

// Leave a group
groupsRouter.post('/:groupId/leave', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const groupId = String(req.params.groupId);
    await prisma.groupMember.deleteMany({ where: { groupId, userId } });
    const remaining = await prisma.groupMember.count({ where: { groupId } });
    if (remaining === 0) {
      await prisma.languageGroup.delete({ where: { id: groupId } }).catch(() => {});
    }
    res.json({ left: true });
  } catch (err) {
    next(err);
  }
});

// Get group details, members, encrypted messages, and active live space
groupsRouter.get('/:groupId', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const groupId = String(req.params.groupId);

    const group = await prisma.languageGroup.findUnique({
      where: { id: groupId },
      include: {
        members: {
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
              },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
        spaces: {
          where: { isLive: true },
          take: 1,
          include: {
            host: { select: { username: true, displayName: true, isPlus: true, plusExpiresAt: true } },
            participants: {
              where: { lastSeenAt: { gte: new Date(Date.now() - 40_000) } },
              select: { id: true, role: true },
            },
          },
        },
      },
    });

    if (!group) throw new AppError(404, 'Group not found');

    const myMembership = group.members.find((m) => m.userId === userId);
    if (!myMembership && !group.isPublic) {
      throw new AppError(403, 'Join this private group with an invite code first.');
    }

    const msgRows = await prisma.groupMessage.findMany({
      where: { groupId },
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarKey: true,
            avatarUrl: true,
          },
        },
      },
    });

    const messages = msgRows.reverse().map((m) => {
      let text = '[Encrypted message unavailable]';
      try {
        text = decryptChatText({ ciphertext: m.ciphertext, iv: m.iv, authTag: m.authTag });
      } catch {}
      return {
        id: m.id,
        fromMe: m.senderId === userId,
        sender: m.sender,
        text,
        createdAt: m.createdAt.toISOString(),
      };
    });

    const live = group.spaces[0] || null;

    res.json({
      group: {
        id: group.id,
        name: group.name,
        description: group.description,
        languageCode: group.languageCode,
        languageLabel: LANG_LABELS[group.languageCode] || group.languageCode,
        isPublic: group.isPublic,
        inviteCode: myMembership ? group.inviteCode : null,
        isMember: Boolean(myMembership),
        myRole: myMembership?.role || null,
        memberCount: group.members.length,
      },
      members: group.members.map((m) => ({
        username: m.user.username,
        displayName: m.user.displayName,
        nativeLanguage: m.user.nativeLanguage,
        avatarKey: m.user.avatarKey,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        shinobiRank: getShinobiRank(m.user.xp),
      })),
      liveSpace: live
        ? {
            id: live.id,
            title: live.title,
            hostName: live.host.displayName,
            participantCount: Math.max(1, live.participants.length),
          }
        : null,
      messages,
    });
  } catch (err) {
    next(err);
  }
});

// Send encrypted message to group chat
groupsRouter.post('/:groupId/messages', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const groupId = String(req.params.groupId);
    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 500) {
      throw new AppError(400, 'Message must be 1 to 500 characters');
    }

    const membership = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
    if (!membership) {
      throw new AppError(403, 'Join this group first to send messages');
    }

    const encrypted = encryptChatText(text);
    const created = await prisma.groupMessage.create({
      data: {
        groupId,
        senderId: userId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarKey: true,
            avatarUrl: true,
          },
        },
      },
    });

    await prisma.languageGroup.update({
      where: { id: groupId },
      data: { updatedAt: new Date() },
    });

    res.status(201).json({
      id: created.id,
      fromMe: true,
      sender: created.sender,
      text,
      createdAt: created.createdAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// Start a Twitter/X Spaces-style Live Audio Space inside a group
groupsRouter.post('/:groupId/spaces/start', requireAuth, async (req, res, next) => {
  try {
    pruneSpaceSignals();
    const userId = req.user!.sub;
    const groupId = String(req.params.groupId);
    const rawTitle = String(req.body?.title || '').trim();

    const group = await prisma.languageGroup.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: { user: { select: { id: true, expoPushToken: true } } },
        },
      },
    });
    if (!group) throw new AppError(404, 'Group not found');

    const isMember = group.members.some((m) => m.userId === userId);
    if (!isMember) {
      throw new AppError(403, 'Join the group first to start a Live Space');
    }

    // Reuse existing live space if one is already active in this group
    let space = await prisma.audioSpace.findFirst({
      where: { groupId, isLive: true },
      orderBy: { startedAt: 'desc' },
    });

    if (!space) {
      const entitlements = await getUserEntitlements(userId);
      if (!entitlements.isPlus && (entitlements.dailySpacesRemaining ?? 0) <= 0) {
        res.status(403).json({
          error: `Free users can host ${FREE_DAILY_SPACES_HOSTED} Live Space per day. Upgrade to BhashaQuest Plus (₹99/mo) for unlimited Space hosting & a Pro Host badge!`,
          code: 'SPACE_HOST_LIMIT',
        });
        return;
      }

      if (!entitlements.isPlus) {
        await prisma.user.update({
          where: { id: userId },
          data: { dailySpacesHosted: { increment: 1 } },
        });
      }

      const title = rawTitle || `${group.name} Live Voice Practice 🎙️`;
      space = await prisma.audioSpace.create({
        data: {
          groupId,
          hostId: userId,
          title: title.slice(0, 80),
          languageCode: group.languageCode,
          isLive: true,
          participants: {
            create: {
              userId,
              role: 'HOST',
              isMuted: false,
              handRaised: false,
            },
          },
        },
      });
      spaceSignalStore.set(space.id, []);

      const host = await prisma.user.findUnique({
        where: { id: userId },
        select: { displayName: true, username: true },
      });

      // Notify other group members about the Live Space
      for (const m of group.members) {
        if (m.userId === userId) continue;
        void createAppNotification({
          userId: m.userId,
          actorId: userId,
          type: 'CALL',
          title: `🔴 Live Space in ${group.name}`,
          body: `${host?.displayName || 'A member'} started "${space.title}" — Tap to listen!`,
          data: { screen: 'AudioSpace', spaceId: space.id, title: space.title },
        });
        void sendExpoPush({
          to: m.user.expoPushToken,
          title: `🔴 Live Space • ${group.name}`,
          body: `${host?.displayName || 'A member'} is live: "${space.title}" — Tap to listen!`,
          channelId: 'calls',
          priority: 'high',
          data: { screen: 'AudioSpace', spaceId: space.id, title: space.title },
        });
      }
    } else {
      await prisma.audioSpaceParticipant.upsert({
        where: { spaceId_userId: { spaceId: space.id, userId } },
        update: { lastSeenAt: new Date() },
        create: {
          spaceId: space.id,
          userId,
          role: space.hostId === userId ? 'HOST' : 'LISTENER',
          isMuted: space.hostId !== userId,
        },
      });
    }

    res.status(201).json({
      space: {
        id: space.id,
        title: space.title,
        groupId: space.groupId,
        languageCode: space.languageCode,
        iceServers: getIceServers(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Join an existing Live Audio Space (auto-joins public group if needed)
groupsRouter.post('/spaces/:spaceId/join', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);

    const space = await prisma.audioSpace.findUnique({
      where: { id: spaceId },
      include: { group: true },
    });
    if (!space || !space.isLive) {
      throw new AppError(404, 'This Audio Space has ended');
    }

    const membership = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: space.groupId, userId } },
    });
    if (!membership) {
      if (!space.group.isPublic) {
        throw new AppError(403, 'Join this private group first to enter its Space');
      }
      await prisma.groupMember.create({
        data: { groupId: space.groupId, userId, role: 'MEMBER' },
      });
    }

    const participant = await prisma.audioSpaceParticipant.upsert({
      where: { spaceId_userId: { spaceId, userId } },
      update: { lastSeenAt: new Date() },
      create: {
        spaceId,
        userId,
        role: space.hostId === userId ? 'HOST' : 'LISTENER',
        isMuted: space.hostId !== userId,
      },
    });

    res.json({
      spaceId: space.id,
      title: space.title,
      groupName: space.group.name,
      languageLabel: LANG_LABELS[space.languageCode] || space.languageCode,
      myRole: participant.role,
      iceServers: getIceServers(),
    });
  } catch (err) {
    next(err);
  }
});

// Get live Space state (speakers, raised hands, listeners) + heartbeat
groupsRouter.get('/spaces/:spaceId', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - 40_000);

    const space = await prisma.audioSpace.findUnique({
      where: { id: spaceId },
      include: {
        group: { select: { id: true, name: true } },
        participants: {
          where: { lastSeenAt: { gte: staleCutoff } },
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
              },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    if (!space) {
      res.json({ ended: true });
      return;
    }

    if (!space.isLive) {
      res.json({ ended: true });
      return;
    }

    // Touch my heartbeat
    await prisma.audioSpaceParticipant
      .updateMany({
        where: { spaceId, userId },
        data: { lastSeenAt: now },
      })
      .catch(() => {});

    const me = space.participants.find((p) => p.userId === userId);
    const serializeP = (p: typeof space.participants[number]) => ({
      userId: p.userId,
      username: p.user.username,
      displayName: p.user.displayName,
      nativeLanguage: p.user.nativeLanguage,
      avatarKey: p.user.avatarKey,
      avatarUrl: p.user.avatarUrl,
      rankColor: getShinobiRank(p.user.xp).colorHex,
      role: p.role,
      handRaised: p.handRaised,
      isMuted: p.isMuted,
    });

    const speakers = space.participants
      .filter((p) => p.role === 'HOST' || p.role === 'SPEAKER')
      .map(serializeP);
    const listeners = space.participants
      .filter((p) => p.role === 'LISTENER')
      .map(serializeP);

    res.json({
      ended: false,
      space: {
        id: space.id,
        title: space.title,
        groupId: space.group.id,
        groupName: space.group.name,
        languageCode: space.languageCode,
        languageLabel: LANG_LABELS[space.languageCode] || space.languageCode,
        isHost: space.hostId === userId,
        myRole: me?.role || 'LISTENER',
        myHandRaised: me?.handRaised || false,
        myMuted: me?.isMuted ?? true,
        iceServers: getIceServers(),
      },
      speakers,
      listeners,
      raisedHands: listeners.filter((l) => l.handRaised),
    });
  } catch (err) {
    next(err);
  }
});

// Raise or lower hand to request speaking on Stage
groupsRouter.post('/spaces/:spaceId/hand', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const raised = Boolean(req.body?.raised);

    await prisma.audioSpaceParticipant.updateMany({
      where: { spaceId, userId },
      data: { handRaised: raised, lastSeenAt: new Date() },
    });
    res.json({ handRaised: raised });
  } catch (err) {
    next(err);
  }
});

// Update speaker mute indicator
groupsRouter.post('/spaces/:spaceId/mute', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const isMuted = Boolean(req.body?.isMuted);

    await prisma.audioSpaceParticipant.updateMany({
      where: { spaceId, userId },
      data: { isMuted, lastSeenAt: new Date() },
    });
    res.json({ isMuted });
  } catch (err) {
    next(err);
  }
});

// Host invites Listener to Stage (SPEAKER) or moves Speaker to Audience (LISTENER); Speaker can also step down
groupsRouter.post('/spaces/:spaceId/role', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const targetUsername = String(req.body?.username || '').trim();
    const nextRole = String(req.body?.role || '').toUpperCase();

    if (!['SPEAKER', 'LISTENER'].includes(nextRole)) {
      throw new AppError(400, 'Role must be SPEAKER or LISTENER');
    }

    const space = await prisma.audioSpace.findUnique({ where: { id: spaceId } });
    if (!space || !space.isLive) throw new AppError(404, 'Space not active');

    const target = await prisma.user.findUnique({
      where: { username: targetUsername },
      select: { id: true },
    });
    if (!target) throw new AppError(404, 'Participant not found');

    const isHost = space.hostId === userId;
    const isSelfStepDown = target.id === userId && nextRole === 'LISTENER';
    if (!isHost && !isSelfStepDown) {
      throw new AppError(403, 'Only the Space host can manage speakers');
    }

    await prisma.audioSpaceParticipant.updateMany({
      where: { spaceId, userId: target.id },
      data: {
        role: nextRole,
        handRaised: false,
        isMuted: nextRole === 'LISTENER',
        lastSeenAt: new Date(),
      },
    });

    res.json({ updated: true, role: nextRole });
  } catch (err) {
    next(err);
  }
});

// Leave a Space
groupsRouter.post('/spaces/:spaceId/leave', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);

    const space = await prisma.audioSpace.findUnique({ where: { id: spaceId } });
    await prisma.audioSpaceParticipant.deleteMany({ where: { spaceId, userId } });

    if (space && space.isLive) {
      const remaining = await prisma.audioSpaceParticipant.count({ where: { spaceId } });
      if (remaining === 0 || space.hostId === userId) {
        await prisma.audioSpace.update({
          where: { id: spaceId },
          data: { isLive: false, endedAt: new Date() },
        });
        spaceSignalStore.delete(spaceId);
      }
    }
    res.json({ left: true });
  } catch (err) {
    next(err);
  }
});

// Host ends the Space for everyone
groupsRouter.post('/spaces/:spaceId/end', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const space = await prisma.audioSpace.findUnique({ where: { id: spaceId } });
    if (!space) {
      res.json({ ended: true });
      return;
    }
    if (space.hostId !== userId) {
      throw new AppError(403, 'Only the host can end this Space');
    }
    await prisma.audioSpace.update({
      where: { id: spaceId },
      data: { isLive: false, endedAt: new Date() },
    });
    spaceSignalStore.delete(spaceId);
    res.json({ ended: true });
  } catch (err) {
    next(err);
  }
});

// Multi-peer WebRTC signaling POST (realtimeLimiter)
groupsRouter.post('/spaces/:spaceId/signal', realtimeLimiter, requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const { toUserId, type, payload } = req.body || {};
    if (!toUserId || !['offer', 'answer', 'ice'].includes(type)) {
      throw new AppError(400, 'Invalid signal');
    }

    const list = spaceSignalStore.get(spaceId) || [];
    const seq = list.length + 1;
    list.push({
      seq,
      fromUserId: userId,
      toUserId: String(toUserId),
      type,
      payload,
      createdAt: Date.now(),
    });
    // Cap memory per room to last 400 signals
    if (list.length > 400) list.splice(0, list.length - 400);
    spaceSignalStore.set(spaceId, list);

    res.status(201).json({ seq });
  } catch (err) {
    next(err);
  }
});

// Multi-peer WebRTC signaling GET + participant topology sync (realtimeLimiter)
groupsRouter.get('/spaces/:spaceId/signal', realtimeLimiter, requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.sub;
    const spaceId = String(req.params.spaceId);
    const after = Number(req.query.after || 0);
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - 40_000);

    const space = await prisma.audioSpace.findUnique({
      where: { id: spaceId },
      select: {
        isLive: true,
        participants: {
          where: { lastSeenAt: { gte: staleCutoff } },
          select: { userId: true, role: true },
        },
      },
    });

    if (!space || !space.isLive) {
      res.json({ ended: true, events: [], participants: [] });
      return;
    }

    await prisma.audioSpaceParticipant
      .updateMany({ where: { spaceId, userId }, data: { lastSeenAt: now } })
      .catch(() => {});

    const me = space.participants.find((p) => p.userId === userId);
    const list = spaceSignalStore.get(spaceId) || [];
    const events = list.filter((e) => e.seq > after && e.toUserId === userId);

    res.json({
      ended: false,
      myRole: me?.role || 'LISTENER',
      participants: space.participants,
      events,
    });
  } catch (err) {
    next(err);
  }
});
