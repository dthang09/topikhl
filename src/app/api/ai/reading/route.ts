import { requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { generateReading } from '@/server/gemini';

export async function POST(req: Request): Promise<Response> {
  try {
    requirePassword(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AiError(400, 'bad_request');
    }

    if (!body || typeof body !== 'object') {
      throw new AiError(400, 'bad_request');
    }

    const { words: rawWords, level } = body as { words?: unknown; level?: unknown };

    if (!Array.isArray(rawWords) || rawWords.length === 0 || rawWords.length > 20) {
      throw new AiError(400, 'bad_request');
    }

    if (
      typeof level !== 'number' ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 6
    ) {
      throw new AiError(400, 'bad_request');
    }

    const cleaned: string[] = [];
    for (const w of rawWords) {
      if (typeof w !== 'string' || !w.trim()) {
        throw new AiError(400, 'bad_request');
      }
      cleaned.push(w.trim());
    }

    const result = await generateReading(cleaned, level as 1 | 2 | 3 | 4 | 5 | 6);
    return Response.json(result);
  } catch (e) {
    return toResponse(e);
  }
}
