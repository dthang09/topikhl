import { requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { getOrCreateImage } from '@/server/imageCache';

export async function POST(req: Request): Promise<Response> {
  try {
    requirePassword(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AiError(400, 'bad_request');
    }

    const raw =
      body && typeof body === 'object' && 'english' in body
        ? (body as { english?: unknown }).english
        : undefined;

    if (typeof raw !== 'string') {
      throw new AiError(400, 'bad_request');
    }

    const english = raw.trim();
    if (english.length === 0 || english.length > 60) {
      throw new AiError(400, 'bad_request');
    }

    const url = await getOrCreateImage(english);
    return Response.json({ url });
  } catch (e) {
    return toResponse(e);
  }
}
