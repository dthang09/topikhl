export function stripParens(text: string): string {
  return text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

const MAX_CACHE_ENTRIES = 200;
const audioUrlCache = new Map<string, string>();
let currentAudio: HTMLAudioElement | null = null;
let playSeq = 0;

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  return window.speechSynthesis ?? null;
}

function speakWithSpeechSynthesis(cleaned: string): void {
  const synth = getSpeechSynthesis();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }

  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.lang = 'ko-KR';

  const koreanVoice = synth
    .getVoices()
    .find((voice) => voice.lang.toLowerCase().startsWith('ko'));
  if (koreanVoice) {
    utterance.voice = koreanVoice;
  }

  synth.speak(utterance);
}

async function getAudioUrl(cleaned: string): Promise<string> {
  const cached = audioUrlCache.get(cleaned);
  if (cached) {
    return cached;
  }

  const res = await fetch(`/api/tts?text=${encodeURIComponent(cleaned)}`);
  if (!res.ok) {
    throw new Error(`TTS request failed: ${res.status}`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  if (audioUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = audioUrlCache.get(oldestKey);
      audioUrlCache.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }
  audioUrlCache.set(cleaned, objectUrl);
  return objectUrl;
}

export function speak(text: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  const cleaned = stripParens(text);
  if (!cleaned) {
    return;
  }

  const seq = ++playSeq;

  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  window.speechSynthesis?.cancel();

  if (typeof Audio === 'undefined') {
    speakWithSpeechSynthesis(cleaned);
    return;
  }

  void getAudioUrl(cleaned)
    .then(async (url) => {
      if (seq !== playSeq) return;
      const audio = new Audio(url);
      currentAudio = audio;
      await audio.play();
    })
    .catch(() => {
      if (seq !== playSeq) return;
      speakWithSpeechSynthesis(cleaned);
    });
}

export function hasKoreanVoice(): Promise<boolean> {
  return Promise.resolve(
    typeof window !== 'undefined' && typeof Audio !== 'undefined',
  );
}
