import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockHead, mockPut, mockGenerateContent, MockBlobNotFoundError } = vi.hoisted(() => {
  class MockBlobNotFoundError extends Error {
    constructor(message = 'Blob not found') {
      super(message);
      this.name = 'BlobNotFoundError';
    }
  }
  return {
    mockHead: vi.fn(),
    mockPut: vi.fn(),
    mockGenerateContent: vi.fn(),
    MockBlobNotFoundError,
  };
});

vi.mock('@vercel/blob', () => ({
  head: mockHead,
  put: mockPut,
  BlobNotFoundError: MockBlobNotFoundError,
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function () {
    return {
      models: {
        generateContent: mockGenerateContent,
      },
    };
  }),
}));

import { checkPassword, requirePassword } from '@/server/auth';
import { AiError, toResponse } from '@/server/errors';
import { buildImagePrompt, STYLE_VERSION } from '@/server/cloudflare';
import { imageCacheKey } from '@/server/imageCache';
import { POST as imagePost } from '@/app/api/ai/image/route';
import { POST as enrichPost } from '@/app/api/ai/enrich/route';
import { POST as readingPost } from '@/app/api/ai/reading/route';
import { POST as vocabPost } from '@/app/api/ai/vocab/route';
import { POST as scanPost } from '@/app/api/ai/scan/route';

function makeReq(body: unknown, password?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (password !== undefined) {
    headers['x-app-password'] = password;
  }
  return new Request('http://localhost/api/ai/test', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('server AI APIs', () => {
  const originalEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_PASSWORD = 'secret-password';
    process.env.CF_ACCOUNT_ID = 'cf-acc-123';
    process.env.CF_API_TOKEN = 'cf-token-xyz';
    process.env.GEMINI_API_KEY = 'gemini-key-abc';
    process.env.BLOB_READ_WRITE_TOKEN = 'blob-token-123';

    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  describe('auth', () => {
    it('returns true for matching password and false for wrong/missing/different-length', () => {
      expect(checkPassword(makeReq({}, 'secret-password'))).toBe(true);
      expect(checkPassword(makeReq({}, 'wrong'))).toBe(false);
      expect(checkPassword(makeReq({}, 'secret-password-longer'))).toBe(false);
      expect(checkPassword(makeReq({}))).toBe(false);
    });

    it('returns false when APP_PASSWORD is unset or empty', () => {
      delete process.env.APP_PASSWORD;
      expect(checkPassword(makeReq({}, 'secret-password'))).toBe(false);
      process.env.APP_PASSWORD = '';
      expect(checkPassword(makeReq({}, ''))).toBe(false);
    });

    it('requirePassword throws AiError 401 on invalid password', () => {
      expect(() => requirePassword(makeReq({}, 'nope'))).toThrow(AiError);
      try {
        requirePassword(makeReq({}, 'nope'));
      } catch (e) {
        expect(e).toBeInstanceOf(AiError);
        expect((e as AiError).status).toBe(401);
        expect((e as AiError).code).toBe('password');
      }
    });
  });

  describe('errors.toResponse', () => {
    it('never leaks internal error messages in JSON body', async () => {
      const res1 = toResponse(new Error('SECRET_KEY_LEAK in stack'));
      expect(res1.status).toBe(502);
      const text1 = await res1.text();
      expect(text1).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text1)).toEqual({ error: 'upstream' });

      const res2 = toResponse(new AiError(502, 'upstream', 'SECRET_KEY_LEAK internal'));
      expect(res2.status).toBe(502);
      const text2 = await res2.text();
      expect(text2).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text2)).toEqual({ error: 'upstream' });
    });

    it('maps 429-like unknown errors to 429 quota without leaking details', async () => {
      const err = Object.assign(new Error('SECRET_KEY_LEAK RESOURCE_EXHAUSTED'), { status: 429 });
      const res = toResponse(err);
      expect(res.status).toBe(429);
      const text = await res.text();
      expect(text).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text)).toEqual({ error: 'quota' });
    });
  });

  describe('POST /api/ai/image', () => {
    it('returns 401 when password is wrong or missing', async () => {
      const resMissing = await imagePost(makeReq({ english: 'apple' }));
      expect(resMissing.status).toBe(401);
      expect(await resMissing.json()).toEqual({ error: 'password' });

      const resWrong = await imagePost(makeReq({ english: 'apple' }, 'bad-pass'));
      expect(resWrong.status).toBe(401);
      expect(await resWrong.json()).toEqual({ error: 'password' });
    });

    it('returns 400 when english is empty or exceeds 60 chars', async () => {
      const resEmpty = await imagePost(makeReq({ english: '   ' }, 'secret-password'));
      expect(resEmpty.status).toBe(400);
      expect(await resEmpty.json()).toEqual({ error: 'bad_request' });

      const resLong = await imagePost(makeReq({ english: 'a'.repeat(61) }, 'secret-password'));
      expect(resLong.status).toBe(400);
      expect(await resLong.json()).toEqual({ error: 'bad_request' });
    });

    it('uses deterministic cache key and fixed style prompt', () => {
      expect(STYLE_VERSION).toBe('v1');
      expect(buildImagePrompt('  red apple  ')).toBe(
        'flat, colorful, cute illustration of red apple, white background, no text',
      );
      expect(imageCacheKey('Apple')).toBe(imageCacheKey('  apple '));
      expect(imageCacheKey('apple')).toMatch(/^img\/[a-f0-9]{64}\.jpg$/);
    });

    it('cache hit does NOT call fetch / generateImage', async () => {
      mockHead.mockResolvedValueOnce({ url: 'https://blob.example/img/cached.jpg' });

      const res = await imagePost(makeReq({ english: 'apple' }, 'secret-password'));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ url: 'https://blob.example/img/cached.jpg' });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockPut).not.toHaveBeenCalled();
    });

    it('cache miss generates image via Cloudflare and stores in Vercel Blob', async () => {
      mockHead.mockRejectedValueOnce(new MockBlobNotFoundError());
      const fakeBytes = Buffer.from('fake-jpeg-bytes').toString('base64');
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ result: { image: fakeBytes } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
      mockPut.mockResolvedValueOnce({ url: 'https://blob.example/img/new.jpg' });

      const res = await imagePost(makeReq({ english: 'red apple' }, 'secret-password'));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ url: 'https://blob.example/img/new.jpg' });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(
        'https://api.cloudflare.com/client/v4/accounts/cf-acc-123/ai/run/@cf/black-forest-labs/flux-1-schnell',
      );
      expect(JSON.parse(init.body as string)).toEqual({
        prompt: 'flat, colorful, cute illustration of red apple, white background, no text',
        steps: 4,
      });

      expect(mockPut).toHaveBeenCalledWith(
        imageCacheKey('red apple'),
        expect.any(Buffer),
        {
          access: 'public',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'image/jpeg',
        },
      );
    });

    it('falls back to data URL when BLOB_READ_WRITE_TOKEN is unset', async () => {
      delete process.env.BLOB_READ_WRITE_TOKEN;
      const fakeBytes = Buffer.from('fake-jpeg-bytes').toString('base64');
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ result: { image: fakeBytes } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

      const res = await imagePost(makeReq({ english: 'banana' }, 'secret-password'));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        url: `data:image/jpeg;base64,${fakeBytes}`,
      });
      expect(mockHead).not.toHaveBeenCalled();
      expect(mockPut).not.toHaveBeenCalled();
    });

    it('returns 429 { error: "quota" } when Cloudflare returns 429', async () => {
      mockHead.mockRejectedValueOnce(new MockBlobNotFoundError());
      fetchMock.mockResolvedValueOnce(
        new Response('Rate limit SECRET_KEY_LEAK', { status: 429 }),
      );

      const res = await imagePost(makeReq({ english: 'cat' }, 'secret-password'));
      expect(res.status).toBe(429);
      const text = await res.text();
      expect(text).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text)).toEqual({ error: 'quota' });
    });

    it('handles raw binary image response from Cloudflare', async () => {
      mockHead.mockRejectedValueOnce(new MockBlobNotFoundError());
      fetchMock.mockResolvedValueOnce(
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        }),
      );
      mockPut.mockResolvedValueOnce({ url: 'https://blob.example/img/raw.jpg' });

      const res = await imagePost(makeReq({ english: 'dog' }, 'secret-password'));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ url: 'https://blob.example/img/raw.jpg' });
    });
  });

  describe('POST /api/ai/enrich', () => {
    it('returns 401 when password is wrong', async () => {
      const res = await enrichPost(
        makeReq({ words: [{ korean: '사과', meaning: 'quả táo' }] }, 'wrong'),
      );
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'password' });
    });

    it('returns 400 when words is empty or > 30', async () => {
      const resEmpty = await enrichPost(makeReq({ words: [] }, 'secret-password'));
      expect(resEmpty.status).toBe(400);
      expect(await resEmpty.json()).toEqual({ error: 'bad_request' });

      const tooMany = Array.from({ length: 31 }, (_, i) => ({
        korean: `단어${i}`,
        meaning: `nghĩa ${i}`,
      }));
      const resTooMany = await enrichPost(makeReq({ words: tooMany }, 'secret-password'));
      expect(resTooMany.status).toBe(400);
      expect(await resTooMany.json()).toEqual({ error: 'bad_request' });
    });

    it('retries once when Gemini returns malformed JSON twice -> returns 502 and calls Gemini 2 times', async () => {
      mockGenerateContent
        .mockResolvedValueOnce({ text: 'not json' })
        .mockResolvedValueOnce({ text: 'not json' });

      const res = await enrichPost(
        makeReq({ words: [{ korean: '사과', meaning: 'quả táo' }] }, 'secret-password'),
      );
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'upstream' });
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('succeeds on retry when first Gemini response is malformed and second is valid', async () => {
      const valid = [
        {
          korean: '사과',
          romanization: 'sagwa',
          english: 'red apple',
          example: '사과를 먹어요.',
          exampleVi: 'Tôi ăn táo.',
          cloze: '___를 먹어요.',
        },
      ];
      mockGenerateContent
        .mockResolvedValueOnce({ text: 'not json' })
        .mockResolvedValueOnce({ text: JSON.stringify(valid) });

      const res = await enrichPost(
        makeReq({ words: [{ korean: '사과', meaning: 'quả táo' }] }, 'secret-password'),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ words: valid });
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('maps Gemini 429 / RESOURCE_EXHAUSTED to 429 quota without leaking secrets', async () => {
      mockGenerateContent.mockRejectedValueOnce(
        Object.assign(new Error('SECRET_KEY_LEAK RESOURCE_EXHAUSTED'), { status: 429 }),
      );

      const res = await enrichPost(
        makeReq({ words: [{ korean: '사과', meaning: 'quả táo' }] }, 'secret-password'),
      );
      expect(res.status).toBe(429);
      const text = await res.text();
      expect(text).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text)).toEqual({ error: 'quota' });
    });
  });

  describe('POST /api/ai/reading', () => {
    it('returns 401 when password is missing', async () => {
      const res = await readingPost(makeReq({ words: ['사과'], level: 1 }));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'password' });
    });

    it('returns 400 on invalid level or invalid words count', async () => {
      const resBadLevel = await readingPost(
        makeReq({ words: ['사과'], level: 7 }, 'secret-password'),
      );
      expect(resBadLevel.status).toBe(400);
      expect(await resBadLevel.json()).toEqual({ error: 'bad_request' });

      const resEmpty = await readingPost(makeReq({ words: [], level: 1 }, 'secret-password'));
      expect(resEmpty.status).toBe(400);

      const resTooMany = await readingPost(
        makeReq({ words: Array.from({ length: 21 }, (_, i) => `단어${i}`), level: 2 }, 'secret-password'),
      );
      expect(resTooMany.status).toBe(400);
    });

    it('returns valid ReadingResult on success', async () => {
      const reading = {
        passage: '오늘 시장에서 사과를 샀어요.',
        translation: 'Hôm nay tôi đã mua táo ở chợ.',
        questions: [
          { q: '무엇을 샀어요?', options: ['사과', '바나나', '포도', '딸기'], answer: 0 },
          { q: '어디에서 샀어요?', options: ['학교', '시장', '병원', '은행'], answer: 1 },
          { q: '언제 샀어요?', options: ['어제', '내일', '오늘', '주말'], answer: 2 },
        ],
      };
      mockGenerateContent.mockResolvedValueOnce({ text: JSON.stringify(reading) });

      const res = await readingPost(makeReq({ words: ['사과', '시장'], level: 1 }, 'secret-password'));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(reading);
    });

    it('retries once when reading schema is invalid twice -> 502 upstream', async () => {
      const badReading = {
        passage: '짧은 글',
        translation: 'Đoạn ngắn',
        questions: [{ q: 'Q1', options: ['A', 'B'], answer: 5 }],
      };
      mockGenerateContent
        .mockResolvedValueOnce({ text: JSON.stringify(badReading) })
        .mockResolvedValueOnce({ text: JSON.stringify(badReading) });

      const res = await readingPost(makeReq({ words: ['사과'], level: 1 }, 'secret-password'));
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'upstream' });
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });

    it('never leaks upstream error message on Gemini failure', async () => {
      mockGenerateContent.mockRejectedValueOnce(new Error('SECRET_KEY_LEAK internal failure'));

      const res = await readingPost(makeReq({ words: ['사과'], level: 1 }, 'secret-password'));
      expect(res.status).toBe(502);
      const text = await res.text();
      expect(text).not.toContain('SECRET_KEY_LEAK');
      expect(JSON.parse(text)).toEqual({ error: 'upstream' });
    });
  });

  describe('POST /api/ai/vocab', () => {
    it('returns 401 when password is wrong or missing', async () => {
      const resMissing = await vocabPost(makeReq({ level: 1, count: 8 }));
      expect(resMissing.status).toBe(401);
      expect(await resMissing.json()).toEqual({ error: 'password' });

      const resWrong = await vocabPost(makeReq({ level: 1, count: 8 }, 'wrong'));
      expect(resWrong.status).toBe(401);
      expect(await resWrong.json()).toEqual({ error: 'password' });
    });

    it('returns 400 on invalid level, count, topic, or exclude', async () => {
      const resBadLevel = await vocabPost(
        makeReq({ level: 7, count: 8 }, 'secret-password'),
      );
      expect(resBadLevel.status).toBe(400);
      expect(await resBadLevel.json()).toEqual({ error: 'bad_request' });

      const resLowCount = await vocabPost(
        makeReq({ level: 1, count: 3 }, 'secret-password'),
      );
      expect(resLowCount.status).toBe(400);

      const resHighCount = await vocabPost(
        makeReq({ level: 1, count: 31 }, 'secret-password'),
      );
      expect(resHighCount.status).toBe(400);

      const resFloatCount = await vocabPost(
        makeReq({ level: 1, count: 8.5 }, 'secret-password'),
      );
      expect(resFloatCount.status).toBe(400);

      const resLongTopic = await vocabPost(
        makeReq({ level: 1, count: 8, topic: 'a'.repeat(61) }, 'secret-password'),
      );
      expect(resLongTopic.status).toBe(400);

      const resTooManyExclude = await vocabPost(
        makeReq(
          {
            level: 1,
            count: 8,
            exclude: Array.from({ length: 201 }, (_, i) => `단어${i}`),
          },
          'secret-password',
        ),
      );
      expect(resTooManyExclude.status).toBe(400);
    });

    it('returns 200 valid words and passes exclude/topic to Gemini prompt', async () => {
      const valid = [
        {
          korean: '커피',
          meaning: 'cà phê',
          romanization: 'keopi',
          english: 'hot coffee cup',
          example: '아침에 커피를 마셔요.',
          exampleVi: 'Buổi sáng tôi uống cà phê.',
          cloze: '아침에 ___를 마셔요.',
        },
      ];
      mockGenerateContent.mockResolvedValueOnce({ text: JSON.stringify(valid) });

      const res = await vocabPost(
        makeReq(
          { level: 2, count: 8, topic: 'Quán cà phê', exclude: ['사과', '물'] },
          'secret-password',
        ),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ words: valid });
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      const callArg = mockGenerateContent.mock.calls[0][0] as { contents: string };
      expect(callArg.contents).toContain('Quán cà phê');
      expect(callArg.contents).toContain('사과, 물');
    });

    it('retries once on malformed JSON -> returns 502 and calls Gemini 2 times', async () => {
      mockGenerateContent
        .mockResolvedValueOnce({ text: 'not json' })
        .mockResolvedValueOnce({ text: JSON.stringify([{ korean: '사과' }]) });

      const res = await vocabPost(
        makeReq({ level: 1, count: 8 }, 'secret-password'),
      );
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'upstream' });
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    });
  });

  describe('POST /api/ai/scan', () => {
    it('returns 401 when password is wrong or missing', async () => {
      const resMissing = await scanPost(
        makeReq({ data: 'aGVsbG8=', mimeType: 'image/png' }),
      );
      expect(resMissing.status).toBe(401);
      expect(await resMissing.json()).toEqual({ error: 'password' });

      const resWrong = await scanPost(
        makeReq({ data: 'aGVsbG8=', mimeType: 'image/png' }, 'wrong'),
      );
      expect(resWrong.status).toBe(401);
      expect(await resWrong.json()).toEqual({ error: 'password' });
    });

    it('returns 400 when mimeType is unsupported or payload exceeds 10MB', async () => {
      const resBadMime = await scanPost(
        makeReq({ data: 'aGVsbG8=', mimeType: 'text/plain' }, 'secret-password'),
      );
      expect(resBadMime.status).toBe(400);
      expect(await resBadMime.json()).toEqual({ error: 'bad_request' });

      const resEmpty = await scanPost(
        makeReq({ data: '   ', mimeType: 'image/png' }, 'secret-password'),
      );
      expect(resEmpty.status).toBe(400);
      expect(await resEmpty.json()).toEqual({ error: 'bad_request' });

      const oversized = 'A'.repeat(14_000_004);
      const resTooLarge = await scanPost(
        makeReq(
          { data: oversized, mimeType: 'application/pdf' },
          'secret-password',
        ),
      );
      expect(resTooLarge.status).toBe(400);
      expect(await resTooLarge.json()).toEqual({ error: 'bad_request' });
    });

    it('returns 200 with extracted GeneratedWord[] for valid image/PDF base64', async () => {
      const valid = [
        {
          korean: '도서관',
          meaning: 'thư viện',
          romanization: 'doseogwan',
          english: 'public library building',
          example: '도서관에서 공부해요.',
          exampleVi: 'Tôi học ở thư viện.',
          cloze: '___에서 공부해요.',
        },
      ];
      mockGenerateContent.mockResolvedValueOnce({ text: JSON.stringify(valid) });

      const base64 = Buffer.from('fake-pdf-content').toString('base64');
      const res = await scanPost(
        makeReq(
          { data: base64, mimeType: 'application/pdf' },
          'secret-password',
        ),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ words: valid });
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      const callArg = mockGenerateContent.mock.calls[0][0] as {
        model: string;
        contents: unknown[];
      };
      expect(callArg.model).toBe('gemini-2.5-flash');
      expect(Array.isArray(callArg.contents)).toBe(true);
      expect(callArg.contents[0]).toEqual({
        inlineData: { data: base64, mimeType: 'application/pdf' },
      });
    });
  });
});
