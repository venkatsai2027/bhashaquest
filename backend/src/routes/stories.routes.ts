import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { calculateUpdatedStreak } from '../services/gamification.service';

export const storiesRouter = Router();

function isSameUtcDay(a: Date | null, b: Date): boolean {
  if (!a) return false;
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

// Story 1 unlocks after completing Unit 1, Story 2 after Unit 3, ..., Story 10 after Unit 19
function requiredUnitsForStory(orderIndex: number): number {
  return Math.max(1, orderIndex * 2 - 1);
}

async function countCompletedUnits(userId: string, languageId: string): Promise<number> {
  const units = await prisma.unit.findMany({
    where: { languageId },
    select: {
      lessons: {
        select: {
          progress: {
            where: { userId, completed: true },
            select: { id: true },
          },
        },
      },
    },
  });

  let completedUnits = 0;
  for (const unit of units) {
    if (unit.lessons.length > 0 && unit.lessons.every((l) => l.progress.length > 0)) {
      completedUnits += 1;
    }
  }
  return completedUnits;
}

storiesRouter.get('/detail/:storyId', requireAuth, async (req, res, next) => {
  try {
    const story = await prisma.story.findUnique({
      where: { id: String(req.params.storyId) },
      include: { language: { select: { id: true, ttsLocale: true, name: true } } },
    });
    if (!story) {
      throw new AppError(404, 'Story not found');
    }

    const completedUnits = await countCompletedUnits(req.user!.sub, story.languageId);
    const reqUnits = requiredUnitsForStory(story.orderIndex);
    if (completedUnits < reqUnits) {
      throw new AppError(
        403,
        `Story locked! Complete Unit ${reqUnits} on your learning path to unlock this story.`
      );
    }

    res.json({
      id: story.id,
      title: story.title,
      nativeTitle: story.nativeTitle,
      subtitle: story.subtitle,
      emoji: story.emoji,
      xpReward: story.xpReward,
      ttsLocale: story.language.ttsLocale,
      dialogue: story.dialogueJson,
    });
  } catch (err) {
    next(err);
  }
});

storiesRouter.get('/:languageCode', requireAuth, async (req, res, next) => {
  try {
    const language = await prisma.language.findUnique({
      where: { code: String(req.params.languageCode).toLowerCase() },
      include: {
        stories: {
          orderBy: { orderIndex: 'asc' },
          include: {
            progress: {
              where: { userId: req.user!.sub },
              select: { completed: true },
            },
          },
        },
      },
    });

    if (!language) {
      res.json({ stories: [] });
      return;
    }

    const completedUnits = await countCompletedUnits(req.user!.sub, language.id);

    res.json({
      stories: language.stories.map((s) => {
        const reqUnits = requiredUnitsForStory(s.orderIndex);
        const completed = s.progress[0]?.completed ?? false;
        const unlocked = completed || completedUnits >= reqUnits;
        return {
          id: s.id,
          title: s.title,
          nativeTitle: s.nativeTitle,
          subtitle: s.subtitle,
          emoji: s.emoji,
          xpReward: s.xpReward,
          completed,
          unlocked,
          requiredUnits: reqUnits,
          unlockHint: unlocked ? null : `Complete Unit ${reqUnits} to unlock`,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

storiesRouter.post('/:storyId/complete', requireAuth, async (req, res, next) => {
  try {
    const story = await prisma.story.findUnique({ where: { id: String(req.params.storyId) } });
    if (!story) {
      throw new AppError(404, 'Story not found');
    }

    const completedUnits = await countCompletedUnits(req.user!.sub, story.languageId);
    const reqUnits = requiredUnitsForStory(story.orderIndex);
    if (completedUnits < reqUnits) {
      throw new AppError(403, `Story locked! Complete Unit ${reqUnits} first.`);
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
    const now = new Date();
    const { currentStreak, longestStreak, consumedFreeze } = calculateUpdatedStreak(
      user.lastPracticedDate,
      user.currentStreak,
      user.longestStreak,
      user.streakFreezes
    );

    const boostActive = Boolean(user.xpBoostUntil && user.xpBoostUntil > now);
    const xpEarned = boostActive ? story.xpReward * 2 : story.xpReward;
    const gemsEarned = 15;
    const nextDailyXp = isSameUtcDay(user.dailyXpDate, now)
      ? user.dailyXpEarned + xpEarned
      : xpEarned;

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          xp: { increment: xpEarned },
          gems: { increment: gemsEarned },
          streakFreezes: consumedFreeze ? { decrement: 1 } : undefined,
          dailyXpEarned: nextDailyXp,
          dailyXpDate: now,
          currentStreak,
          longestStreak,
          lastPracticedDate: now,
        },
      }),
      prisma.storyProgress.upsert({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
        update: { completed: true, completedAt: now },
        create: { userId: user.id, storyId: story.id, completed: true, completedAt: now },
      }),
    ]);

    res.json({ xpEarned, gemsEarned, boostApplied: boostActive });
  } catch (err) {
    next(err);
  }
});
