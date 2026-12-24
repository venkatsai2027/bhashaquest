import { ExerciseType } from '@prisma/client';

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function verifyExerciseAnswer(
  type: ExerciseType,
  correctAnswer: string,
  selectedAnswer: string
): boolean {
  if (type === 'MATCH_PAIRS') {
    try {
      const expected = JSON.parse(correctAnswer) as Record<string, string>;
      const submitted = JSON.parse(selectedAnswer) as Record<string, string>;
      const expectedKeys = Object.keys(expected);
      const submittedKeys = Object.keys(submitted);

      if (expectedKeys.length !== submittedKeys.length) return false;
      return expectedKeys.every(
        (k) => submitted[k] && normalizeText(submitted[k]) === normalizeText(expected[k])
      );
    } catch {
      return false;
    }
  }

  return normalizeText(correctAnswer) === normalizeText(selectedAnswer);
}
