import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || v.startsWith('https://'), {
    message: 'URL must start with https://',
  })
  .optional();

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255).toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be 3–24 characters')
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  displayName: z.string().trim().min(1).max(60),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(255).toLowerCase(),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(512),
});

export const submitAnswerSchema = z.object({
  exerciseId: z.string().min(1).max(64),
  selectedAnswer: z.string().min(1).max(2000),
});

export const completeLessonSchema = z.object({
  correctCount: z.number().int().min(0).max(100),
  totalCount: z.number().int().min(1).max(100),
});

export const switchLanguageSchema = z.object({
  languageCode: z.string().trim().min(2).max(10).toLowerCase(),
});

export const shopPurchaseSchema = z.object({
  itemId: z.enum(['heart_refill', 'streak_freeze', 'xp_boost']),
});

export const updateSettingsSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  dailyXpGoal: z
    .number()
    .int()
    .refine((v) => [20, 50, 100, 150].includes(v), {
      message: 'Daily goal must be 20, 50, 100, or 150 XP',
    })
    .optional(),
  soundEnabled: z.boolean().optional(),
  hapticsEnabled: z.boolean().optional(),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  bio: z.string().trim().max(160).optional(),
  nativeLanguage: z.string().trim().max(40).optional(),
  avatarKey: z
    .enum([
      'flame_shinobi',
      'shadow_blade',
      'sakura_healer',
      'lightning_rogue',
      'mist_strategist',
      'sage_master',
    ])
    .optional(),
  avatarUrl: optionalHttpsUrl,
  favoriteSongTitle: z.string().trim().max(80).optional(),
  favoriteSongArtist: z.string().trim().max(80).optional(),
  favoriteSongUrl: optionalHttpsUrl,
});

export const followFriendSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Enter a valid username'),
});

export const sendChatMessageSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(500, 'Max 500 characters'),
});
