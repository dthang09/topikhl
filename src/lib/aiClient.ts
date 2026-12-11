import { db } from './db';
import type { Deck, ReadingResult, Word } from './types';
import { hydrateWords, saveWordMedia } from './wordMedia';

export type AiClientErrorCode = 'password' | 'quota' | 'cancelled' | 'upstream';

export type EnrichedWord = Pick<
  Word,
  'korean' | 'romanization' | 'english' | 'example' | 'exampleVi' | 'cloze'
>;

export type GeneratedWord = Omit<Word, 'id' | 'image'>;

export class AiClientError extends Error {
  readonly code: AiClientErrorCode;

  constructor(code: AiClientErrorCode, message: string) {
    super(message);
    this.name = 'AiClientError';
    this.code = code;
  }
}

const PASSWORD_KEY = 'password';

const MSG_PASSWORD = 'Sai mật khẩu';
const MSG_QUOTA = 'Hết lượt tạo tự động hôm nay, mai thử lại';
const MSG_UPSTREAM = 'Hệ thống đang bận, thử lại sau';
const MSG_CANCELLED = 'Đã huỷ nhập mật khẩu';

type PasswordPromptFn = (message?: string) => Promise<string | null>;

let promptHandler: PasswordPromptFn | null = null;

export async function getSavedPassword(): Promise<string | null> {
  const row = await db.kv.get(PASSWORD_KEY);
  if (!row || typeof row.value !== 'string') return null;
  const trimmed = row.value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function savePassword(pw: string): Promise<void> {
  await db.kv.put({ key: PASSWORD_KEY, value: pw.trim() });
}

export async function clearSavedPassword(): Promise<void> {
  await db.kv.delete(PASSWORD_KEY);
}

export function registerPasswordPrompt(fn: PasswordPromptFn): () => void {
  promptHandler = fn;
  return () => {
    if (promptHandler === fn) {
      promptHandler = null;
    }
  };
}

async function promptForPassword(message?: string): Promise<string> {
  if (!promptHandler) {
    throw new AiClientError('password', MSG_PASSWORD);
  }
  const entered = await promptHandler(message);
  if (entered === null || entered.trim().length === 0) {
    throw new AiClientError('cancelled', MSG_CANCELLED);
  }
  return entered.trim();
}

async function postJson(
  url: string,
  body: unknown,
  password: string,
): Promise<Response> {
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-app-password': password,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
}

async function aiFetch<T>(url: string, body: unknown): Promise<T> {
  let password = await getSavedPassword();
  let shouldSave = false;

  if (!password) {
    password = await promptForPassword(undefined);
    shouldSave = true;
  }

  let res = await postJson(url, body, password);

  if (res.status === 401) {
    await clearSavedPassword();
    password = await promptForPassword(MSG_PASSWORD);
    shouldSave = true;
    res = await postJson(url, body, password);

    if (res.status === 401) {
      throw new AiClientError('password', MSG_PASSWORD);
    }
  }

  if (res.status === 429) {
    throw new AiClientError('quota', MSG_QUOTA);
  }

  if (!res.ok) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }

  if (shouldSave) {
    await savePassword(password);
  }

  return data as T;
}

export async function aiImage(english: string): Promise<string> {
  const data = await aiFetch<{ url?: unknown }>('/api/ai/image', { english });
  if (!data || typeof data.url !== 'string' || !data.url) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
  return data.url;
}

export async function aiEnrich(
  words: { korean: string; meaning: string }[],
): Promise<EnrichedWord[]> {
  const data = await aiFetch<{ words?: unknown }>('/api/ai/enrich', { words });
  if (!data || !Array.isArray(data.words)) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
  return data.words as EnrichedWord[];
}

export async function aiGenerateVocab(opts: {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  count: number;
  topic?: string;
  exclude?: string[];
}): Promise<GeneratedWord[]> {
  const data = await aiFetch<{ words?: unknown }>('/api/ai/vocab', opts);
  if (!data || !Array.isArray(data.words)) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
  return data.words as GeneratedWord[];
}

const ALLOWED_SCAN_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_SCAN_BYTES = 10 * 1024 * 1024;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function aiScanVocab(file: File): Promise<GeneratedWord[]> {
  if (!ALLOWED_SCAN_MIMES.has(file.type)) {
    throw new AiClientError(
      'upstream',
      'Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc file PDF',
    );
  }
  if (file.size === 0) {
    throw new AiClientError('upstream', 'File trống, vui lòng chọn file khác');
  }
  if (file.size > MAX_SCAN_BYTES) {
    throw new AiClientError('upstream', 'File quá lớn (tối đa 10MB)');
  }

  const base64 = arrayBufferToBase64(await file.arrayBuffer());
  const data = await aiFetch<{ words?: unknown }>('/api/ai/scan', {
    data: base64,
    mimeType: file.type,
  });
  if (!data || !Array.isArray(data.words)) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
  return data.words as GeneratedWord[];
}

export async function enrichDeck(deckId: string): Promise<Deck | null> {
  const deck = await db.decks.get(deckId);
  if (!deck) return null;

  const missing = deck.words.filter((w) => !w.cloze || !w.english);
  if (missing.length === 0) return deck;

  const enrichedMap = new Map<string, EnrichedWord>();
  for (let i = 0; i < missing.length; i += 30) {
    const batch = missing.slice(i, i + 30);
    const result = await aiEnrich(
      batch.map((w) => ({ korean: w.korean, meaning: w.meaning })),
    );
    for (let j = 0; j < batch.length; j += 1) {
      const enriched = result[j];
      if (enriched) enrichedMap.set(batch[j].id, enriched);
    }
  }

  const latest = (await db.decks.get(deckId)) ?? deck;
  const updatedWords = latest.words.map((w) => {
    const e = enrichedMap.get(w.id);
    if (!e) return w;
    return {
      ...w,
      romanization: w.romanization || e.romanization,
      english: w.english || e.english,
      example: w.example || e.example,
      exampleVi: w.exampleVi || e.exampleVi,
      cloze: w.cloze || e.cloze,
    };
  });
  const updated: Deck = { ...latest, words: updatedWords };
  await db.decks.put(updated);
  return updated;
}

export async function aiReading(
  words: string[],
  level: 1 | 2 | 3 | 4 | 5 | 6,
): Promise<ReadingResult> {
  const data = await aiFetch<ReadingResult>('/api/ai/reading', { words, level });
  if (!data || typeof data.passage !== 'string' || !Array.isArray(data.questions)) {
    throw new AiClientError('upstream', MSG_UPSTREAM);
  }
  return data;
}

export async function generateDeckImages(
  deckId: string,
  onProgress: (done: number, total: number) => void,
  maxImages?: number,
): Promise<{ generated: number; stoppedByQuota: boolean }> {
  const deck = await db.decks.get(deckId);
  if (!deck) {
    onProgress(0, 0);
    return { generated: 0, stoppedByQuota: false };
  }

  const candidates = deck.words.filter(
    (w) => Boolean(w.english?.trim()) && !w.image,
  );
  const targets =
    typeof maxImages === 'number' && maxImages > 0
      ? candidates.slice(
          0,
          Math.max(
            0,
            maxImages - deck.words.filter((w) => Boolean(w.image)).length,
          ),
        )
      : candidates;
  const total = targets.length;
  onProgress(0, total);

  if (total === 0) {
    return { generated: 0, stoppedByQuota: false };
  }

  let generated = 0;
  let stoppedByQuota = false;

  for (const target of targets) {
    try {
      const url = await aiImage(target.english!.trim());
      const latest = await db.decks.get(deckId);
      if (latest) {
        const updatedWords = latest.words.map((w) =>
          w.id === target.id ? { ...w, image: url } : w,
        );
        await db.decks.put({ ...latest, words: updatedWords });
      }
      generated += 1;
      onProgress(generated, total);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code === 'quota') {
          stoppedByQuota = true;
          break;
        }
        if (err.code === 'cancelled') {
          break;
        }
      }
      throw err;
    }
  }

  return { generated, stoppedByQuota };
}

export async function prepareWordsForExam(
  words: Word[],
  opts: {
    needCloze: boolean;
    maxImages?: number;
    onProgress?: (text: string) => void;
  },
): Promise<{ words: Word[]; stoppedByQuota: boolean }> {
  let working = await hydrateWords(words);
  if (working.length === 0) {
    return { words: working, stoppedByQuota: false };
  }

  const uploadedDecks = await db.decks.toArray();
  const wordToDeckId = new Map<string, string>();
  for (const deck of uploadedDecks) {
    if (deck.source !== 'upload') continue;
    for (const w of deck.words) {
      wordToDeckId.set(w.id, deck.id);
    }
  }

  const persistPatches = async (patches: Map<string, Partial<Word>>) => {
    if (patches.size === 0) return;

    const builtinUpdates: Record<string, Partial<Word>> = {};
    const deckUpdates = new Map<string, Map<string, Partial<Word>>>();

    for (const [wordId, patch] of patches.entries()) {
      const deckId = wordToDeckId.get(wordId);
      if (deckId) {
        let bucket = deckUpdates.get(deckId);
        if (!bucket) {
          bucket = new Map();
          deckUpdates.set(deckId, bucket);
        }
        bucket.set(wordId, patch);
      } else {
        builtinUpdates[wordId] = patch;
      }
    }

    if (Object.keys(builtinUpdates).length > 0) {
      await saveWordMedia(builtinUpdates);
    }

    for (const [deckId, wordPatches] of deckUpdates.entries()) {
      const latest = await db.decks.get(deckId);
      if (!latest) continue;
      let changed = false;
      const updatedWords = latest.words.map((w) => {
        const patch = wordPatches.get(w.id);
        if (!patch) return w;
        changed = true;
        return {
          ...w,
          romanization: w.romanization?.trim()
            ? w.romanization
            : patch.romanization || w.romanization,
          english: w.english?.trim()
            ? w.english
            : patch.english || w.english,
          example: w.example?.trim()
            ? w.example
            : patch.example || w.example,
          exampleVi: w.exampleVi?.trim()
            ? w.exampleVi
            : patch.exampleVi || w.exampleVi,
          cloze: w.cloze?.trim() ? w.cloze : patch.cloze || w.cloze,
          image: patch.image || w.image,
        };
      });
      if (changed) {
        await db.decks.put({ ...latest, words: updatedWords });
      }
    }
  };

  const wantImages = typeof opts.maxImages === 'number' && opts.maxImages > 0;
  const needEnrich =
    opts.needCloze ||
    (wantImages && working.some((w) => !w.english?.trim() && !w.image?.trim()));

  if (needEnrich) {
    const missing = working.filter(
      (w) =>
        (opts.needCloze && !w.cloze?.trim()) ||
        (wantImages && !w.english?.trim() && !w.image?.trim()) ||
        (!w.cloze?.trim() || !w.english?.trim()),
    );
    if (missing.length > 0) {
      opts.onProgress?.('Đang bổ sung câu điền từ & gợi ý tranh...');
      const enrichedPatches = new Map<string, Partial<Word>>();

      for (let i = 0; i < missing.length; i += 30) {
        const batch = missing.slice(i, i + 30);
        const result = await aiEnrich(
          batch.map((w) => ({ korean: w.korean, meaning: w.meaning })),
        );
        for (let j = 0; j < batch.length; j += 1) {
          const e = result[j];
          if (e) {
            enrichedPatches.set(batch[j].id, {
              romanization: e.romanization,
              english: e.english,
              example: e.example,
              exampleVi: e.exampleVi,
              cloze: e.cloze,
            });
          }
        }
      }

      if (enrichedPatches.size > 0) {
        working = working.map((w) => {
          const patch = enrichedPatches.get(w.id);
          if (!patch) return w;
          return {
            ...w,
            romanization: w.romanization?.trim()
              ? w.romanization
              : patch.romanization || w.romanization,
            english: w.english?.trim()
              ? w.english
              : patch.english || w.english,
            example: w.example?.trim()
              ? w.example
              : patch.example || w.example,
            exampleVi: w.exampleVi?.trim()
              ? w.exampleVi
              : patch.exampleVi || w.exampleVi,
            cloze: w.cloze?.trim() ? w.cloze : patch.cloze || w.cloze,
          };
        });
        await persistPatches(enrichedPatches);
      }
    }
  }

  let stoppedByQuota = false;

  if (wantImages && opts.maxImages) {
    const existingCount = working.filter((w) => Boolean(w.image?.trim())).length;
    const needed = Math.max(0, opts.maxImages - existingCount);

    if (needed > 0) {
      const targets = working
        .filter((w) => Boolean(w.english?.trim()) && !w.image?.trim())
        .slice(0, needed);
      const total = targets.length;

      if (total > 0) {
        let done = 0;
        opts.onProgress?.(`Đang vẽ tranh 0/${total}...`);

        for (const target of targets) {
          try {
            const url = await aiImage(target.english!.trim());
            working = working.map((w) =>
              w.id === target.id ? { ...w, image: url } : w,
            );
            await persistPatches(new Map([[target.id, { image: url }]]));
            done += 1;
            opts.onProgress?.(`Đang vẽ tranh ${done}/${total}...`);
          } catch (err) {
            if (err instanceof AiClientError) {
              if (err.code === 'quota') {
                stoppedByQuota = true;
                break;
              }
              if (err.code === 'cancelled') {
                break;
              }
            }
            throw err;
          }
        }
      }
    }
  }

  return { words: working, stoppedByQuota };
}
