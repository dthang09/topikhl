import { requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { enrichWords } from '@/server/gemini';

export async function POST(req: Request): Promise<Response> {
  try {
    requirePassword(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AiError(400, 'bad_request');
    }

    const rawWords =
      body && typeof body === 'object' && 'words' in body
        ? (body as { words?: unknown }).words
        : undefined;

    if (!Array.isArray(rawWords) || rawWords.length === 0 || rawWords.length > 30) {
      throw new AiError(400, 'bad_request');
    }

    const cleaned: { korean: string; meaning: string }[] = [];
    for (const item of rawWords) {
      if (!item || typeof item !== 'object') {
        throw new AiError(400, 'bad_request');
      }
      const rec = item as { korean?: unknown; meaning?: unknown };
      if (typeof rec.korean !== 'string' || typeof rec.meaning !== 'string') {
        throw new AiError(400, 'bad_request');
      }
      const korean = rec.korean.trim();
      const meaning = rec.meaning.trim();
      if (!korean || !meaning) {
        throw new AiError(400, 'bad_request');
      }
      cleaned.push({ korean, meaning });
    }

    const words = await enrichWords(cleaned);
    return Response.json({ words });
  } catch (e) {
    return toResponse(e);
  }
}
