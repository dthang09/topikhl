'use client';

import { useState } from 'react';
import type { Exercise } from '@/lib/exercises';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type McqExercise = Extract<Exercise, { type: 'mcq' }>;

export function Mcq({
  exercise,
  onResult,
  hasVoice = true,
  showRomanization = false,
}: {
  exercise: McqExercise;
  onResult: (res: { correct: boolean; wrongWord?: Word }) => void;
  hasVoice?: boolean;
  showRomanization?: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;

  const handleSelect = (index: number) => {
    if (answered) return;
    setSelected(index);
    const correct = index === exercise.answer;
    onResult({ correct, wrongWord: correct ? undefined : exercise.word });
  };

  const isKoToVi = exercise.direction === 'ko-vi';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-800/70">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {isKoToVi
            ? 'Chọn nghĩa tiếng Việt đúng'
            : 'Chọn từ tiếng Hàn tương ứng'}
        </p>

        <div className="mt-3 flex items-center justify-center gap-3">
          <p
            lang={isKoToVi ? 'ko' : 'vi'}
            className="text-3xl font-bold text-slate-900 dark:text-white sm:text-4xl"
          >
            {isKoToVi ? exercise.word.korean : exercise.word.meaning}
          </p>
          {isKoToVi && hasVoice && (
            <button
              type="button"
              onClick={() => speak(exercise.word.korean)}
              aria-label="Nghe phát âm"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 transition hover:bg-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30"
            >
              🔊
            </button>
          )}
        </div>

        {isKoToVi && showRomanization && exercise.word.romanization && (
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {exercise.word.romanization}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {exercise.options.map((option, idx) => {
          const isCorrectOption = idx === exercise.answer;
          const isSelected = idx === selected;

          let stateClass =
            'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-500/10';

          if (answered) {
            if (isCorrectOption) {
              stateClass =
                'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-200';
            } else if (isSelected) {
              stateClass =
                'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-200';
            } else {
              stateClass =
                'border-slate-200/70 bg-slate-50/70 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500';
            }
          }

          return (
            <button
              key={`${idx}-${option}`}
              type="button"
              disabled={answered}
              onClick={() => handleSelect(idx)}
              className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left font-semibold transition ${stateClass}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {idx + 1}
              </span>
              <span
                lang={isKoToVi ? 'vi' : 'ko'}
                className={isKoToVi ? 'text-base' : 'text-lg'}
              >
                {option}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
