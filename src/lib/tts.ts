export function stripParens(text: string): string {
  return text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  return window.speechSynthesis ?? null;
}

function findKoreanVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  return synth
    .getVoices()
    .find((voice) => voice.lang.toLowerCase().startsWith('ko'));
}

export function speak(text: string): void {
  const synth = getSpeechSynthesis();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }

  const cleaned = stripParens(text);
  if (!cleaned) {
    return;
  }

  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.lang = 'ko-KR';

  const koreanVoice = findKoreanVoice(synth);
  if (koreanVoice) {
    utterance.voice = koreanVoice;
  }

  synth.speak(utterance);
}

export function hasKoreanVoice(): Promise<boolean> {
  const synth = getSpeechSynthesis();
  if (!synth) {
    return Promise.resolve(false);
  }

  const initialVoices = synth.getVoices();
  if (initialVoices.length > 0) {
    return Promise.resolve(Boolean(findKoreanVoice(synth)));
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;

    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', onVoicesChanged);
      resolve(result);
    };

    const onVoicesChanged = () => {
      finish(Boolean(findKoreanVoice(synth)));
    };

    const timer = setTimeout(() => {
      finish(Boolean(findKoreanVoice(synth)));
    }, 1000);

    synth.addEventListener?.('voiceschanged', onVoicesChanged);
  });
}
