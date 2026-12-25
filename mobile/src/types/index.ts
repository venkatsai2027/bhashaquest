export interface ShinobiRankInfo {
  name: string;
  badge: string;
  colorHex: string;
  minXp: number;
  nextRankName: string | null;
  nextRankXp: number | null;
  progressPct: number;
  tierIndex: number;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio?: string | null;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  favoriteSongTitle?: string | null;
  favoriteSongArtist?: string | null;
  favoriteSongUrl?: string | null;
  activeLanguageCode: string;
  xp: number;
  gems: number;
  streakFreezes?: number;
  xpBoostActive?: boolean;
  dailyXpGoal?: number;
  dailyXpEarned?: number;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  hearts: number;
  maxHearts?: number;
  currentStreak: number;
  longestStreak?: number;
  completedLessons?: number;
  shinobiRank?: ShinobiRankInfo;
}

export interface GuidebookPhrase {
  script: string;
  transliteration: string;
  meaning: string;
}

export interface UnitGuidebook {
  tip: string;
  phrases: GuidebookPhrase[];
}

export interface LessonSummary {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  xpReward: number;
  exerciseCount: number;
  completed: boolean;
  unlocked: boolean;
  isCurrent: boolean;
  bestAccuracy: number;
}

export interface CourseUnit {
  id: string;
  title: string;
  description: string;
  colorHex: string;
  orderIndex: number;
  unlocked?: boolean;
  completed?: boolean;
  guidebook: UnitGuidebook | null;
  lessons: LessonSummary[];
}

export interface CourseData {
  language: {
    code: string;
    name: string;
    nativeName: string;
    ttsLocale: string;
  };
  progressSummary?: {
    completedUnits: number;
    totalUnits: number;
    completedLessons: number;
    totalLessons: number;
  };
  units: CourseUnit[];
}

export interface MatchPairOption {
  left: string;
  right: string;
}

export type ExerciseType =
  | 'MULTIPLE_CHOICE'
  | 'TRANSLATE_TO_EN'
  | 'TRANSLATE_TO_TARGET'
  | 'SCRIPT_RECOGNITION'
  | 'WORD_BANK'
  | 'MATCH_PAIRS'
  | 'FILL_IN_BLANK';

export interface ExerciseItem {
  id: string;
  type: ExerciseType;
  orderIndex: number;
  promptText: string;
  targetScript: string | null;
  transliteration: string | null;
  ttsText: string | null;
  options: string[] | MatchPairOption[];
}

export interface LessonDetail {
  id: string;
  title: string;
  xpReward: number;
  ttsLocale: string;
  hearts?: number;
  exercises: ExerciseItem[];
}

export interface DailyQuest {
  id: string;
  title: string;
  icon: string;
  current: number;
  target: number;
  rewardGems: number;
  completed: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  xp: number;
  currentStreak: number;
  shinobiRank?: ShinobiRankInfo;
  isCurrentUser: boolean;
}

export interface PracticeHubData {
  ttsLocale: string;
  mistakeCount: number;
  wordCount: number;
  words: Array<{
    script: string;
    transliteration: string;
    meaning: string;
    unitTitle: string;
  }>;
  completedLessons: Array<{
    id: string;
    title: string;
    bestAccuracy: number;
  }>;
}

export interface ShopItem {
  id: 'heart_refill' | 'streak_freeze' | 'xp_boost';
  name: string;
  icon: string;
  description: string;
  costGems: number;
}

export interface ShopCatalogResponse {
  gems: number;
  hearts: number;
  maxHearts: number;
  streakFreezes: number;
  xpBoostActive: boolean;
  xpBoostUntil: string | null;
  items: ShopItem[];
}

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  icon: string;
  current: number;
  target: number;
  unlocked: boolean;
}
