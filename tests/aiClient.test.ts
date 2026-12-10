import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AiClientError,
  aiEnrich,
  aiGenerateVocab,
  aiImage,
  aiReading,
  aiScanVocab,
  clearSavedPassword,
  generateDeckImages,
  getSavedPassword,
  registerPasswordPrompt,
  savePassword,
} from '@/lib/aiClient';
import { db } from '@/lib/db';
import type { Deck } from '@/lib/types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('aiClient', () => {
  let unregisterPrompt: (() => void) | null = null;

  beforeEach(async () => {
    await db.delete();
    await db.open();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (unregisterPrompt) {
      unregisterPrompt();
      unregisterPrompt = null;
    }
    vi.unstubAllGlobals();
  });

  it('sends saved password in x-app-password header and returns image URL', async () => {
    await savePassword('secret-123');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/apple.png' }));
    vi.stubGlobal('fetch', fetchMock);

    const url = await aiImage('apple');

    expect(url).toBe('https://blob.example/apple.png');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchMock.mock.calls[0];
    expect(reqUrl).toBe('/api/ai/image');
    expect((reqInit?.headers as Record<string, string>)['x-app-password']).toBe(
      'secret-123',
    );
  });

  it('prompts for password when none saved, saves entered password, and succeeds', async () => {
    const promptMock = vi.fn(async () => 'fresh-pw');
    unregisterPrompt = registerPasswordPrompt(promptMock);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/cat.png' }));
    vi.stubGlobal('fetch', fetchMock);

    const url = await aiImage('cat');

    expect(url).toBe('https://blob.example/cat.png');
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(promptMock).toHaveBeenCalledWith(undefined);
    expect(await getSavedPassword()).toBe('fresh-pw');
    const [, reqInit] = fetchMock.mock.calls[0];
    expect((reqInit?.headers as Record<string, string>)['x-app-password']).toBe(
      'fresh-pw',
    );
  });

  it('on 401, re-prompts with "Sai mật khẩu" and retries', async () => {
    await savePassword('old-wrong-pw');
    const promptMock = vi.fn(async () => 'new-right-pw');
    unregisterPrompt = registerPasswordPrompt(promptMock);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'password' }, 401))
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/dog.png' }));
    vi.stubGlobal('fetch', fetchMock);

    const url = await aiImage('dog');

    expect(url).toBe('https://blob.example/dog.png');
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(promptMock).toHaveBeenCalledWith('Sai mật khẩu');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await getSavedPassword()).toBe('new-right-pw');
    const [, secondInit] = fetchMock.mock.calls[1];
    expect((secondInit?.headers as Record<string, string>)['x-app-password']).toBe(
      'new-right-pw',
    );
  });

  it('on 429 { error: "quota" }, throws AiClientError with code "quota" and Vietnamese message', async () => {
    await savePassword('ok-pw');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'quota' }, 429));
    vi.stubGlobal('fetch', fetchMock);

    await expect(aiImage('water')).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof AiClientError &&
        err.code === 'quota' &&
        err.message === 'Hết lượt tạo tự động hôm nay, mai thử lại'
      );
    });
  });

  it('on 502 or network error, throws AiClientError with code "upstream" and Vietnamese message', async () => {
    await savePassword('ok-pw');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'upstream' }, 502))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(aiEnrich([{ korean: '사과', meaning: 'quả táo' }])).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AiClientError &&
        err.code === 'upstream' &&
        err.message === 'Hệ thống đang bận, thử lại sau',
    );

    await expect(aiReading(['사과'], 1)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AiClientError &&
        err.code === 'upstream' &&
        err.message === 'Hệ thống đang bận, thử lại sau',
    );
  });

  it('clears saved password and throws cancelled when user dismisses prompt', async () => {
    await savePassword('to-clear');
    await clearSavedPassword();
    expect(await getSavedPassword()).toBeNull();

    const promptMock = vi.fn(async () => null);
    unregisterPrompt = registerPasswordPrompt(promptMock);

    await expect(aiImage('book')).rejects.toSatisfy(
      (err: unknown) => err instanceof AiClientError && err.code === 'cancelled',
    );
  });

  it('generateDeckImages persists partial progress and stops cleanly on quota', async () => {
    await savePassword('ok-pw');
    const deck: Deck = {
      id: 'upload-1',
      name: 'Test',
      source: 'upload',
      createdAt: 1,
      words: [
        { id: 'w1', korean: '사과', meaning: 'táo', english: 'apple' },
        { id: 'w2', korean: '물', meaning: 'nước', english: 'water', image: 'https://existing/water.png' },
        { id: 'w3', korean: '책', meaning: 'sách', english: 'book' },
        { id: 'w4', korean: '안녕', meaning: 'chào' },
      ],
    };
    await db.decks.put(deck);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/apple.png' }))
      .mockResolvedValueOnce(jsonResponse({ error: 'quota' }, 429));
    vi.stubGlobal('fetch', fetchMock);

    const progress: [number, number][] = [];
    const result = await generateDeckImages('upload-1', (done, total) => {
      progress.push([done, total]);
    });

    expect(result).toEqual({ generated: 1, stoppedByQuota: true });
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
    ]);

    const saved = await db.decks.get('upload-1');
    expect(saved?.words.find((w) => w.id === 'w1')?.image).toBe(
      'https://blob.example/apple.png',
    );
    expect(saved?.words.find((w) => w.id === 'w3')?.image).toBeUndefined();
  });

  it('generateDeckImages respects maxImages minus existing images', async () => {
    await savePassword('ok-pw');
    const deck: Deck = {
      id: 'upload-max',
      name: 'Max Test',
      source: 'upload',
      createdAt: 1,
      words: [
        { id: 'w1', korean: '물', meaning: 'nước', english: 'water', image: 'https://existing/water.png' },
        { id: 'w2', korean: '사과', meaning: 'táo', english: 'apple' },
        { id: 'w3', korean: '책', meaning: 'sách', english: 'book' },
        { id: 'w4', korean: '집', meaning: 'nhà', english: 'house' },
      ],
    };
    await db.decks.put(deck);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/apple.png' }))
      .mockResolvedValueOnce(jsonResponse({ url: 'https://blob.example/book.png' }));
    vi.stubGlobal('fetch', fetchMock);

    const progress: [number, number][] = [];
    const result = await generateDeckImages(
      'upload-max',
      (done, total) => {
        progress.push([done, total]);
      },
      3,
    );

    expect(result).toEqual({ generated: 2, stoppedByQuota: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);

    const saved = await db.decks.get('upload-max');
    expect(saved?.words.find((w) => w.id === 'w2')?.image).toBe(
      'https://blob.example/apple.png',
    );
    expect(saved?.words.find((w) => w.id === 'w3')?.image).toBe(
      'https://blob.example/book.png',
    );
    expect(saved?.words.find((w) => w.id === 'w4')?.image).toBeUndefined();
  });

  it('aiGenerateVocab sends options to /api/ai/vocab and returns generated words', async () => {
    await savePassword('ok-pw');
    const words = [
      {
        korean: '커피',
        meaning: 'cà phê',
        romanization: 'keopi',
        english: 'coffee cup',
        example: '커피를 마셔요.',
        exampleVi: 'Tôi uống cà phê.',
        cloze: '___를 마셔요.',
      },
    ];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ words }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await aiGenerateVocab({
      level: 1,
      count: 8,
      topic: 'Đồ uống',
      exclude: ['물'],
    });

    expect(result).toEqual(words);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchMock.mock.calls[0];
    expect(reqUrl).toBe('/api/ai/vocab');
    expect(JSON.parse(reqInit?.body as string)).toEqual({
      level: 1,
      count: 8,
      topic: 'Đồ uống',
      exclude: ['물'],
    });
  });

  it('aiScanVocab encodes File to base64 and posts to /api/ai/scan', async () => {
    await savePassword('ok-pw');
    const words = [
      {
        korean: '도서관',
        meaning: 'thư viện',
        romanization: 'doseogwan',
        english: 'library building',
        example: '도서관에 가요.',
        exampleVi: 'Tôi đi thư viện.',
        cloze: '___에 가요.',
      },
    ];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ words }));
    vi.stubGlobal('fetch', fetchMock);

    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const file = new File([bytes], 'vocab.png', { type: 'image/png' });

    const result = await aiScanVocab(file);

    expect(result).toEqual(words);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchMock.mock.calls[0];
    expect(reqUrl).toBe('/api/ai/scan');
    expect(JSON.parse(reqInit?.body as string)).toEqual({
      data: btoa(String.fromCharCode(...bytes)),
      mimeType: 'image/png',
    });
  });
});
