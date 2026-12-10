'use client';

import { useEffect, useState } from 'react';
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
  onImageGenerated,
}: {
  word: Word;
  size?: number;
  onImageGenerated?: (url: string) => void;
}) {
  void onImageGenerated;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [word.id, word.image]);

  if (word.image && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={word.image}
        alt={word.meaning}
        width={size}
        height={size}
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-2xl object-cover shadow-md ring-1 ring-slate-200/80 dark:ring-slate-700"
      />
    );
  }

  const gradient = TILE_GRADIENTS[hashId(word.id) % TILE_GRADIENTS.length];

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
