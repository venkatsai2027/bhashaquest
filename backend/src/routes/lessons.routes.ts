import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { completeLessonSchema, submitAnswerSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import { calculateUpdatedStreak, syncUserHearts } from '../services/gamification.service';
import { verifyExerciseAnswer } from '../services/answerCheck.service';

export const lessonsRouter = Router();

function isSameUtcDay(a: Date | null, b: Date): boolean {
  if (!a) return false;
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

// Strict server-side sequential lock: a lesson is unlocked only if it is the
// first lesson in the course, already completed, or the immediately preceding
// lesson in the course order is completed.
async function assertLessonUnlocked(userId: string, lessonId: string): Promise<void> {
  const target = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, unit: { select: { languageId: true } } },
  });
  if (!target) {
    throw new AppError(404, 'Lesson not found');
  }

  const units = await prisma.unit.findMany({
    where: { languageId: target.unit.languageId },
    orderBy: { orderIndex: 'asc' },
    select: {
      lessons: {
        orderBy: { orderIndex: 'asc' },
        select: {
          id: true,
          progress: {
            where: { userId },
            select: { completed: true },
          },
        },
      },
    },
  });

  let previousCompleted = true;
  for (const unit of units) {
    for (const lesson of unit.lessons) {
      const completed = lesson.progress[0]?.completed ?? false;
      const unlocked = completed || previousCompleted;
      if (lesson.id === lessonId) {
        if (!unlocked) {
          throw new AppError(
            403,
            'Lesson locked! Complete the previous lesson on your path first.'
          );
        }
        return;
      }
      previousCompleted = completed;
    }
  }
}

lessonsRouter.get('/:lessonId', requireAuth, async (req, res, next) => {
  try {
    await assertLessonUnlocked(req.user!.sub, String(req.params.lessonId));

    const user = await syncUserHearts(req.user!.sub);
    if (user.hearts <= 0) {
      throw new AppError(403, 'Out of hearts! Refill in the Gem Shop or practice in Practice Hub.');
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: String(req.params.lessonId) },
      include: {
        unit: { include: { language: { select: { ttsLocale: true, name: true } } } },
        exercises: {
          orderBy: { orderIndex: 'asc' },
          select: {
            id: true,
            type: true,
            orderIndex: true,
            promptText: true,
            targetScript: true,
            transliteration: true,
            ttsText: true,
            optionsJson: true,
          },
        },
      },
    });

    if (!lesson) {
      throw new AppError(404, 'Lesson not found');
    }

    res.json({
      id: lesson.id,
      title: lesson.title,
      xpReward: lesson.xpReward,
      ttsLocale: lesson.unit.language.ttsLocale,
      hearts: user.hearts,
      exercises: lesson.exercises.map((e) => ({
        ...e,
        options: e.optionsJson,
      })),
    });
  } catch (err) {
    next(err);
  }
});

lessonsRouter.post(
  '/:lessonId/check',
  requireAuth,
  validateBody(submitAnswerSchema),
  async (req, res, next) => {
    try {
      await assertLessonUnlocked(req.user!.sub, String(req.params.lessonId));

      const exercise = await prisma.exercise.findFirst({
        where: { id: req.body.exerciseId, lessonId: String(req.params.lessonId) },
      });

      if (!exercise) {
        throw new AppError(404, 'Exercise not found in this lesson');
      }

      const isCorrect = verifyExerciseAnswer(
        exercise.type,
        exercise.correctAnswer,
        req.body.selectedAnswer
      );

      const syncedUser = await syncUserHearts(req.user!.sub);
      let currentHearts = syncedUser.hearts;

      if (!isCorrect) {
        await prisma.userMistake.upsert({
          where: {
            userId_exerciseId: { userId: syncedUser.id, exerciseId: exercise.id },
          },
          update: {
            wrongCount: { increment: 1 },
            resolved: false,
            lastMissedAt: new Date(),
          },
          create: {
            userId: syncedUser.id,
            exerciseId: exercise.id,
            wrongCount: 1,
            resolved: false,
          },
        });

        if (syncedUser.hearts > 0) {
          const updated = await prisma.user.update({
            where: { id: syncedUser.id },
            data: {
              hearts: syncedUser.hearts - 1,
              heartsRefilledAt:
                syncedUser.hearts === syncedUser.maxHearts
                  ? new Date()
                  : syncedUser.heartsRefilledAt,
            },
            select: { hearts: true },
          });
          currentHearts = updated.hearts;
        }
      } else {
        await prisma.userMistake.updateMany({
          where: { userId: syncedUser.id, exerciseId: exercise.id, resolved: false },
          data: { resolved: true },
        });
      }

      const displayCorrect =
        exercise.type === 'MATCH_PAIRS' ? 'All matching pairs' : exercise.correctAnswer;

      res.json({
        correct: isCorrect,
        correctAnswer: displayCorrect,
        explanation: exercise.explanation,
        heartsRemaining: currentHearts,
      });
    } catch (err) {
      next(err);
    }
  }
);

lessonsRouter.post(
  '/:lessonId/complete',
  requireAuth,
  validateBody(completeLessonSchema),
  async (req, res, next) => {
    try {
      await assertLessonUnlocked(req.user!.sub, String(req.params.lessonId));

      const lesson = await prisma.lesson.findUnique({ where: { id: String(req.params.lessonId) } });
      if (!lesson) {
        throw new AppError(404, 'Lesson not found');
      }

      const accuracy = Math.min(
        100,
        Math.round((req.body.correctCount / req.body.totalCount) * 100)
      );

      const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
      const now = new Date();
      const { currentStreak, longestStreak, consumedFreeze } = calculateUpdatedStreak(
        user.lastPracticedDate,
        user.currentStreak,
        user.longestStreak,
        user.streakFreezes
      );

      const baseXp = accuracy >= 60 ? lesson.xpReward : Math.round(lesson.xpReward / 2);
      const boostActive = Boolean(user.xpBoostUntil && user.xpBoostUntil > now);
      const xpEarned = boostActive ? baseXp * 2 : baseXp;
      const gemsEarned = accuracy === 100 ? 15 : 10;

      const nextDailyXp = isSameUtcDay(user.dailyXpDate, now)
        ? user.dailyXpEarned + xpEarned
        : xpEarned;

      const existingProgress = await prisma.lessonProgress.findUnique({
        where: { userId_lessonId: { userId: user.id, lessonId: lesson.id } },
      });
      const bestAccuracy = Math.max(existingProgress?.bestAccuracy ?? 0, accuracy);

      const [updatedUser] = await prisma.$transaction([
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
          select: {
            xp: true,
            gems: true,
            streakFreezes: true,
            dailyXpEarned: true,
            dailyXpGoal: true,
            hearts: true,
            currentStreak: true,
            longestStreak: true,
          },
        }),
        prisma.lessonProgress.upsert({
          where: { userId_lessonId: { userId: user.id, lessonId: lesson.id } },
          update: {
            completed: true,
            attempts: { increment: 1 },
            bestAccuracy,
            completedAt: now,
          },
          create: {
            userId: user.id,
            lessonId: lesson.id,
            completed: true,
            attempts: 1,
            bestAccuracy,
            completedAt: now,
          },
        }),
      ]);

      res.json({
        xpEarned,
        boostApplied: boostActive,
        gemsEarned,
        accuracy,
        userStats: updatedUser,
      });
    } catch (err) {
      next(err);
    }
  }
);
