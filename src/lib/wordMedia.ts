import { db } from './db';
import type { Word } from './types';

const WORD_MEDIA_KEY = 'wordMedia';

type MediaField =
  | 'image'
  | 'cloze'
  | 'english'
  | 'example'
  | 'exampleVi'
  | 'romanization';

const MEDIA_FIELDS: readonly MediaField[] = [
  'image',
  'cloze',
  'english',
  'example',
  'exampleVi',
  'romanization',
];

function isMediaMap(val: unknown): val is Record<string, Partial<Word>> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export async function getWordMediaMap(): Promise<Record<string, Partial<Word>>> {
  try {
    const row = await db.kv.get(WORD_MEDIA_KEY);
    if (!row || !isMediaMap(row.value)) return {};
    return row.value;
  } catch {
    return {};
  }
}

export async function saveWordMedia(
  updates: Record<string, Partial<Word>>,
): Promise<void> {
  const entries = Object.entries(updates);
  if (entries.length === 0) return;

  await db.transaction('rw', db.kv, async () => {
    const row = await db.kv.get(WORD_MEDIA_KEY);
    const current: Record<string, Partial<Word>> =
      row && isMediaMap(row.value) ? { ...row.value } : {};

    for (const [wordId, patch] of entries) {
      if (!patch || typeof patch !== 'object') continue;
      const merged: Partial<Word> = { ...(current[wordId] ?? {}) };
      for (const field of MEDIA_FIELDS) {
        const nextVal = patch[field];
        if (typeof nextVal === 'string' && nextVal.trim()) {
          merged[field] = nextVal;
        }
      }
      current[wordId] = merged;
    }

    await db.kv.put({ key: WORD_MEDIA_KEY, value: current });
  });
}

export async function hydrateWords(
  words: Word[],
  mediaMap?: Record<string, Partial<Word>>,
): Promise<Word[]> {
  if (words.length === 0) return words;
  const map = mediaMap ?? (await getWordMediaMap());
  if (Object.keys(map).length === 0) return words;

  return words.map((word) => {
    const cached = map[word.id];
    if (!cached) return word;

    let changed = false;
    const next: Word = { ...word };
    for (const field of MEDIA_FIELDS) {
      const existing = word[field];
      const fallback = cached[field];
      if (
        (!existing || !existing.trim()) &&
        typeof fallback === 'string' &&
        fallback.trim()
      ) {
        next[field] = fallback;
        changed = true;
      }
    }
    return changed ? next : word;
  });
}
