import { requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { generateVocab } from '@/server/gemini';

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

    const { level, count, topic, exclude } = body as {
      level?: unknown;
      count?: unknown;
      topic?: unknown;
      exclude?: unknown;
    };

    if (
      typeof level !== 'number' ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 6
    ) {
      throw new AiError(400, 'bad_request');
    }

    if (
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 4 ||
      count > 30
    ) {
      throw new AiError(400, 'bad_request');
    }

    let cleanedTopic: string | undefined;
    if (topic !== undefined) {
      if (typeof topic !== 'string' || topic.length > 60) {
        throw new AiError(400, 'bad_request');
      }
      const trimmed = topic.trim();
      cleanedTopic = trimmed.length > 0 ? trimmed : undefined;
    }

    let cleanedExclude: string[] | undefined;
    if (exclude !== undefined) {
      if (!Array.isArray(exclude) || exclude.length > 200) {
        throw new AiError(400, 'bad_request');
      }
      cleanedExclude = [];
      for (const item of exclude) {
        if (typeof item !== 'string') {
          throw new AiError(400, 'bad_request');
        }
        const trimmed = item.trim();
        if (trimmed) cleanedExclude.push(trimmed);
      }
    }

    const words = await generateVocab({
      level: level as 1 | 2 | 3 | 4 | 5 | 6,
      count,
      topic: cleanedTopic,
      exclude: cleanedExclude,
    });
    return Response.json({ words });
  } catch (e) {
    return toResponse(e);
  }
}
