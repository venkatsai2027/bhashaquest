import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { switchLanguageSchema } from '../validators/schemas';
import { AppError } from '../middleware/errorHandler';

export const coursesRouter = Router();

coursesRouter.get('/languages', requireAuth, async (_req, res, next) => {
  try {
    const languages = await prisma.language.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        nativeName: true,
        ttsLocale: true,
      },
    });
    res.json({ languages });
  } catch (err) {
    next(err);
  }
});

coursesRouter.patch(
  '/languages/active',
  requireAuth,
  validateBody(switchLanguageSchema),
  async (req, res, next) => {
    try {
      const lang = await prisma.language.findUnique({
        where: { code: req.body.languageCode },
      });
      if (!lang || !lang.isActive) {
        throw new AppError(404, 'Requested language is not available yet');
      }

      const updated = await prisma.user.update({
        where: { id: req.user!.sub },
        data: { activeLanguageCode: lang.code },
        select: { activeLanguageCode: true },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// Course tree with strict sequential unit & lesson locking
coursesRouter.get('/:languageCode', requireAuth, async (req, res, next) => {
  try {
    const language = await prisma.language.findUnique({
      where: { code: String(req.params.languageCode).toLowerCase() },
      include: {
        units: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
              include: {
                progress: {
                  where: { userId: req.user!.sub },
                  select: { completed: true, bestAccuracy: true },
                },
                _count: { select: { exercises: true } },
              },
            },
          },
        },
      },
    });

    if (!language) {
      throw new AppError(404, 'Course not found');
    }

    let previousLessonCompleted = true;
    let activeAssigned = false;
    let completedLessonsCount = 0;
    let totalLessonsCount = 0;
    let completedUnitsCount = 0;

    const units = language.units.map((u) => {
      const mappedLessons = u.lessons.map((l) => {
        totalLessonsCount += 1;
        const completed = l.progress[0]?.completed ?? false;
        if (completed) completedLessonsCount += 1;

        const unlocked = completed || previousLessonCompleted;
        const isCurrent = unlocked && !completed && !activeAssigned;
        if (isCurrent) activeAssigned = true;
        previousLessonCompleted = completed;

        return {
          id: l.id,
          title: l.title,
          description: l.description,
          orderIndex: l.orderIndex,
          xpReward: l.xpReward,
          exerciseCount: l._count.exercises,
          completed,
          unlocked,
          isCurrent,
          bestAccuracy: l.progress[0]?.bestAccuracy ?? 0,
        };
      });

      const unitUnlocked = mappedLessons.some((l) => l.unlocked);
      const unitCompleted =
        mappedLessons.length > 0 && mappedLessons.every((l) => l.completed);
      if (unitCompleted) completedUnitsCount += 1;

      return {
        id: u.id,
        title: u.title,
        description: u.description,
        colorHex: u.colorHex,
        orderIndex: u.orderIndex,
        unlocked: unitUnlocked,
        completed: unitCompleted,
        guidebook: unitUnlocked ? (u.guidebookJson ?? null) : null,
        lessons: mappedLessons,
      };
    });

    res.json({
      language: {
        code: language.code,
        name: language.name,
        nativeName: language.nativeName,
        ttsLocale: language.ttsLocale,
      },
      progressSummary: {
        completedUnits: completedUnitsCount,
        totalUnits: units.length,
        completedLessons: completedLessonsCount,
        totalLessons: totalLessonsCount,
      },
      units,
    });
  } catch (err) {
    next(err);
  }
});
