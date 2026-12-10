'use client';

import { useMemo, useState } from 'react';
import type { Exercise } from '@/lib/exercises';
import { mulberry32, shuffle } from '@/lib/rng';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type MatchExercise = Extract<Exercise, { type: 'match' }>;

function hashIds(words: Word[]): number {
  let h = 17;
  for (const w of words) {
    for (let i = 0; i < w.id.length; i += 1) {
      h = (h * 31 + w.id.charCodeAt(i)) >>> 0;
    }
  }
  return h;
}

export function Match({
  exercise,
  onResult,
  hasVoice = true,
}: {
  exercise: MatchExercise;
  onResult: (res: { correct: boolean; wrongWords?: Word[] }) => void;
  hasVoice?: boolean;
}) {
  const { leftItems, rightItems } = useMemo(() => {
    const seed = hashIds(exercise.pairs);
    const left = shuffle(exercise.pairs, mulberry32(seed + 1));
    let right = shuffle(exercise.pairs, mulberry32(seed + 97));
    if (
      exercise.pairs.length >= 2 &&
      right.every((w, i) => w.id === left[i].id)
    ) {
      right = [...right.slice(1), right[0]];
    }
    return { leftItems: left, rightItems: right };
  }, [exercise.pairs]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [mismatchPair, setMismatchPair] = useState<[string, string] | null>(
    null,
  );
  const [completed, setCompleted] = useState(false);

  const attemptMatch = (leftId: string, rightId: string) => {
    if (leftId === rightId) {
      const matchedWord = exercise.pairs.find((w) => w.id === leftId);
      if (matchedWord && hasVoice) {
        speak(matchedWord.korean);
      }
      const nextMatched = [...matchedIds, leftId];
      setMatchedIds(nextMatched);
      setSelectedLeft(null);
      setSelectedRight(null);
      setMismatchPair(null);

      if (nextMatched.length === exercise.pairs.length && !completed) {
        setCompleted(true);
        const wrongSet = new Set(wrongIds);
        const wrongWords = exercise.pairs.filter((w) => wrongSet.has(w.id));
        onResult({
          correct: wrongWords.length === 0,
          wrongWords,
        });
      }
    } else {
      setMismatchPair([leftId, rightId]);
      setWrongIds((prev) => {
        const next = new Set(prev);
        next.add(leftId);
        next.add(rightId);
        return Array.from(next);
      });
      setTimeout(() => {
        setSelectedLeft(null);
        setSelectedRight(null);
        setMismatchPair(null);
      }, 450);
    }
  };

  const handleLeftClick = (id: string) => {
    if (matchedIds.includes(id) || mismatchPair) return;
    if (selectedRight) {
      setSelectedLeft(id);
      attemptMatch(id, selectedRight);
    } else {
      setSelectedLeft(selectedLeft === id ? null : id);
    }
  };

  const handleRightClick = (id: string) => {
    if (matchedIds.includes(id) || mismatchPair) return;
    if (selectedLeft) {
      setSelectedRight(id);
      attemptMatch(selectedLeft, id);
    } else {
      setSelectedRight(selectedRight === id ? null : id);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Nối từ tiếng Hàn với nghĩa tiếng Việt tương ứng
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Đã nối {matchedIds.length} / {exercise.pairs.length} cặp
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <div className="space-y-2.5">
          {leftItems.map((word) => {
            const isMatched = matchedIds.includes(word.id);
            const isSelected = selectedLeft === word.id;
            const isMismatch = mismatchPair?.[0] === word.id;

            let cls =
              'border-slate-200 bg-white text-slate-900 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
            if (isMatched) {
              cls =
                'border-emerald-400 bg-emerald-50 text-emerald-700 opacity-75 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300';
            } else if (isMismatch) {
              cls =
                'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-200';
            } else if (isSelected) {
              cls =
                'border-indigo-600 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-200 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-500/30';
            }

            return (
              <button
                key={word.id}
                type="button"
                disabled={isMatched}
                onClick={() => handleLeftClick(word.id)}
                lang="ko"
                className={`w-full rounded-2xl border-2 px-3 py-3.5 text-center text-lg font-bold transition ${cls}`}
              >
                {word.korean}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {rightItems.map((word) => {
            const isMatched = matchedIds.includes(word.id);
            const isSelected = selectedRight === word.id;
            const isMismatch = mismatchPair?.[1] === word.id;

            let cls =
              'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
            if (isMatched) {
              cls =
                'border-emerald-400 bg-emerald-50 text-emerald-700 opacity-75 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-300';
            } else if (isMismatch) {
              cls =
                'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-200';
            } else if (isSelected) {
              cls =
                'border-indigo-600 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-200 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-500/30';
            }

            return (
              <button
                key={word.id}
                type="button"
                disabled={isMatched}
                onClick={() => handleRightClick(word.id)}
                className={`w-full rounded-2xl border-2 px-3 py-3.5 text-center text-sm font-semibold transition sm:text-base ${cls}`}
              >
                {word.meaning}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
