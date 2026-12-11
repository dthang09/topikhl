import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import {
  deleteSavedWorksheet,
  listSavedWorksheets,
  MAX_SAVED_WORKSHEETS,
  prepareSavedWorksheetForPrint,
  saveWorksheet,
  type SavedWorksheet,
} from '@/lib/savedWorksheets';
import type { ReadingResult, Word } from '@/lib/types';
import { decodeConfig } from '@/lib/worksheet';

const SAMPLE_WORDS: Word[] = [
  { id: 'w1', korean: '사과', meaning: 'quả táo', romanization: 'sagwa' },
  { id: 'w2', korean: '학교', meaning: 'trường học', romanization: 'hakgyo' },
  { id: 'w3', korean: '친구', meaning: 'bạn bè', romanization: 'chingu' },
  { id: 'w4', korean: '물', meaning: 'nước', romanization: 'mul' },
];

const SAMPLE_READING: ReadingResult = {
  passage: '저는 오늘 학교에 갔습니다. 친구와 사과를 먹었습니다.',
  translation: 'Hôm nay tôi đã đến trường. Tôi đã ăn táo cùng bạn.',
  questions: [
    {
      question: '오늘 어디에 갔습니까?',
      choices: ['학교', '집', '시장', '병원'],
      answerIndex: 0,
      explanation: 'Đoạn văn nói hôm nay đã đến trường.',
    },
  ],
};

function makeEntry(
  id: string,
  overrides: Partial<SavedWorksheet> = {},
): SavedWorksheet {
  return {
    id,
    title: `Đề kiểm tra ${id}`,
    deckName: 'TOPIK 1 · Cơ bản',
    config: {
      deckId: 'deck-original',
      title: `Đề kiểm tra ${id}`,
      sections: [{ type: 'mcq', count: 4 }],
      direction: 'ko-vi',
      seed: 123456,
      answerKey: true,
    },
    words: SAMPLE_WORDS,
    sectionCount: 1,
    questionCount: 4,
    createdAt: 1700000000000,
    ...overrides,
  };
}

describe('savedWorksheets', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('stores worksheets newest-first and lists them in order', async () => {
    expect(await listSavedWorksheets()).toEqual([]);

    const first = makeEntry('ws-1', { createdAt: 1000 });
    const second = makeEntry('ws-2', { createdAt: 2000 });
    const third = makeEntry('ws-3', { createdAt: 3000 });

    await saveWorksheet(first);
    await saveWorksheet(second);
    const afterThird = await saveWorksheet(third);

    expect(afterThird.map((w) => w.id)).toEqual(['ws-3', 'ws-2', 'ws-1']);
    const listed = await listSavedWorksheets();
    expect(listed.map((w) => w.id)).toEqual(['ws-3', 'ws-2', 'ws-1']);
  });

  it('caps stored worksheets at MAX_SAVED_WORKSHEETS', async () => {
    for (let i = 1; i <= MAX_SAVED_WORKSHEETS + 5; i += 1) {
      await saveWorksheet(makeEntry(`ws-${i}`, { createdAt: i }));
    }
    const listed = await listSavedWorksheets();
    expect(listed).toHaveLength(MAX_SAVED_WORKSHEETS);
    expect(listed[0].id).toBe(`ws-${MAX_SAVED_WORKSHEETS + 5}`);
  });

  it('deletes only the target entry', async () => {
    await saveWorksheet(makeEntry('ws-1'));
    await saveWorksheet(makeEntry('ws-2'));
    await saveWorksheet(makeEntry('ws-3'));

    const remaining = await deleteSavedWorksheet('ws-2');
    expect(remaining.map((w) => w.id)).toEqual(['ws-3', 'ws-1']);

    const listed = await listSavedWorksheets();
    expect(listed.map((w) => w.id)).toEqual(['ws-3', 'ws-1']);
  });

  it('prepares print URL and writes ws-merged and ws-reading into db.kv', async () => {
    const entry = makeEntry('abc-123', {
      reading: SAMPLE_READING,
      config: {
        deckId: 'deleted-deck-id',
        title: 'Phiếu có đọc hiểu',
        sections: [
          { type: 'mcq', count: 4 },
          { type: 'reading', count: 1 },
        ],
        direction: 'mixed',
        seed: 654321,
        answerKey: true,
      },
    });

    const url = await prepareSavedWorksheetForPrint(entry);
    expect(url.startsWith('/worksheet/print?c=')).toBe(true);

    const encoded = url.slice('/worksheet/print?c='.length);
    const decoded = decodeConfig(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.deckId).toBe('ws-merged:abc-123');
    expect(decoded?.readingKey).toBe('ws-reading:abc-123');
    expect(decoded?.seed).toBe(654321);
    expect(decoded?.title).toBe('Phiếu có đọc hiểu');

    const wordsRow = await db.kv.get('ws-merged:abc-123');
    expect(wordsRow?.value).toEqual(SAMPLE_WORDS);

    const readingRow = await db.kv.get('ws-reading:abc-123');
    expect(readingRow?.value).toEqual(SAMPLE_READING);
  });

  it('omits readingKey when entry has no reading', async () => {
    const entry = makeEntry('no-read-1');
    const url = await prepareSavedWorksheetForPrint(entry);
    const decoded = decodeConfig(url.slice('/worksheet/print?c='.length));

    expect(decoded?.deckId).toBe('ws-merged:no-read-1');
    expect(decoded?.readingKey).toBeUndefined();
    expect(await db.kv.get('ws-reading:no-read-1')).toBeUndefined();
  });
});
