import { describe, expect, it } from 'vitest';
import { decompose, syllables } from '@/lib/hangul';

describe('hangul utilities', () => {
  describe('decompose', () => {
    it('decomposes a syllable with final consonant (patchim)', () => {
      expect(decompose('한')).toEqual({ initial: 'ㅎ', vowel: 'ㅏ', final: 'ㄴ' });
    });

    it('decomposes a syllable without final consonant', () => {
      expect(decompose('가')).toEqual({ initial: 'ㄱ', vowel: 'ㅏ', final: '' });
    });

    it('handles Unicode boundaries and compound finals', () => {
      expect(decompose('힣')).toEqual({ initial: 'ㅎ', vowel: 'ㅣ', final: 'ㅎ' });
      expect(decompose('값')).toEqual({ initial: 'ㄱ', vowel: 'ㅏ', final: 'ㅄ' });
    });

    it('returns null for non-Hangul, standalone jamo, empty, or multi-char strings', () => {
      expect(decompose('a')).toBeNull();
      expect(decompose('')).toBeNull();
      expect(decompose('사과')).toBeNull();
      expect(decompose('ㄱ')).toBeNull();
    });
  });

  describe('syllables', () => {
    it('splits a Korean word into Hangul syllables', () => {
      expect(syllables('사과')).toEqual(['사', '과']);
    });

    it('ignores whitespace and non-Hangul punctuation', () => {
      expect(syllables('안녕 하세요!')).toEqual(['안', '녕', '하', '세', '요']);
      expect(syllables('hello 123')).toEqual([]);
    });
  });
});
