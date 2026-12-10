import { AiError } from './errors';

export const STYLE_VERSION = 'v1';

export function buildImagePrompt(english: string): string {
  return `flat, colorful, cute illustration of ${english.trim()}, white background, no text`;
}

export async function generateImage(english: string): Promise<Uint8Array> {
  const accountId = process.env.CF_ACCOUNT_ID;
  const apiToken = process.env.CF_API_TOKEN;
  if (!accountId || !apiToken) {
    throw new AiError(502, 'upstream', 'Cloudflare credentials not configured');
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: buildImagePrompt(english),
        steps: 4,
        width: 512,
        height: 512,
      }),
    },
  );

  if (res.status === 429) {
    throw new AiError(429, 'quota');
  }
  if (!res.ok) {
    throw new AiError(502, 'upstream', `Cloudflare HTTP ${res.status}`);
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.startsWith('image/')) {
    return new Uint8Array(await res.arrayBuffer());
  }

  const data: unknown = await res.json();
  const b64 =
    typeof data === 'object' &&
    data !== null &&
    'result' in data &&
    typeof (data as { result?: unknown }).result === 'object' &&
    (data as { result?: unknown }).result !== null
      ? ((data as { result: { image?: unknown } }).result.image ?? null)
      : null;

  if (typeof b64 !== 'string' || !b64) {
    throw new AiError(502, 'upstream', 'Missing image in Cloudflare response');
  }

  return new Uint8Array(Buffer.from(b64, 'base64'));
}
