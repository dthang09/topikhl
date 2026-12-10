import { describe, expect, it } from 'vitest';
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
