import { PrismaClient, ExerciseType } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

interface SeedExercise {
  orderIndex: number;
  type: ExerciseType;
  promptText: string;
  targetScript: string | null;
  transliteration: string | null;
  ttsText: string | null;
  options: unknown;
  correctAnswer: string;
  explanation: string;
}

interface SeedLesson {
  orderIndex: number;
  title: string;
  description: string;
  xpReward: number;
  exercises: SeedExercise[];
}

interface SeedUnit {
  orderIndex: number;
  title: string;
  description: string;
  colorHex: string;
  guidebook?: object;
  lessons: SeedLesson[];
}

interface SeedLanguage {
  code: string;
  name: string;
  nativeName: string;
  ttsLocale: string;
  isActive: boolean;
  sortOrder: number;
  units: SeedUnit[];
}

interface SeedStoriesFile {
  languageCode: string;
  stories: Array<{
    orderIndex: number;
    title: string;
    nativeTitle: string;
    subtitle: string;
    emoji: string;
    xpReward: number;
    dialogue: unknown;
  }>;
}

async function seedLanguageFile(filePath: string) {
  const langData: SeedLanguage = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

  const language = await prisma.language.upsert({
    where: { code: langData.code },
    update: {
      name: langData.name,
      nativeName: langData.nativeName,
      ttsLocale: langData.ttsLocale,
      isActive: langData.isActive,
      sortOrder: langData.sortOrder,
    },
    create: {
      code: langData.code,
      name: langData.name,
      nativeName: langData.nativeName,
      ttsLocale: langData.ttsLocale,
      isActive: langData.isActive,
      sortOrder: langData.sortOrder,
    },
  });

  for (const unitData of langData.units) {
    const unit = await prisma.unit.upsert({
      where: {
        languageId_orderIndex: { languageId: language.id, orderIndex: unitData.orderIndex },
      },
      update: {
        title: unitData.title,
        description: unitData.description,
        colorHex: unitData.colorHex,
        guidebookJson: (unitData.guidebook ?? null) as object | undefined,
      },
      create: {
        languageId: language.id,
        title: unitData.title,
        description: unitData.description,
        orderIndex: unitData.orderIndex,
        colorHex: unitData.colorHex,
        guidebookJson: (unitData.guidebook ?? null) as object | undefined,
      },
    });

    for (const lessonData of unitData.lessons) {
      const lesson = await prisma.lesson.upsert({
        where: {
          unitId_orderIndex: { unitId: unit.id, orderIndex: lessonData.orderIndex },
        },
        update: {
          title: lessonData.title,
          description: lessonData.description,
          xpReward: lessonData.xpReward,
        },
        create: {
          unitId: unit.id,
          title: lessonData.title,
          description: lessonData.description,
          orderIndex: lessonData.orderIndex,
          xpReward: lessonData.xpReward,
        },
      });

      for (const ex of lessonData.exercises) {
        await prisma.exercise.upsert({
          where: {
            lessonId_orderIndex: { lessonId: lesson.id, orderIndex: ex.orderIndex },
          },
          update: {
            type: ex.type,
            promptText: ex.promptText,
            targetScript: ex.targetScript,
            transliteration: ex.transliteration,
            ttsText: ex.ttsText,
            optionsJson: ex.options as object,
            correctAnswer: ex.correctAnswer,
            explanation: ex.explanation,
          },
          create: {
            lessonId: lesson.id,
            type: ex.type,
            orderIndex: ex.orderIndex,
            promptText: ex.promptText,
            targetScript: ex.targetScript,
            transliteration: ex.transliteration,
            ttsText: ex.ttsText,
            optionsJson: ex.options as object,
            correctAnswer: ex.correctAnswer,
            explanation: ex.explanation,
          },
        });
      }
    }
  }

  console.log(`Seeded language: ${langData.name} (${langData.nativeName})`);
}

async function seedStoriesFile(filePath: string) {
  const data: SeedStoriesFile = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const language = await prisma.language.findUnique({ where: { code: data.languageCode } });
  if (!language) return;

  for (const s of data.stories) {
    await prisma.story.upsert({
      where: {
        languageId_orderIndex: { languageId: language.id, orderIndex: s.orderIndex },
      },
      update: {
        title: s.title,
        nativeTitle: s.nativeTitle,
        subtitle: s.subtitle,
        emoji: s.emoji,
        xpReward: s.xpReward,
        dialogueJson: s.dialogue as object,
      },
      create: {
        languageId: language.id,
        orderIndex: s.orderIndex,
        title: s.title,
        nativeTitle: s.nativeTitle,
        subtitle: s.subtitle,
        emoji: s.emoji,
        xpReward: s.xpReward,
        dialogueJson: s.dialogue as object,
      },
    });
  }

  console.log(`Seeded ${data.stories.length} stories for ${language.name}`);
}

async function main() {
  const dataDir = path.join(__dirname, '..', 'src', 'data');
  const files = fs.readdirSync(dataDir);

  for (const file of files.filter((f) => f.endsWith('.seed.json'))) {
    await seedLanguageFile(path.join(dataDir, file));
  }
  for (const file of files.filter((f) => f.endsWith('.stories.json'))) {
    await seedStoriesFile(path.join(dataDir, file));
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
