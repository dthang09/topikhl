import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/tts/route';
import { hasKoreanVoice, speak, stripParens } from '@/lib/tts';

describe('tts helpers', () => {
  it('strips inline parenthetical notes for Korean TTS', () => {
    expect(stripParens('아이 (em bé)')).toBe('아이');
    expect(stripParens('사과')).toBe('사과');
    expect(stripParens('가방 (cặp sách) / 나무 (cái cây)')).toBe('가방 / 나무');
    expect(stripParens('  (chỉ ghi chú)  ')).toBe('');
  });

  it('handles SSR / missing window safely', async () => {
    expect(() => speak('안녕하세요')).not.toThrow();
    await expect(hasKoreanVoice()).resolves.toBe(false);
  });
});

describe('GET /api/tts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns 400 when text is missing, empty, or over 200 chars', async () => {
    const missing = await GET(new Request('http://localhost/api/tts'));
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toEqual({ error: 'bad_request' });

    const blank = await GET(new Request('http://localhost/api/tts?text=%20%20'));
    expect(blank.status).toBe(400);

    const tooLong = await GET(
      new Request(`http://localhost/api/tts?text=${'가'.repeat(201)}`),
    );
    expect(tooLong.status).toBe(400);
  });

  it('returns 200 audio/mpeg with Cache-Control when upstream succeeds', async () => {
    const mp3Bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(mp3Bytes, { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await GET(
      new Request('http://localhost/api/tts?text=%EC%95%88%EB%85%95'),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://translate.google.com/translate_tts?ie=UTF-8&tl=ko&client=tw-ob&q=%EC%95%88%EB%85%95',
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=604800, immutable',
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(mp3Bytes);
  });

  it('returns 502 when upstream fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('error', { status: 503 })),
    );

    const res = await GET(
      new Request('http://localhost/api/tts?text=%EC%82%AC%EA%B3%BC'),
    );

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({ error: 'upstream' });
  });
});
