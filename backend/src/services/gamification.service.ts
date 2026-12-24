import { prisma } from '../db/prisma';

const HEART_REFILL_MINUTES = 30;

export async function syncUserHearts(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (user.hearts >= user.maxHearts) {
    return user;
  }

  const elapsedMs = Date.now() - user.heartsRefilledAt.getTime();
  const heartsToRestore = Math.floor(elapsedMs / (HEART_REFILL_MINUTES * 60_000));

  if (heartsToRestore <= 0) {
    return user;
  }

  const nextHearts = Math.min(user.maxHearts, user.hearts + heartsToRestore);
  return prisma.user.update({
    where: { id: userId },
    data: {
      hearts: nextHearts,
      heartsRefilledAt: new Date(),
    },
  });
}

/**
 * Updates daily streak, automatically consuming a Streak Freeze if 1 day was missed.
 */
export function calculateUpdatedStreak(
  lastPracticedDate: Date | null,
  currentStreak: number,
  longestStreak: number,
  streakFreezes = 0
): { currentStreak: number; longestStreak: number; consumedFreeze: boolean } {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  if (!lastPracticedDate) {
    return {
      currentStreak: 1,
      longestStreak: Math.max(1, longestStreak),
      consumedFreeze: false,
    };
  }

  const lastUtc = Date.UTC(
    lastPracticedDate.getUTCFullYear(),
    lastPracticedDate.getUTCMonth(),
    lastPracticedDate.getUTCDate()
  );

  const dayDiff = Math.round((todayUtc - lastUtc) / 86_400_000);

  if (dayDiff === 0) {
    return { currentStreak, longestStreak, consumedFreeze: false };
  }
  if (dayDiff === 1) {
    const next = currentStreak + 1;
    return {
      currentStreak: next,
      longestStreak: Math.max(next, longestStreak),
      consumedFreeze: false,
    };
  }
  if (dayDiff === 2 && streakFreezes > 0) {
    const next = currentStreak + 1;
    return {
      currentStreak: next,
      longestStreak: Math.max(next, longestStreak),
      consumedFreeze: true,
    };
  }
  return {
    currentStreak: 1,
    longestStreak: Math.max(1, longestStreak),
    consumedFreeze: false,
  };
}
