import { describe, expect, it } from 'vitest';
import {
  availableTypes,
  generateExercises,
  unavailableReason,
} from '@/lib/exercises';
import { mulberry32, shuffle } from '@/lib/rng';
import type { Word } from '@/lib/types';

const SAMPLE_WORDS: Word[] = [
  {
    id: 'w-1',
    korean: '사과',
    meaning: 'quả táo',
    image: '/images/w-1.webp',
    cloze: '저는 ___를 먹어요.',
  },
  {
    id: 'w-2',
    korean: '바나나',
    meaning: 'quả chuối',
    image: '/images/w-2.webp',
    cloze: '노란 ___가 맛있어요.',
  },
  {
    id: 'w-3',
    korean: '우유',
    meaning: 'sữa',
    cloze: '아침에 ___를 마셔요.',
  },
];

describe('seeded rng', () => {
  it('produces deterministic sequence and pure shuffle', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);

    const input = [1, 2, 3, 4, 5];
    const s1 = shuffle(input, mulberry32(123));
    const s2 = shuffle(input, mulberry32(123));
    expect(s1).toEqual(s2);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('exercise availability', () => {
  it('disables match and mcq on a 1-word deck', () => {
    const oneWord = [SAMPLE_WORDS[0]];
    const types = availableTypes(oneWord);
    expect(types).not.toContain('match');
    expect(types).not.toContain('mcq');
    expect(unavailableReason('match', oneWord)).toBeTruthy();
    expect(unavailableReason('mcq', oneWord)).toBeTruthy();
  });

  it('disables picture-write when no words have images', () => {
    const noImg: Word[] = SAMPLE_WORDS.map((w) => ({
      id: w.id,
      korean: w.korean,
      meaning: w.meaning,
      cloze: w.cloze,
    }));
    const types = availableTypes(noImg);
    expect(types).not.toContain('picture-write');
    expect(unavailableReason('picture-write', noImg)).toBeTruthy();
  });

  it('disables scramble when words have < 2 distinct Hangul syllables', () => {
    const singleSyllable: Word[] = [
      { id: 's-1', korean: '물', meaning: 'nước' },
      { id: 's-2', korean: '하하', meaning: 'ha ha' },
    ];
    expect(availableTypes(singleSyllable)).not.toContain('scramble');
    expect(unavailableReason('scramble', singleSyllable)).toBeTruthy();
  });
});

describe('generateExercises', () => {
  it('uses min(4, words.length) options for mcq on a 3-word deck', () => {
    const list = generateExercises(
      SAMPLE_WORDS,
      [{ type: 'mcq', count: 3 }],
      { seed: 7, direction: 'ko-vi' },
    );
    expect(list).toHaveLength(3);
    for (const ex of list) {
      expect(ex.type).toBe('mcq');
      if (ex.type === 'mcq') {
        expect(ex.options).toHaveLength(3);
        expect(ex.options[ex.answer]).toBe(ex.word.meaning);
      }
    }
  });

  it('is deterministic given the same seed', () => {
    const sections = [
      { type: 'mcq' as const, count: 4 },
      { type: 'scramble' as const, count: 2 },
      { type: 'match' as const, count: 1 },
    ];
    const run1 = generateExercises(SAMPLE_WORDS, sections, {
      seed: 99,
      direction: 'mixed',
      order: 'shuffled',
    });
    const run2 = generateExercises(SAMPLE_WORDS, sections, {
      seed: 99,
      direction: 'mixed',
      order: 'shuffled',
    });
    expect(run1).toEqual(run2);
  });

  it('cycles reshuffled passes without back-to-back duplicate words when count > words.length', () => {
    const list = generateExercises(
      SAMPLE_WORDS,
      [{ type: 'mcq', count: 7 }],
      { seed: 42, direction: 'ko-vi' },
    );
    expect(list).toHaveLength(7);
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1];
      const curr = list[i];
      if (prev.type === 'mcq' && curr.type === 'mcq') {
        expect(curr.word.id).not.toBe(prev.word.id);
      }
    }
  });

  it('produces Hangul options when direction is vi-ko', () => {
    const list = generateExercises(
      SAMPLE_WORDS,
      [{ type: 'mcq', count: 3 }],
      { seed: 11, direction: 'vi-ko' },
    );
    expect(list).toHaveLength(3);
    for (const ex of list) {
      expect(ex.type).toBe('mcq');
      if (ex.type === 'mcq') {
        expect(ex.direction).toBe('vi-ko');
        for (const opt of ex.options) {
          expect(/[\uAC00-\uD7A3]/.test(opt)).toBe(true);
        }
        expect(ex.options[ex.answer]).toBe(ex.word.korean);
      }
    }
  });

  it('shuffles scramble tiles so they do not match the original word order', () => {
    const bananaOnly: Word[] = [SAMPLE_WORDS[1]];
    for (let seed = 1; seed <= 20; seed += 1) {
      const list = generateExercises(
        bananaOnly,
        [{ type: 'scramble', count: 1 }],
        { seed },
      );
      expect(list).toHaveLength(1);
      const ex = list[0];
      expect(ex.type).toBe('scramble');
      if (ex.type === 'scramble') {
        expect(ex.tiles.join('')).not.toBe('바나나');
        expect([...ex.tiles].sort()).toEqual(['바', '나', '나'].sort());
      }
    }
  });

  it('clamps section counts to [1, 50]', () => {
    const list = generateExercises(
      SAMPLE_WORDS,
      [{ type: 'listen-write', count: 100 }],
      { seed: 5 },
    );
    expect(list).toHaveLength(50);
  });

  it('generates shuffled Korean options for listen-write when words.length >= 2', () => {
    const list = generateExercises(
      SAMPLE_WORDS,
      [{ type: 'listen-write', count: 3 }],
      { seed: 19 },
    );
    expect(list).toHaveLength(3);
    for (const ex of list) {
      expect(ex.type).toBe('listen-write');
      if (ex.type === 'listen-write') {
        expect(ex.options).toBeDefined();
        expect(ex.options).toHaveLength(3);
        expect(ex.options).toContain(ex.word.korean);
        expect(new Set(ex.options).size).toBe(3);
      }
    }

    const single = generateExercises(
      [SAMPLE_WORDS[0]],
      [{ type: 'listen-write', count: 1 }],
      { seed: 19 },
    );
    expect(single[0].type === 'listen-write' && single[0].options).toBeUndefined();
  });

  it('produces solvable Hangul-only tiles for multi-word Korean phrases', () => {
    const phrase: Word[] = [
      { id: 'p-1', korean: '안녕히 가세요', meaning: 'tạm biệt' },
    ];
    const list = generateExercises(phrase, [{ type: 'scramble', count: 1 }], {
      seed: 3,
    });
    expect(list).toHaveLength(1);
    const ex = list[0];
    expect(ex.type).toBe('scramble');
    if (ex.type === 'scramble') {
      expect(ex.tiles.join('')).not.toBe('안녕히가세요');
      expect([...ex.tiles].sort()).toEqual(
        ['안', '녕', '히', '가', '세', '요'].sort(),
      );
    }
  });
});
