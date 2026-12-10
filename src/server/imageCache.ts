import { createHash } from 'node:crypto';
import { BlobNotFoundError, head, put } from '@vercel/blob';
import { generateImage, STYLE_VERSION } from './cloudflare';

export function imageCacheKey(english: string): string {
  const hash = createHash('sha256')
    .update(`${english.toLowerCase().trim()}:${STYLE_VERSION}`)
    .digest('hex');
  return `img/${hash}.jpg`;
}

export async function getOrCreateImage(english: string): Promise<string> {
  const key = imageCacheKey(english);

  try {
    const existing = await head(key);
    return existing.url;
  } catch (err) {
    const isNotFound =
      err instanceof BlobNotFoundError ||
      (err instanceof Error && err.name === 'BlobNotFoundError');
    if (!isNotFound) throw err;
  }

  const bytes = await generateImage(english);
  const blob = await put(key, Buffer.from(bytes), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'image/jpeg',
  });
  return blob.url;
}
