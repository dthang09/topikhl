import { describe, expect, it } from 'vitest';
import { composeAppend, composeBackspace } from '@/lib/hangulCompose';

function typeKeys(keys: string[], initial = ''): string {
  return keys.reduce((acc, k) => composeAppend(acc, k), initial);
}

describe('hangulCompose', () => {
  it('composes basic consonant + vowel and full words like 한국어', () => {
    expect(typeKeys(['ㅎ', 'ㅏ'])).toBe('하');
    expect(typeKeys(['ㅎ', 'ㅏ', 'ㄴ', 'ㄱ', 'ㅜ', 'ㄱ', 'ㅇ', 'ㅓ'])).toBe(
      '한국어',
    );
  });

  it('composes compound vowels like 사과 (ㅗ + ㅏ = ㅘ)', () => {
    expect(composeAppend('고', 'ㅏ')).toBe('과');
    expect(typeKeys(['ㅅ', 'ㅏ', 'ㄱ', 'ㅗ', 'ㅏ'])).toBe('사과');
    expect(typeKeys(['ㅇ', 'ㅡ', 'ㅣ', 'ㅅ', 'ㅏ'])).toBe('의사');
    expect(typeKeys(['ㅇ', 'ㅜ', 'ㅓ', 'ㄴ'])).toBe('원');
  });

  it('moves single final consonant to next syllable initial like 하나', () => {
    expect(composeAppend('한', 'ㅏ')).toBe('하나');
    expect(typeKeys(['ㅎ', 'ㅏ', 'ㄴ', 'ㅏ'])).toBe('하나');
  });

  it('upgrades to compound final and splits on following vowel like 갑사', () => {
    expect(composeAppend('갑', 'ㅅ')).toBe('값');
    expect(composeAppend('값', 'ㅏ')).toBe('갑사');
    expect(typeKeys(['ㄱ', 'ㅏ', 'ㅂ', 'ㅅ', 'ㅏ'])).toBe('갑사');
    expect(typeKeys(['ㅇ', 'ㅣ', 'ㄹ', 'ㄱ', 'ㅇ', 'ㅓ'])).toBe('읽어');
    expect(typeKeys(['ㅇ', 'ㅣ', 'ㄹ', 'ㄱ', 'ㅓ'])).toBe('일거');
  });

  it('does not attach ㄸ, ㅃ, ㅉ as final consonants', () => {
    expect(composeAppend('하', 'ㄸ')).toBe('하ㄸ');
    expect(typeKeys(['ㅎ', 'ㅏ', 'ㄸ', 'ㅏ'])).toBe('하따');
    expect(composeAppend('하', 'ㅃ')).toBe('하ㅃ');
    expect(composeAppend('하', 'ㅉ')).toBe('하ㅉ');
  });

  it('keeps standalone jamo and appends spaces cleanly', () => {
    expect(composeAppend('', 'ㅛ')).toBe('ㅛ');
    expect(composeAppend('한국', ' ')).toBe('한국 ');
    expect(typeKeys(['ㅎ', 'ㅏ', 'ㄴ', ' ', 'ㄱ', 'ㅡ', 'ㄹ'])).toBe('한 글');
  });

  it('steps backward through compound final, final, compound vowel, vowel, and jamo', () => {
    expect(composeBackspace('')).toBe('');
    expect(composeBackspace('값')).toBe('갑');
    expect(composeBackspace('갑')).toBe('가');
    expect(composeBackspace('가')).toBe('ㄱ');
    expect(composeBackspace('ㄱ')).toBe('');

    expect(composeBackspace('한')).toBe('하');
    expect(composeBackspace('하')).toBe('ㅎ');
    expect(composeBackspace('ㅎ')).toBe('');

    expect(composeBackspace('과')).toBe('고');
    expect(composeBackspace('고')).toBe('ㄱ');

    expect(composeBackspace('사과')).toBe('사고');
    expect(composeBackspace('한 ')).toBe('한');
  });
});
