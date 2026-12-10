import {
  availableTypes,
  generateExercises,
  type Direction,
  type Exercise,
  type ExerciseType,
  type Section,
} from './exercises';
import { mulberry32, shuffle } from './rng';
import type { ReadingResult, Word } from './types';

export type PrintableExerciseType = Exclude<ExerciseType, 'listen-write'>;

export const PRINTABLE_TYPES: PrintableExerciseType[] = [
  'picture-write',
  'match',
  'mcq',
  'cloze',
  'scramble',
  'reading',
  'trace',
];

const PRINTABLE_SET = new Set<string>(PRINTABLE_TYPES);

export type WorksheetConfig = {
  deckId: string;
  wordIds?: string[];
  title: string;
  sections: Section[];
  direction: Direction | 'mixed';
  seed: number;
  answerKey: boolean;
  readingKey?: string;
};

export type BuiltWorksheetSection = {
  type: PrintableExerciseType;
  section: PrintableExerciseType;
  title: string;
  instruction: string;
  items: Exercise[];
};

const SECTION_META: Record<
  PrintableExerciseType,
  { title: string; instruction: string }
> = {
  'picture-write': {
    title: 'Nhìn ảnh viết từ',
    instruction: 'Quan sát hình minh hoạ và viết từ tiếng Hàn vào ô vuông bên dưới.',
  },
  match: {
    title: 'Nối cặp',
    instruction: 'Nối mỗi từ tiếng Hàn ở cột trái với nghĩa tiếng Việt đúng ở cột phải.',
  },
  mcq: {
    title: 'Trắc nghiệm',
    instruction: 'Khoanh tròn vào chữ số (① ② ③ ④) trước đáp án đúng nhất.',
  },
  cloze: {
    title: 'Điền chỗ trống',
    instruction: 'Dựa vào gợi ý nghĩa tiếng Việt, điền từ tiếng Hàn thích hợp vào chỗ trống.',
  },
  scramble: {
    title: 'Ghép âm tiết',
    instruction: 'Sắp xếp các âm tiết bị xáo trộn thành từ tiếng Hàn đúng và viết vào ô vuông.',
  },
  reading: {
    title: 'Đọc hiểu',
    instruction: 'Đọc kỹ đoạn văn tiếng Hàn sau rồi khoanh tròn đáp án đúng cho từng câu hỏi.',
  },
  trace: {
    title: 'Tập viết chữ Hàn',
    instruction: 'Tô theo chữ mờ và luyện viết lại nhiều lần vào các ô bên phải.',
  },
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function encodeConfig(c: WorksheetConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify(c));
  return bytesToBase64Url(bytes);
}

export function decodeConfig(s: string): WorksheetConfig | null {
  if (typeof s !== 'string' || s.length === 0) return null;
  const bytes = base64UrlToBytes(s);
  if (!bytes) return null;
  try {
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;

    if (typeof obj.deckId !== 'string' || !obj.deckId) return null;
    if (typeof obj.title !== 'string') return null;
    if (!Array.isArray(obj.sections)) return null;
    if (
      obj.direction !== 'ko-vi' &&
      obj.direction !== 'vi-ko' &&
      obj.direction !== 'mixed'
    ) {
      return null;
    }
    if (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed)) return null;
    if (typeof obj.answerKey !== 'boolean') return null;
    if (
      obj.wordIds !== undefined &&
      (!Array.isArray(obj.wordIds) ||
        !obj.wordIds.every((id) => typeof id === 'string'))
    ) {
      return null;
    }
    if (obj.readingKey !== undefined && typeof obj.readingKey !== 'string') {
      return null;
    }

    const sections: Section[] = [];
    for (const raw of obj.sections) {
      if (!raw || typeof raw !== 'object') return null;
      const sec = raw as Record<string, unknown>;
      if (typeof sec.type !== 'string' || !PRINTABLE_SET.has(sec.type)) {
        return null;
      }
      if (typeof sec.count !== 'number' || !Number.isFinite(sec.count)) {
        return null;
      }
      sections.push({
        type: sec.type as PrintableExerciseType,
        count: sec.count,
      });
    }

    const result: WorksheetConfig = {
      deckId: obj.deckId,
      title: obj.title,
      sections,
      direction: obj.direction,
      seed: obj.seed,
      answerKey: obj.answerKey,
    };
    if (obj.wordIds !== undefined) {
      result.wordIds = obj.wordIds;
    }
    if (obj.readingKey !== undefined) {
      result.readingKey = obj.readingKey;
    }
    return result;
  } catch {
    return null;
  }
}

/** Deterministic shuffled right column for a match group, shared by worksheet & answer key. */
export function getMatchRightColumn(
  pairs: Word[],
  seed: number,
  groupIndex: number,
): Word[] {
  const rand = mulberry32((seed + (groupIndex + 1) * 7919) >>> 0);
  if (pairs.length <= 1) return [...pairs];
  const shuffled = shuffle(pairs, rand);
  // Avoid identical order when possible so students actually match across rows.
  if (shuffled.every((w, i) => w.id === pairs[i].id)) {
    return [...shuffled.slice(1), shuffled[0]];
  }
  return shuffled;
}

export function buildWorksheet(
  words: Word[],
  c: WorksheetConfig,
  reading?: ReadingResult,
): BuiltWorksheetSection[] {
  const selectedWords =
    c.wordIds && c.wordIds.length > 0
      ? (() => {
          const allowed = new Set(c.wordIds);
          return words.filter((w) => allowed.has(w.id));
        })()
      : words;

  const avail = new Set<ExerciseType>(availableTypes(selectedWords));
  const result: BuiltWorksheetSection[] = [];

  c.sections.forEach((section, idx) => {
    if (!PRINTABLE_SET.has(section.type)) return;
    const type = section.type as PrintableExerciseType;
    const meta = SECTION_META[type];

    if (type === 'reading') {
      if (!reading || !reading.passage) return;
      result.push({
        type: 'reading',
        section: 'reading',
        title: meta.title,
        instruction: meta.instruction,
        items: [
          {
            type: 'reading',
            passage: reading.passage,
            translation: reading.translation,
            questions: reading.questions,
          },
        ],
      });
      return;
    }

    if (!avail.has(type)) return;

    const sectionSeed = (c.seed + (idx + 1) * 10007) >>> 0;
    const items = generateExercises(selectedWords, [section], {
      seed: sectionSeed,
      direction: c.direction,
      order: 'grouped',
    });

    if (items.length === 0) return;

    result.push({
      type,
      section: type,
      title: meta.title,
      instruction: meta.instruction,
      items,
    });
  });

  return result;
}
