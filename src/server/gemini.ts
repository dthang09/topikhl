import { GoogleGenAI } from '@google/genai';
import type { ReadingResult, Word } from '@/lib/types';
import { AiError, isQuotaError } from './errors';

export type EnrichedWord = Pick<
  Word,
  'korean' | 'romanization' | 'english' | 'example' | 'exampleVi' | 'cloze'
>;

export type GeneratedWord = Omit<Word, 'id' | 'image'>;

type GeminiContents =
  | string
  | Array<string | { inlineData: { data: string; mimeType: string } }>;

export const ALLOWED_SCAN_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

async function callGeminiJson<T>(
  contents: GeminiContents,
  validate: (data: unknown) => T | null,
): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiError(502, 'upstream', 'GEMINI_API_KEY not configured');
  }

  const ai = new GoogleGenAI({ apiKey });

  for (let attempt = 0; attempt < 2; attempt++) {
    let text: string | undefined;
    try {
      const res = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: { responseMimeType: 'application/json' },
      });
      text = res.text;
    } catch (e) {
      if (isQuotaError(e)) {
        throw new AiError(429, 'quota');
      }
      throw new AiError(502, 'upstream');
    }

    if (typeof text === 'string') {
      try {
        const parsed: unknown = JSON.parse(text);
        const validated = validate(parsed);
        if (validated !== null) return validated;
      } catch {
        // Retry once on malformed JSON
      }
    }
  }

  throw new AiError(502, 'upstream', 'Invalid Gemini JSON output');
}

function validateEnrichedWords(data: unknown): EnrichedWord[] | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const out: EnrichedWord[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') return null;
    const rec = item as Record<string, unknown>;
    if (
      !isNonEmptyString(rec.korean) ||
      !isNonEmptyString(rec.romanization) ||
      !isNonEmptyString(rec.english) ||
      !isNonEmptyString(rec.example) ||
      !isNonEmptyString(rec.exampleVi) ||
      !isNonEmptyString(rec.cloze)
    ) {
      return null;
    }
    out.push({
      korean: rec.korean.trim(),
      romanization: rec.romanization.trim(),
      english: rec.english.trim(),
      example: rec.example.trim(),
      exampleVi: rec.exampleVi.trim(),
      cloze: rec.cloze.trim(),
    });
  }
  return out;
}

function validateReadingResult(data: unknown): ReadingResult | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  if (!isNonEmptyString(rec.passage) || !isNonEmptyString(rec.translation)) return null;
  if (!Array.isArray(rec.questions) || rec.questions.length < 3 || rec.questions.length > 5) {
    return null;
  }

  const questions: ReadingResult['questions'] = [];
  for (const qItem of rec.questions) {
    if (!qItem || typeof qItem !== 'object') return null;
    const qRec = qItem as Record<string, unknown>;
    if (!isNonEmptyString(qRec.q)) return null;
    if (!Array.isArray(qRec.options) || qRec.options.length !== 4) return null;
    if (!qRec.options.every(isNonEmptyString)) return null;
    if (
      typeof qRec.answer !== 'number' ||
      !Number.isInteger(qRec.answer) ||
      qRec.answer < 0 ||
      qRec.answer >= qRec.options.length
    ) {
      return null;
    }
    questions.push({
      q: qRec.q.trim(),
      options: (qRec.options as string[]).map((o) => o.trim()),
      answer: qRec.answer,
    });
  }

  return {
    passage: rec.passage.trim(),
    translation: rec.translation.trim(),
    questions,
  };
}

export async function enrichWords(
  words: { korean: string; meaning: string }[],
): Promise<EnrichedWord[]> {
  if (words.length === 0 || words.length > 30) {
    throw new AiError(400, 'bad_request');
  }

  const list = words.map((w) => `- ${w.korean} (${w.meaning})`).join('\n');
  const prompt = `Enrich the following Korean vocabulary words for Vietnamese learners.
Return ONLY a JSON array of objects, one per word in the same order, each with exact keys:
- "korean": the Korean word
- "romanization": Revised Romanization of Korean
- "english": a short concrete English phrase suitable for an illustration (max 5 words)
- "example": a simple natural Korean sentence using the word
- "exampleVi": Vietnamese translation of the example sentence
- "cloze": the exact same example sentence with "___" replacing the target Korean word

Words:
${list}`;

  return callGeminiJson(prompt, validateEnrichedWords);
}

function validateGeneratedWords(data: unknown): GeneratedWord[] | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const out: GeneratedWord[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') return null;
    const rec = item as Record<string, unknown>;
    if (
      !isNonEmptyString(rec.korean) ||
      !isNonEmptyString(rec.meaning) ||
      !isNonEmptyString(rec.romanization) ||
      !isNonEmptyString(rec.english) ||
      !isNonEmptyString(rec.example) ||
      !isNonEmptyString(rec.exampleVi) ||
      !isNonEmptyString(rec.cloze)
    ) {
      return null;
    }
    out.push({
      korean: rec.korean.trim(),
      meaning: rec.meaning.trim(),
      romanization: rec.romanization.trim(),
      english: rec.english.trim(),
      example: rec.example.trim(),
      exampleVi: rec.exampleVi.trim(),
      cloze: rec.cloze.trim(),
    });
  }
  return out;
}

export async function generateVocab(opts: {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  count: number;
  topic?: string;
  exclude?: string[];
}): Promise<GeneratedWord[]> {
  const { level, count, topic, exclude } = opts;
  if (
    ![1, 2, 3, 4, 5, 6].includes(level) ||
    !Number.isInteger(count) ||
    count < 4 ||
    count > 30
  ) {
    throw new AiError(400, 'bad_request');
  }

  const trimmedTopic = topic?.trim();
  const topicInstruction = trimmedTopic
    ? `Focus strictly on the topic: "${trimmedTopic}".`
    : 'Pick varied everyday topics appropriate for this level.';

  const cleanedExclude = (exclude ?? [])
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    .slice(0, 200);
  const excludeInstruction =
    cleanedExclude.length > 0
      ? `\nStrictly avoid generating any of these already-learned Korean words: ${cleanedExclude.join(', ')}.`
      : '';

  const prompt = `Generate ${count} distinct Korean vocabulary words appropriate for TOPIK level ${level} for Vietnamese learners.
${topicInstruction}${excludeInstruction}
Return ONLY a JSON array of ${count} objects, each with exact non-empty string keys:
- "korean": the Korean word
- "meaning": natural Vietnamese meaning
- "romanization": Revised Romanization of Korean
- "english": a short concrete English phrase suitable for a flat illustration (max 5 words)
- "example": a natural simple Korean sentence using the word
- "exampleVi": Vietnamese translation of the example sentence
- "cloze": the exact same example sentence with "___" replacing the target Korean word`;

  return callGeminiJson(prompt, validateGeneratedWords);
}

export async function generateReading(
  words: string[],
  level: 1 | 2 | 3 | 4 | 5 | 6,
): Promise<ReadingResult> {
  if (
    words.length === 0 ||
    words.length > 20 ||
    ![1, 2, 3, 4, 5, 6].includes(level)
  ) {
    throw new AiError(400, 'bad_request');
  }

  const prompt = `Write a short Korean reading comprehension passage appropriate for TOPIK level ${level} for Vietnamese learners, incorporating as many of these vocabulary words as natural: ${words.join(', ')}.
Return ONLY a JSON object with exact keys:
- "passage": the Korean reading passage
- "translation": natural Vietnamese translation of the passage
- "questions": an array of 3 to 5 multiple-choice comprehension questions in Korean, each with:
  - "q": question string
  - "options": array of exactly 4 Korean answer choices
  - "answer": 0-based integer index (0..3) of the correct option`;

  return callGeminiJson(prompt, validateReadingResult);
}

export async function scanVocabFromMedia(
  base64: string,
  mimeType: string,
): Promise<GeneratedWord[]> {
  if (
    !(ALLOWED_SCAN_MIMES as readonly string[]).includes(mimeType) ||
    !isNonEmptyString(base64)
  ) {
    throw new AiError(400, 'bad_request');
  }

  const prompt = `Extract all Korean vocabulary words visible in this image or PDF (up to 40 distinct words).
Return ONLY a JSON array of objects, each with exact non-empty string keys:
- "korean": the Korean word
- "meaning": natural Vietnamese meaning (translate into Vietnamese if the source only has Korean or English)
- "romanization": Revised Romanization of Korean
- "english": a short concrete English phrase suitable for a flat illustration (max 5 words)
- "example": a natural simple Korean sentence using the word
- "exampleVi": Vietnamese translation of the example sentence
- "cloze": the exact same example sentence with "___" replacing the target Korean word`;

  return callGeminiJson(
    [{ inlineData: { data: base64.trim(), mimeType } }, prompt],
    validateGeneratedWords,
  );
}
