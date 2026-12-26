import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

// General API limiter — generous for mobile apps, skipping high-frequency realtime endpoints
export const generalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: Math.max(env.RATE_LIMIT_MAX_REQUESTS, 1000),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    const p = req.path || '';
    return (
      p === '/health' ||
      p.includes('/call/signal') ||
      p.includes('/voice-bridge') ||
      p.includes('/space-bridge') ||
      p.includes('/spaces/') && p.endsWith('/signal') ||
      p === '/api/notifications/summary' ||
      p.includes('/match/status')
    );
  },
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

// High-throughput limiter for WebRTC signaling & live notification/space polling
export const realtimeLimiter = rateLimit({
  windowMs: 60_000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Realtime limit reached. Retrying shortly.' },
});

// Brute-force protection for login/register (does not block silent token refresh)
export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: Math.max(env.AUTH_RATE_LIMIT_MAX_REQUESTS, 40),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
});
