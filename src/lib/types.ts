export type Word = {
  id: string;
  korean: string;
  meaning: string;
  romanization?: string;
  english?: string;
  example?: string;
  exampleVi?: string;
  cloze?: string;
  image?: string;
};

export type Deck = {
  id: string;
  name: string;
  source: 'builtin' | 'upload';
  words: Word[];
  createdAt: number;
};

export type Unit = {
  id: string;
  level: number;
  order: number;
  title: string;
  kind: 'hangul' | 'vocab';
  deckId: string;
};

export type CardState = {
  wordId: string;
  ease: number;
  interval: number;
  reps: number;
  due: string;
  starred?: boolean;
};

export type UnitProgress = {
  unitId: string;
  learned: boolean;
  bestScore: number;
};

export type DayLog = {
  date: string;
  reviews: number;
  newWords: number;
};

export type Settings = {
  dailyGoal: number;
  autoDailyGoal?: boolean;
  theme: 'light' | 'dark';
  fontScale: number;
  showRomanization: boolean;
  unlockAll: boolean;
  unlockedLevels: number[];
};

export type ReadingResult = {
  passage: string;
  translation: string;
  questions: { q: string; options: string[]; answer: number }[];
};
