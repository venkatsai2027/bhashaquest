import argon2 from 'argon2';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';

const MAX_FAILED_LOGINS = 8;
const LOCKOUT_MINUTES = 10;

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(userId: string, email: string): string {
  // Enforce a long-lived session (minimum 30d unless overridden to something longer)
  const expiresIn =
    env.JWT_ACCESS_EXPIRES_IN === '15m' ? '30d' : env.JWT_ACCESS_EXPIRES_IN;
  return jwt.sign(
    { sub: userId, email, type: 'access' },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: expiresIn as jwt.SignOptions['expiresIn'],
    }
  );
}

async function issueRefreshToken(
  userId: string,
  familyId: string,
  meta: { ipAddress?: string; userAgent?: string }
): Promise<string> {
  const rawToken = crypto.randomBytes(48).toString('base64url');
  const expiresDays = Math.max(env.JWT_REFRESH_EXPIRES_DAYS, 90);
  const expiresAt = new Date(Date.now() + expiresDays * 86_400_000);

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(rawToken),
      familyId,
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });

  return rawToken;
}

export async function recordAudit(
  event: string,
  userId: string | null,
  meta: { ipAddress?: string; userAgent?: string; details?: Record<string, unknown> }
): Promise<void> {
  await prisma.securityAuditLog.create({
    data: {
      userId,
      event,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: meta.details as object | undefined,
    },
  });
}

export async function registerUser(
  input: { email: string; username: string; displayName: string; password: string },
  meta: { ipAddress?: string; userAgent?: string }
) {
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, { username: input.username }] },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(409, 'An account with that email or username already exists');
  }

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const user = await prisma.user.create({
    data: {
      email: input.email,
      username: input.username,
      displayName: input.displayName,
      passwordHash,
    },
    select: {
      id: true,
      email: true,
      username: true,
      displayName: true,
      activeLanguageCode: true,
      xp: true,
      gems: true,
      hearts: true,
      currentStreak: true,
    },
  });

  const familyId = crypto.randomUUID();
  const accessToken = signAccessToken(user.id, user.email);
  const refreshToken = await issueRefreshToken(user.id, familyId, meta);

  await recordAudit('USER_REGISTERED', user.id, meta);

  return { user, accessToken, refreshToken };
}

export async function loginUser(
  input: { email: string; password: string },
  meta: { ipAddress?: string; userAgent?: string }
) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  if (!user) {
    await recordAudit('LOGIN_FAILED_UNKNOWN_EMAIL', null, meta);
    throw new AppError(401, 'Invalid email or password');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordAudit('LOGIN_BLOCKED_LOCKED', user.id, meta);
    throw new AppError(423, 'Account temporarily locked due to failed logins. Try again in a few minutes.');
  }

  const valid = await argon2.verify(user.passwordHash, input.password);
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const lockedUntil =
      nextAttempts >= MAX_FAILED_LOGINS
        ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
        : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil,
      },
    });

    await recordAudit('LOGIN_FAILED_BAD_PASSWORD', user.id, {
      ...meta,
      details: { attempts: nextAttempts, locked: Boolean(lockedUntil) },
    });

    throw new AppError(401, 'Invalid email or password');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });

  const familyId = crypto.randomUUID();
  const accessToken = signAccessToken(user.id, user.email);
  const refreshToken = await issueRefreshToken(user.id, familyId, meta);

  await recordAudit('LOGIN_SUCCESS', user.id, meta);

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      nativeLanguage: user.nativeLanguage,
      avatarKey: user.avatarKey,
      avatarUrl: user.avatarUrl,
      activeLanguageCode: user.activeLanguageCode,
      xp: user.xp,
      gems: user.gems,
      hearts: user.hearts,
      currentStreak: user.currentStreak,
    },
    accessToken,
    refreshToken,
  };
}

// Refresh Token Rotation with benign concurrent-request grace window
export async function rotateRefreshToken(
  rawToken: string,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const tokenHash = hashToken(rawToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!stored) {
    throw new AppError(401, 'Invalid refresh token');
  }

  if (stored.isRevoked) {
    // Allow a 30-second grace window when parallel mobile requests race to refresh
    const recentSibling = await prisma.refreshToken.findFirst({
      where: {
        familyId: stored.familyId,
        isRevoked: false,
        createdAt: { gte: new Date(Date.now() - 30_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recentSibling) {
      const newAccessToken = signAccessToken(stored.user.id, stored.user.email);
      const newRefreshToken = await issueRefreshToken(stored.user.id, stored.familyId, meta);
      return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    }

    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId },
      data: { isRevoked: true },
    });
    await recordAudit('REFRESH_TOKEN_REUSE_DETECTED', stored.userId, meta);
    throw new AppError(401, 'Session expired. Please sign in again.');
  }

  if (stored.expiresAt < new Date()) {
    throw new AppError(401, 'Refresh token expired');
  }

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { isRevoked: true },
  });

  const newAccessToken = signAccessToken(stored.user.id, stored.user.email);
  const newRefreshToken = await issueRefreshToken(stored.user.id, stored.familyId, meta);

  return { accessToken: newAccessToken, refreshToken: newRefreshToken };
}

export async function logoutUser(rawToken: string, userId: string) {
  const tokenHash = hashToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, userId },
    data: { isRevoked: true },
  });
}
