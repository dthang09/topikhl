import { describe, expect, it } from 'vitest';
import type { ReadingResult, Word } from '@/lib/types';
import {
  buildWorksheet,
  decodeConfig,
  encodeConfig,
  PRINTABLE_TYPES,
  type WorksheetConfig,
} from '@/lib/worksheet';

const WORDS_NO_IMAGES: Word[] = [
  { id: 'w-1', korean: '사과', meaning: 'quả táo', cloze: '저는 ___를 먹어요.' },
  { id: 'w-2', korean: '바나나', meaning: 'quả chuối', cloze: '노란 ___가 맛있어요.' },
  { id: 'w-3', korean: '우유', meaning: 'sữa', cloze: '아침에 ___를 마셔요.' },
  { id: 'w-4', korean: '물', meaning: 'nước' },
  { id: 'w-5', korean: '밥', meaning: 'cơm' },
  { id: 'w-6', korean: '김치', meaning: 'kim chi' },
];

const SAMPLE_READING: ReadingResult = {
  passage: '저는 아침에 사과하고 우유를 먹어요. 바나나도 아주 맛있어요.',
  translation: 'Buổi sáng tôi ăn táo và uống sữa. Chuối cũng rất ngon.',
  questions: [
    {
      q: '아침에 무엇을 먹어요?',
      options: ['사과하고 우유', '김치하고 밥', '물만', '고기'],
      answer: 0,
    },
  ],
};

describe('worksheet config encoding', () => {
  it('roundtrips Vietnamese Unicode titles and full config cleanly', () => {
    const config: WorksheetConfig = {
      deckId: 'l1-u3-food',
      wordIds: ['w-1', 'w-2', 'w-3'],
      title: 'Phiếu bài tập Tiếng Hàn – Đồ ăn',
      sections: [
        { type: 'mcq', count: 5 },
        { type: 'match', count: 1 },
      ],
      direction: 'ko-vi',
      seed: 12345,
      answerKey: true,
      readingKey: 'ws-reading:l1-u3-food',
    };

    const encoded = encodeConfig(config);
    expect(typeof encoded).toBe('string');
    expect(encoded.length).toBeGreaterThan(0);
    // base64url should not contain +, /, or =
    expect(encoded).not.toMatch(/[+/=]/);

    const decoded = decodeConfig(encoded);
    expect(decoded).toEqual(config);
  });

  it('returns null on invalid or malformed encoded strings', () => {
    expect(decodeConfig('rác')).toBeNull();
    expect(decodeConfig('')).toBeNull();
    expect(decodeConfig('not-valid-base64!!!')).toBeNull();
  });
});

describe('buildWorksheet', () => {
  it('excludes listen-write from PRINTABLE_TYPES', () => {
    expect(PRINTABLE_TYPES).not.toContain('listen-write');
    expect(PRINTABLE_TYPES).toEqual([
      'picture-write',
      'match',
      'mcq',
      'cloze',
      'scramble',
      'reading',
      'trace',
    ]);
  });

  it('skips picture-write when words have no images', () => {
    const config: WorksheetConfig = {
      deckId: 'food',
      title: 'Phiếu Đồ ăn',
      sections: [
        { type: 'picture-write', count: 4 },
        { type: 'mcq', count: 4 },
      ],
      direction: 'ko-vi',
      seed: 42,
      answerKey: true,
    };

    const sections = buildWorksheet(WORDS_NO_IMAGES, config);
    expect(sections.map((s) => s.section)).toEqual(['mcq']);
    expect(sections[0].type).toBe('mcq');
    expect(sections[0].items).toHaveLength(4);
    expect(sections[0].title.length).toBeGreaterThan(0);
    expect(sections[0].instruction.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same seed and varies for different seeds', () => {
    const baseConfig: WorksheetConfig = {
      deckId: 'food',
      title: 'Phiếu Đồ ăn',
      sections: [
        { type: 'mcq', count: 6 },
        { type: 'match', count: 1 },
        { type: 'scramble', count: 3 },
      ],
      direction: 'mixed',
      seed: 777,
      answerKey: true,
    };

    const run1 = buildWorksheet(WORDS_NO_IMAGES, baseConfig);
    const run2 = buildWorksheet(WORDS_NO_IMAGES, baseConfig);
    expect(run1).toEqual(run2);

    const different = buildWorksheet(WORDS_NO_IMAGES, {
      ...baseConfig,
      seed: 888,
    });
    expect(different).not.toEqual(run1);
  });

  it('includes reading section only when reading data is passed', () => {
    const config: WorksheetConfig = {
      deckId: 'food',
      title: 'Phiếu Đọc hiểu',
      sections: [
        { type: 'mcq', count: 2 },
        { type: 'reading', count: 1 },
      ],
      direction: 'ko-vi',
      seed: 10,
      answerKey: true,
    };

    const withoutReading = buildWorksheet(WORDS_NO_IMAGES, config);
    expect(withoutReading.map((s) => s.section)).toEqual(['mcq']);

    const withReading = buildWorksheet(WORDS_NO_IMAGES, config, SAMPLE_READING);
    expect(withReading.map((s) => s.section)).toEqual(['mcq', 'reading']);
    const readingSec = withReading[1];
    expect(readingSec.items).toHaveLength(1);
    expect(readingSec.items[0]).toEqual({
      type: 'reading',
      passage: SAMPLE_READING.passage,
      translation: SAMPLE_READING.translation,
      questions: SAMPLE_READING.questions,
    });
  });

  it('filters words when wordIds is specified', () => {
    const config: WorksheetConfig = {
      deckId: 'food',
      wordIds: ['w-1', 'w-2'],
      title: 'Phiếu chọn lọc',
      sections: [{ type: 'mcq', count: 2 }],
      direction: 'ko-vi',
      seed: 5,
      answerKey: false,
    };

    const sections = buildWorksheet(WORDS_NO_IMAGES, config);
    expect(sections).toHaveLength(1);
    for (const item of sections[0].items) {
      if (item.type === 'mcq') {
        expect(['w-1', 'w-2']).toContain(item.word.id);
      }
    }
  });
});
