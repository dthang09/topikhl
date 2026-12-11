const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;

const INITIALS = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

const VOWELS = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
  'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
] as const;

const FINALS = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ',
  'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

const INITIAL_INDEX = new Map<string, number>(
  INITIALS.map((ch, idx) => [ch, idx]),
);
const VOWEL_INDEX = new Map<string, number>(VOWELS.map((ch, idx) => [ch, idx]));
const FINAL_INDEX = new Map<string, number>(
  FINALS.slice(1).map((ch, idx) => [ch, idx + 1]),
);

const COMPOUND_VOWELS: Record<string, string> = {
  'ㅗ+ㅏ': 'ㅘ',
  'ㅗ+ㅐ': 'ㅙ',
  'ㅗ+ㅣ': 'ㅚ',
  'ㅜ+ㅓ': 'ㅝ',
  'ㅜ+ㅔ': 'ㅞ',
  'ㅜ+ㅣ': 'ㅟ',
  'ㅡ+ㅣ': 'ㅢ',
};

const SPLIT_VOWELS: Record<string, [string, string]> = {
  ㅘ: ['ㅗ', 'ㅏ'],
  ㅙ: ['ㅗ', 'ㅐ'],
  ㅚ: ['ㅗ', 'ㅣ'],
  ㅝ: ['ㅜ', 'ㅓ'],
  ㅞ: ['ㅜ', 'ㅔ'],
  ㅟ: ['ㅜ', 'ㅣ'],
  ㅢ: ['ㅡ', 'ㅣ'],
};

const COMPOUND_FINALS: Record<string, string> = {
  'ㄱ+ㅅ': 'ㄳ',
  'ㄴ+ㅈ': 'ㄵ',
  'ㄴ+ㅎ': 'ㄶ',
  'ㄹ+ㄱ': 'ㄺ',
  'ㄹ+ㅁ': 'ㄻ',
  'ㄹ+ㅂ': 'ㄼ',
  'ㄹ+ㅅ': 'ㄽ',
  'ㄹ+ㅌ': 'ㄾ',
  'ㄹ+ㅍ': 'ㄿ',
  'ㄹ+ㅎ': 'ㅀ',
  'ㅂ+ㅅ': 'ㅄ',
};

const SPLIT_FINALS: Record<string, [string, string]> = {
  ㄳ: ['ㄱ', 'ㅅ'],
  ㄵ: ['ㄴ', 'ㅈ'],
  ㄶ: ['ㄴ', 'ㅎ'],
  ㄺ: ['ㄹ', 'ㄱ'],
  ㄻ: ['ㄹ', 'ㅁ'],
  ㄼ: ['ㄹ', 'ㅂ'],
  ㄽ: ['ㄹ', 'ㅅ'],
  ㄾ: ['ㄹ', 'ㅌ'],
  ㄿ: ['ㄹ', 'ㅍ'],
  ㅀ: ['ㄹ', 'ㅎ'],
  ㅄ: ['ㅂ', 'ㅅ'],
};

function makeSyllable(iIdx: number, vIdx: number, fIdx = 0): string {
  return String.fromCharCode(
    HANGUL_START + (iIdx * VOWELS.length + vIdx) * FINALS.length + fIdx,
  );
}

function decomposeIndices(
  ch: string,
): { i: number; v: number; f: number } | null {
  const code = ch.charCodeAt(0);
  if (code < HANGUL_START || code > HANGUL_END) return null;
  const offset = code - HANGUL_START;
  const f = offset % FINALS.length;
  const v = Math.floor(offset / FINALS.length) % VOWELS.length;
  const i = Math.floor(offset / (FINALS.length * VOWELS.length));
  return { i, v, f };
}

export function composeAppend(text: string, key: string): string {
  if (!key) return text;
  if (key === ' ') return `${text} `;

  const keyInitial = INITIAL_INDEX.get(key);
  const keyVowel = VOWEL_INDEX.get(key);
  if (keyInitial === undefined && keyVowel === undefined) {
    return text + key;
  }

  if (text.length === 0) return key;

  const prefix = text.slice(0, -1);
  const last = text[text.length - 1];

  const lastInitial = INITIAL_INDEX.get(last);
  if (lastInitial !== undefined) {
    if (keyVowel !== undefined) {
      return prefix + makeSyllable(lastInitial, keyVowel, 0);
    }
    return text + key;
  }

  const dec = decomposeIndices(last);
  if (!dec) {
    return text + key;
  }

  if (keyVowel !== undefined) {
    if (dec.f === 0) {
      const compound = COMPOUND_VOWELS[`${VOWELS[dec.v]}+${key}`];
      if (compound) {
        return prefix + makeSyllable(dec.i, VOWEL_INDEX.get(compound)!, 0);
      }
      return text + key;
    }

    const finalChar = FINALS[dec.f];
    const split = SPLIT_FINALS[finalChar];
    if (split) {
      const [c1, c2] = split;
      return (
        prefix +
        makeSyllable(dec.i, dec.v, FINAL_INDEX.get(c1)!) +
        makeSyllable(INITIAL_INDEX.get(c2)!, keyVowel, 0)
      );
    }

    return (
      prefix +
      makeSyllable(dec.i, dec.v, 0) +
      makeSyllable(INITIAL_INDEX.get(finalChar)!, keyVowel, 0)
    );
  }

  // key is a consonant
  if (dec.f === 0) {
    const fIdx = FINAL_INDEX.get(key);
    if (fIdx !== undefined) {
      return prefix + makeSyllable(dec.i, dec.v, fIdx);
    }
    return text + key;
  }

  const compoundFinal = COMPOUND_FINALS[`${FINALS[dec.f]}+${key}`];
  if (compoundFinal) {
    return prefix + makeSyllable(dec.i, dec.v, FINAL_INDEX.get(compoundFinal)!);
  }

  return text + key;
}

export function composeBackspace(text: string): string {
  if (text.length === 0) return '';

  const prefix = text.slice(0, -1);
  const last = text[text.length - 1];
  const dec = decomposeIndices(last);
  if (!dec) return prefix;

  if (dec.f > 0) {
    const splitFinal = SPLIT_FINALS[FINALS[dec.f]];
    if (splitFinal) {
      return prefix + makeSyllable(dec.i, dec.v, FINAL_INDEX.get(splitFinal[0])!);
    }
    return prefix + makeSyllable(dec.i, dec.v, 0);
  }

  const splitVowel = SPLIT_VOWELS[VOWELS[dec.v]];
  if (splitVowel) {
    return prefix + makeSyllable(dec.i, VOWEL_INDEX.get(splitVowel[0])!, 0);
  }

  return prefix + INITIALS[dec.i];
}
