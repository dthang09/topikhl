import { describe, expect, it } from 'vitest';
import { isCorrectKo, normalizeKo } from '@/lib/answer';

describe('Korean answer normalization', () => {
  it('trims whitespace, collapses internal spaces, and normalizes to NFC', () => {
    const nfd = '사과'.normalize('NFD');
    expect(normalizeKo(`  ${nfd}  `)).toBe('사과');
    expect(normalizeKo('안녕   하세요')).toBe('안녕 하세요');
  });

  it('matches answers with leading/trailing spaces and NFD encoding', () => {
    expect(isCorrectKo('  사과 ', '사과')).toBe(true);
    expect(isCorrectKo('사과'.normalize('NFD'), '사과')).toBe(true);
    expect(isCorrectKo('사과', '사과'.normalize('NFD'))).toBe(true);
  });

  it('rejects incorrect Korean answers', () => {
    expect(isCorrectKo('사가', '사과')).toBe(false);
    expect(isCorrectKo('', '사과')).toBe(false);
  });
});
