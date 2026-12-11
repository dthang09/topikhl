import { syllables } from './hangul';
import { mulberry32, shuffle } from './rng';
import type { Word } from './types';

export type ExerciseType =
  | 'mcq'
  | 'match'
  | 'scramble'
  | 'listen-write'
  | 'picture-write'
  | 'cloze'
  | 'reading'
  | 'trace';

export type Direction = 'ko-vi' | 'vi-ko';

export type Section = {
  type: ExerciseType;
  count: number;
};

export type PracticeConfig = {
  source:
    | { kind: 'deck'; deckId: string; wordIds?: string[] }
    | { kind: 'starred' }
    | { kind: 'due' }
    | { kind: 'mistakes' };
  sections: Section[];
  direction: Direction | 'mixed';
  order: 'grouped' | 'shuffled';
  seed: number;
};

export type Exercise =
  | {
      type: 'mcq';
      word: Word;
      direction: Direction;
      options: string[];
      answer: number;
    }
  | { type: 'match'; pairs: Word[] }
  | { type: 'scramble'; word: Word; tiles: string[] }
  | { type: 'listen-write'; word: Word; options?: string[] }
  | { type: 'picture-write'; word: Word }
  | { type: 'cloze'; word: Word; sentence: string }
  | {
      type: 'reading';
      passage: string;
      translation?: string;
      questions: { q: string; options: string[]; answer: number }[];
    }
  | { type: 'trace'; text: string };

export const EXERCISE_LABELS: Record<ExerciseType, string> = {
  mcq: 'Trắc nghiệm',
  match: 'Nối cặp',
  scramble: 'Ghép âm tiết',
  'listen-write': 'Nghe và viết',
  'picture-write': 'Nhìn ảnh viết từ',
  cloze: 'Điền chỗ trống',
  reading: 'Đọc hiểu',
  trace: 'Tập viết',
};

const LOCAL_TYPES: ExerciseType[] = [
  'mcq',
  'match',
  'scramble',
  'listen-write',
  'picture-write',
  'cloze',
  'trace',
];

function isScrambleEligible(word: Word): boolean {
  const parts = syllables(word.korean);
  return parts.length >= 2 && new Set(parts).size >= 2;
}

export function unavailableReason(
  type: ExerciseType,
  words: Word[],
): string | null {
  switch (type) {
    case 'mcq':
      return words.length < 2
        ? 'Cần ít nhất 2 từ để tạo câu trắc nghiệm'
        : null;
    case 'match':
      return words.length < 2 ? 'Cần ít nhất 2 từ để nối cặp' : null;
    case 'scramble':
      return words.some(isScrambleEligible)
        ? null
        : 'Cần từ có ít nhất 2 âm tiết Hangul khác nhau';
    case 'listen-write':
      return words.length === 0 ? 'Chưa có từ vựng nào' : null;
    case 'picture-write':
      return words.some((w) => Boolean(w.image))
        ? null
        : 'Bộ từ này chưa có hình minh hoạ';
    case 'cloze':
      return words.some((w) => Boolean(w.cloze))
        ? null
        : 'Bộ từ này chưa có câu điền chỗ trống';
    case 'trace':
      return words.length === 0 ? 'Chưa có từ vựng nào' : null;
    case 'reading':
      return 'Dạng đọc hiểu được tạo tự động khi bắt đầu';
  }
}

export function availableTypes(words: Word[]): ExerciseType[] {
  return LOCAL_TYPES.filter((type) => unavailableReason(type, words) === null);
}

function clampCount(count: number): number {
  if (!Number.isFinite(count)) return 1;
  return Math.min(50, Math.max(1, Math.floor(count)));
}

function pickWords(
  pool: Word[],
  count: number,
  rand: () => number,
): Word[] {
  const result: Word[] = [];
  if (pool.length === 0 || count <= 0) return result;

  while (result.length < count) {
    const pass = shuffle(pool, rand);
    if (result.length > 0 && pool.length >= 2) {
      const lastId = result[result.length - 1].id;
      if (pass[0].id === lastId) {
        const swapIdx = pass.findIndex((w) => w.id !== lastId);
        if (swapIdx > 0) {
          [pass[0], pass[swapIdx]] = [pass[swapIdx], pass[0]];
        }
      }
    }

    for (const word of pass) {
      result.push(word);
      if (result.length === count) break;
    }
  }

  return result;
}

function shuffleDistinctOrder(
  parts: string[],
  rand: () => number,
): string[] {
  const original = parts.join('');
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = shuffle(parts, rand);
    if (candidate.join('') !== original) {
      return candidate;
    }
  }
  const fallback = [...parts];
  const swapIdx = fallback.findIndex((ch) => ch !== fallback[0]);
  if (swapIdx > 0) {
    [fallback[0], fallback[swapIdx]] = [fallback[swapIdx], fallback[0]];
  }
  return fallback;
}

export function generateExercises(
  words: Word[],
  sections: Section[],
  opts: {
    seed: number;
    direction?: Direction | 'mixed';
    order?: 'grouped' | 'shuffled';
  },
): Exercise[] {
  const rand = mulberry32(opts.seed);
  const directionPref = opts.direction ?? 'ko-vi';
  const exercises: Exercise[] = [];

  for (const section of sections) {
    const count = clampCount(section.count);

    switch (section.type) {
      case 'mcq': {
        if (words.length < 2) break;
        const picked = pickWords(words, count, rand);
        const targetOptions = Math.min(4, words.length);

        for (const word of picked) {
          const dir: Direction =
            directionPref === 'mixed'
              ? rand() < 0.5
                ? 'ko-vi'
                : 'vi-ko'
              : directionPref;
          const correctText = dir === 'ko-vi' ? word.meaning : word.korean;

          const distractorCandidates = Array.from(
            new Set(
              words
                .filter((w) => w.id !== word.id)
                .map((w) => (dir === 'ko-vi' ? w.meaning : w.korean))
                .filter((text) => text !== correctText),
            ),
          );

          const distractors = shuffle(distractorCandidates, rand).slice(
            0,
            targetOptions - 1,
          );
          const options = shuffle([correctText, ...distractors], rand);
          const answer = options.indexOf(correctText);

          exercises.push({
            type: 'mcq',
            word,
            direction: dir,
            options,
            answer,
          });
        }
        break;
      }

      case 'match': {
        if (words.length < 2) break;
        const groupSize = Math.min(6, words.length);
        for (let i = 0; i < count; i += 1) {
          const pairs = shuffle(words, rand).slice(0, groupSize);
          exercises.push({ type: 'match', pairs });
        }
        break;
      }

      case 'scramble': {
        const eligible = words.filter(isScrambleEligible);
        if (eligible.length === 0) break;
        const picked = pickWords(eligible, count, rand);
        for (const word of picked) {
          const tiles = shuffleDistinctOrder(syllables(word.korean), rand);
          exercises.push({ type: 'scramble', word, tiles });
        }
        break;
      }

      case 'listen-write': {
        if (words.length === 0) break;
        const picked = pickWords(words, count, rand);
        for (const word of picked) {
          if (words.length >= 2) {
            const distractorCandidates = Array.from(
              new Set(
                words
                  .filter((w) => w.id !== word.id)
                  .map((w) => w.korean)
                  .filter((text) => text !== word.korean),
              ),
            );
            const distractors = shuffle(distractorCandidates, rand).slice(0, 3);
            const options =
              distractors.length > 0
                ? shuffle([word.korean, ...distractors], rand)
                : undefined;
            exercises.push({ type: 'listen-write', word, options });
          } else {
            exercises.push({ type: 'listen-write', word });
          }
        }
        break;
      }

      case 'picture-write': {
        const eligible = words.filter((w) => Boolean(w.image));
        if (eligible.length === 0) break;
        const picked = pickWords(eligible, count, rand);
        for (const word of picked) {
          exercises.push({ type: 'picture-write', word });
        }
        break;
      }

      case 'cloze': {
        const eligible = words.filter((w) => Boolean(w.cloze));
        if (eligible.length === 0) break;
        const picked = pickWords(eligible, count, rand);
        for (const word of picked) {
          exercises.push({
            type: 'cloze',
            word,
            sentence: word.cloze as string,
          });
        }
        break;
      }

      case 'trace': {
        if (words.length === 0) break;
        const picked = pickWords(words, count, rand);
        for (const word of picked) {
          exercises.push({ type: 'trace', text: word.korean });
        }
        break;
      }

      case 'reading': {
        // Reading exercises are created from AI ReadingResult, not generated locally.
        break;
      }
    }
  }

  if (opts.order === 'shuffled' && exercises.length > 1) {
    return shuffle(exercises, rand);
  }

  return exercises;
}
