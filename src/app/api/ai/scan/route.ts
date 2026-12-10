import { requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { ALLOWED_SCAN_MIMES, scanVocabFromMedia } from '@/server/gemini';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_CHARS = 14_000_000;

function decodedByteLength(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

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

    const { data, mimeType } = body as {
      data?: unknown;
      mimeType?: unknown;
    };

    if (
      typeof mimeType !== 'string' ||
      !(ALLOWED_SCAN_MIMES as readonly string[]).includes(mimeType)
    ) {
      throw new AiError(400, 'bad_request');
    }

    if (typeof data !== 'string') {
      throw new AiError(400, 'bad_request');
    }

    const trimmed = data.trim();
    if (
      trimmed.length === 0 ||
      trimmed.length > MAX_BASE64_CHARS ||
      decodedByteLength(trimmed) > MAX_BYTES
    ) {
      throw new AiError(400, 'bad_request');
    }

    const words = await scanVocabFromMedia(trimmed, mimeType);
    return Response.json({ words });
  } catch (e) {
    return toResponse(e);
  }
}
