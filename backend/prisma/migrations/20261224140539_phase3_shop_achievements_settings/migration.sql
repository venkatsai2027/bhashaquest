-- AlterTable
ALTER TABLE "User" ADD COLUMN     "hapticsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "streakFreezes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "xpBoostUntil" TIMESTAMP(3);
