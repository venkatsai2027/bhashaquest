import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { submitAnswerSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';
import { verifyExerciseAnswer } from '../services/answerCheck.service';

export const practiceRouter = Router();

interface GuidebookShape {
  tip?: string;
  phrases?: Array<{ script: string; transliteration: string; meaning: string }>;
}

// Practice Hub summary: mistake count + unlocked vocabulary deck + completed lessons
practiceRouter.get('/hub', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });

    const [mistakeCount, language] = await Promise.all([
      prisma.userMistake.count({
        where: {
          userId: user.id,
          resolved: false,
          exercise: { lesson: { unit: { language: { code: user.activeLanguageCode } } } },
        },
      }),
      prisma.language.findUnique({
        where: { code: user.activeLanguageCode },
        include: {
          units: {
            orderBy: { orderIndex: 'asc' },
            include: {
              lessons: {
                orderBy: { orderIndex: 'asc' },
                include: {
                  progress: {
                    where: { userId: user.id, completed: true },
                    select: { bestAccuracy: true },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const words: Array<{
      script: string;
      transliteration: string;
      meaning: string;
      unitTitle: string;
    }> = [];
    const completedLessons: Array<{
      id: string;
      title: string;
      bestAccuracy: number;
    }> = [];

    let previousLessonCompleted = true;

    for (const unit of language?.units ?? []) {
      let unitUnlocked = false;
      for (const l of unit.lessons) {
        const completed = l.progress.length > 0;
        const unlocked = completed || previousLessonCompleted;
        if (unlocked) unitUnlocked = true;
        if (completed) {
          completedLessons.push({
            id: l.id,
            title: l.title,
            bestAccuracy: l.progress[0].bestAccuracy,
          });
        }
        previousLessonCompleted = completed;
      }

      // Only expose vocabulary words from units the learner has actually unlocked
      if (unitUnlocked) {
        const gb = unit.guidebookJson as GuidebookShape | null;
        if (gb?.phrases) {
          for (const p of gb.phrases) {
            words.push({ ...p, unitTitle: unit.title });
          }
        }
      }
    }

    res.json({
      ttsLocale: language?.ttsLocale ?? 'kn-IN',
      mistakeCount,
      wordCount: words.length,
      words,
      completedLessons,
    });
  } catch (err) {
    next(err);
  }
});

// Fetch unresolved mistakes for a stress-free review session (no heart loss)
practiceRouter.get('/mistakes', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.sub },
      select: { activeLanguageCode: true },
    });
    const mistakes = await prisma.userMistake.findMany({
      where: {
        userId: req.user!.sub,
        resolved: false,
        exercise: { lesson: { unit: { language: { code: user.activeLanguageCode } } } },
      },
      orderBy: { lastMissedAt: 'desc' },
      take: 10,
      include: {
        exercise: {
          include: {
            lesson: {
              include: { unit: { include: { language: { select: { ttsLocale: true } } } } },
            },
          },
        },
      },
    });

    if (mistakes.length === 0) {
      throw new AppError(404, 'No mistakes to review right now—great job!');
    }

    const ttsLocale = mistakes[0].exercise.lesson.unit.language.ttsLocale;

    res.json({
      id: 'mistakes-review',
      title: 'Mistake Review',
      xpReward: mistakes.length * 5,
      ttsLocale,
      exercises: mistakes.map((m, idx) => ({
        id: m.exercise.id,
        type: m.exercise.type,
        orderIndex: idx + 1,
        promptText: m.exercise.promptText,
        targetScript: m.exercise.targetScript,
        transliteration: m.exercise.transliteration,
        ttsText: m.exercise.ttsText,
        options: m.exercise.optionsJson,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Verify a mistake review answer (marks resolved + awards +5 XP, never loses hearts)
practiceRouter.post(
  '/mistakes/check',
  requireAuth,
  validateBody(submitAnswerSchema),
  async (req, res, next) => {
    try {
      const exercise = await prisma.exercise.findUnique({
        where: { id: req.body.exerciseId },
      });
      if (!exercise) {
        throw new AppError(404, 'Exercise not found');
      }

      const isCorrect = verifyExerciseAnswer(
        exercise.type,
        exercise.correctAnswer,
        req.body.selectedAnswer
      );

      if (isCorrect) {
        await prisma.$transaction([
          prisma.userMistake.updateMany({
            where: { userId: req.user!.sub, exerciseId: exercise.id },
            data: { resolved: true },
          }),
          prisma.user.update({
            where: { id: req.user!.sub },
            data: { xp: { increment: 5 } },
          }),
        ]);
      }

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: req.user!.sub },
        select: { hearts: true },
      });

      const displayCorrect =
        exercise.type === 'MATCH_PAIRS' ? 'All matching pairs' : exercise.correctAnswer;

      res.json({
        correct: isCorrect,
        correctAnswer: displayCorrect,
        explanation: exercise.explanation,
        heartsRemaining: user.hearts,
      });
    } catch (err) {
      next(err);
    }
  }
);
