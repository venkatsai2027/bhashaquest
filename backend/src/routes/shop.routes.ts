import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { shopPurchaseSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import { syncUserHearts } from '../services/gamification.service';
import { recordAudit } from '../services/auth.service';

export const shopRouter = Router();

const CATALOG = [
  {
    id: 'heart_refill',
    name: 'Heart Refill',
    icon: '❤️',
    description: 'Instantly restore your hearts back to full (5/5).',
    costGems: 30,
  },
  {
    id: 'streak_freeze',
    name: 'Streak Freeze',
    icon: '🧊',
    description: 'Protects your daily streak if you miss 1 day of practice (max 2).',
    costGems: 50,
  },
  {
    id: 'xp_boost',
    name: '2x XP Boost (15 min)',
    icon: '⚡',
    description: 'Earn double XP on every lesson for the next 15 minutes!',
    costGems: 40,
  },
] as const;

shopRouter.get('/catalog', requireAuth, async (req, res, next) => {
  try {
    const user = await syncUserHearts(req.user!.sub);
    const now = new Date();
    const xpBoostActive = Boolean(user.xpBoostUntil && user.xpBoostUntil > now);

    res.json({
      gems: user.gems,
      hearts: user.hearts,
      maxHearts: user.maxHearts,
      streakFreezes: user.streakFreezes,
      xpBoostActive,
      xpBoostUntil: xpBoostActive ? user.xpBoostUntil : null,
      items: CATALOG,
    });
  } catch (err) {
    next(err);
  }
});

shopRouter.post('/buy', requireAuth, validateBody(shopPurchaseSchema), async (req, res, next) => {
  try {
    const itemId = req.body.itemId as 'heart_refill' | 'streak_freeze' | 'xp_boost';
    const item = CATALOG.find((c) => c.id === itemId)!;

    const user = await syncUserHearts(req.user!.sub);
    if (user.gems < item.costGems) {
      throw new AppError(400, `Not enough Gems! You need ${item.costGems} 💎.`);
    }

    if (itemId === 'heart_refill' && user.hearts >= user.maxHearts) {
      throw new AppError(400, 'Your hearts are already full!');
    }
    if (itemId === 'streak_freeze' && user.streakFreezes >= 2) {
      throw new AppError(400, 'You already have the maximum 2 Streak Freezes equipped.');
    }

    const now = new Date();
    const updateData: Record<string, unknown> = {
      gems: { decrement: item.costGems },
    };

    if (itemId === 'heart_refill') {
      updateData.hearts = user.maxHearts;
      updateData.heartsRefilledAt = now;
    } else if (itemId === 'streak_freeze') {
      updateData.streakFreezes = { increment: 1 };
    } else if (itemId === 'xp_boost') {
      const baseTime =
        user.xpBoostUntil && user.xpBoostUntil > now ? user.xpBoostUntil.getTime() : now.getTime();
      updateData.xpBoostUntil = new Date(baseTime + 15 * 60_000);
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
      select: {
        gems: true,
        hearts: true,
        maxHearts: true,
        streakFreezes: true,
        xpBoostUntil: true,
      },
    });

    await recordAudit('SHOP_PURCHASE', user.id, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      details: { itemId, costGems: item.costGems },
    });

    res.json({
      message: `${item.name} activated!`,
      ...updated,
      xpBoostActive: Boolean(updated.xpBoostUntil && updated.xpBoostUntil > new Date()),
    });
  } catch (err) {
    next(err);
  }
});
