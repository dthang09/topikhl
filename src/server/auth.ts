import { createHash, timingSafeEqual } from 'node:crypto';
import { AiError } from './errors';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function checkPassword(req: Request): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return false;

  const provided = req.headers.get('x-app-password');
  if (!provided) return false;

  return timingSafeEqual(sha256(provided), sha256(expected));
}

export function requirePassword(req: Request): void {
  if (!checkPassword(req)) {
    throw new AiError(401, 'password');
  }
}
