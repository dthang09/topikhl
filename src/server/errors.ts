export type AiErrorCode = 'bad_request' | 'password' | 'quota' | 'upstream';

export class AiError extends Error {
  readonly status: 400 | 401 | 429 | 502;
  readonly code: AiErrorCode;

  constructor(status: 400 | 401 | 429 | 502, code: AiErrorCode, internalMessage?: string) {
    super(internalMessage ?? code);
    this.name = 'AiError';
    this.status = status;
    this.code = code;
  }
}

export function isQuotaError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const rec = e as Record<string, unknown>;
  if (rec.status === 429 || rec.statusCode === 429 || rec.code === 429) return true;
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return /\b429\b|RESOURCE_EXHAUSTED/i.test(msg);
}

export function toResponse(e: unknown): Response {
  if (e instanceof AiError) {
    return Response.json({ error: e.code }, { status: e.status });
  }
  if (isQuotaError(e)) {
    return Response.json({ error: 'quota' satisfies AiErrorCode }, { status: 429 });
  }
  return Response.json({ error: 'upstream' satisfies AiErrorCode }, { status: 502 });
}
