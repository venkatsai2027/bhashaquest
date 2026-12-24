import crypto from 'crypto';
import { env } from '../config/env';
import { prisma } from '../db/prisma';

const ALGORITHM = 'aes-256-gcm';
export const CHAT_TTL_MINUTES = 30;
export const CHAT_TTL_MS = CHAT_TTL_MINUTES * 60 * 1000;

// Derive a dedicated 32-byte encryption key using scrypt.
// Supports optional CHAT_ENCRYPTION_KEY env var and falls back safely to JWT_ACCESS_SECRET.
const rawSecret = process.env.CHAT_ENCRYPTION_KEY || env.JWT_ACCESS_SECRET;
const derivedKey = crypto.scryptSync(rawSecret, 'bhashaquest-disappearing-chat-v1', 32);

export function encryptChatText(plaintext: string): {
  ciphertext: string;
  iv: string;
  authTag: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, derivedKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptChatText(payload: {
  ciphertext: string;
  iv: string;
  authTag: string;
}): string {
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    derivedKey,
    Buffer.from(payload.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export async function purgeExpiredChatMessages(): Promise<number> {
  const result = await prisma.chatMessage.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
  return result.count;
}

let cleanupStarted = false;
export function startChatCleanupWorker(): void {
  if (cleanupStarted) return;
  cleanupStarted = true;
  const timer = setInterval(() => {
    purgeExpiredChatMessages().catch(() => {
      // ignore transient DB error during background sweep
    });
  }, 60_000);
  timer.unref();
}
