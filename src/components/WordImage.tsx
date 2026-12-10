'use client';

import { useEffect, useState } from 'react';
import { AiClientError, aiImage } from '@/lib/aiClient';
import { db } from '@/lib/db';
import type { Word } from '@/lib/types';

const TILE_GRADIENTS = [
  'from-indigo-500 to-sky-500',
  'from-teal-500 to-emerald-500',
  'from-rose-500 to-orange-400',
  'from-violet-500 to-fuchsia-500',
  'from-amber-500 to-rose-400',
  'from-cyan-500 to-indigo-500',
  'from-emerald-500 to-teal-600',
  'from-pink-500 to-indigo-500',
];

function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function WordImage({
  word,
  size = 120,
  deckId,
  allowGenerate,
  onImageGenerated,
}: {
  word: Word;
  size?: number;
  deckId?: string;
  allowGenerate?: boolean;
  onImageGenerated?: (url: string) => void;
}) {
  const [imgError, setImgError] = useState(false);
  const [localUrl, setLocalUrl] = useState<string | undefined>(word.image);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setImgError(false);
    setLocalUrl(word.image);
    setErrorMsg(null);
  }, [word.id, word.image]);

  const effectiveImage = localUrl || word.image;

  if (effectiveImage && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={effectiveImage}
        alt={word.meaning}
        width={size}
        height={size}
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-2xl object-cover shadow-md ring-1 ring-slate-200/80 dark:ring-slate-700"
      />
    );
  }

  const canGenerate =
    Boolean(word.english?.trim()) &&
    (allowGenerate ?? Boolean(deckId || onImageGenerated));

  const handleGenerate = async (event: React.MouseEvent) => {
    event.stopPropagation();
    const english = word.english?.trim();
    if (!english || generating) return;

    setGenerating(true);
    setErrorMsg(null);
    try {
      const url = await aiImage(english);
      setLocalUrl(url);
      setImgError(false);

      if (deckId) {
        const existingDeck = await db.decks.get(deckId);
        if (existingDeck && existingDeck.source === 'upload') {
          const updatedWords = existingDeck.words.map((w) =>
            w.id === word.id ? { ...w, image: url } : w,
          );
          await db.decks.put({ ...existingDeck, words: updatedWords });
        }
      }

      onImageGenerated?.(url);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg('Hệ thống đang bận, thử lại sau');
      }
    } finally {
      setGenerating(false);
    }
  };

  const gradient = TILE_GRADIENTS[hashId(word.id) % TILE_GRADIENTS.length];
  const compactButton = (
    <button
      type="button"
      disabled={generating}
      onClick={(e) => {
        void handleGenerate(e);
      }}
      className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[11px] font-bold text-indigo-700 shadow-xs ring-1 ring-indigo-200/80 transition hover:bg-white disabled:opacity-60 dark:bg-slate-900/95 dark:text-indigo-300 dark:ring-indigo-500/40 dark:hover:bg-slate-900"
    >
      {generating ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent"
          />
          <span>Đang tạo...</span>
        </>
      ) : (
        <span>✨ Tạo tranh</span>
      )}
    </button>
  );

  if (!canGenerate) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${gradient} p-3 text-center shadow-md ring-1 ring-black/5 dark:ring-white/10`}
        aria-label={word.meaning}
      >
        <span className="line-clamp-4 text-xs font-bold leading-snug text-white drop-shadow-xs sm:text-sm">
          {word.meaning}
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div
        style={{ width: size, height: size }}
        className={`flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br ${gradient} p-2 text-center shadow-md ring-1 ring-black/5 dark:ring-white/10`}
        aria-label={word.meaning}
      >
        <span
          className={`${
            size >= 96 ? 'line-clamp-2 text-xs sm:text-sm' : 'line-clamp-3 text-[11px]'
          } font-bold leading-snug text-white drop-shadow-xs`}
        >
          {word.meaning}
        </span>
        {size >= 96 && compactButton}
      </div>

      {size < 96 && compactButton}

      {errorMsg && (
        <p
          role="alert"
          className="max-w-[160px] text-center text-[11px] font-semibold text-rose-600 dark:text-rose-400"
        >
          {errorMsg}
        </p>
      )}
    </div>
  );
}
