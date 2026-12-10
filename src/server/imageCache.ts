import { createHash } from 'node:crypto';
import { BlobNotFoundError, head, put } from '@vercel/blob';
import { generateImage, STYLE_VERSION } from './cloudflare';

export function imageCacheKey(english: string): string {
  const hash = createHash('sha256')
    .update(`${english.toLowerCase().trim()}:${STYLE_VERSION}`)
    .digest('hex');
  return `img/${hash}.jpg`;
}

function toDataUrl(bytes: Uint8Array): string {
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
}

export async function getOrCreateImage(english: string): Promise<string> {
  const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const key = imageCacheKey(english);

  if (hasBlobToken) {
    try {
      const existing = await head(key);
      return existing.url;
    } catch (err) {
      const isNotFound =
        err instanceof BlobNotFoundError ||
        (err instanceof Error && err.name === 'BlobNotFoundError');
      if (!isNotFound) {
        console.error('[imageCache] head failed, falling back to generate:', err);
      }
    }
  }

  const bytes = await generateImage(english);

  if (hasBlobToken) {
    try {
      const blob = await put(key, Buffer.from(bytes), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'image/jpeg',
      });
      return blob.url;
    } catch (err) {
      console.error('[imageCache] put failed, returning data URL:', err);
    }
  }

  return toDataUrl(bytes);
}
