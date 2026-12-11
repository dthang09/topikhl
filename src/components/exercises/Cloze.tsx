'use client';

import { useState, type FormEvent } from 'react';
import { KoreanKeyboard } from '@/components/KoreanKeyboard';
import { isCorrectKo } from '@/lib/answer';
import type { Exercise } from '@/lib/exercises';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type ClozeExercise = Extract<Exercise, { type: 'cloze' }>;

export function Cloze({
  exercise,
  onResult,
  hasVoice = true,
}: {
  exercise: ClozeExercise;
  onResult: (res: { correct: boolean; wrongWord?: Word }) => void;
  hasVoice?: boolean;
}) {
  const [value, setValue] = useState('');
  const [submitted, setSubmitted] = useState<boolean | null>(null);
  const locked = submitted !== null;

  const parts = exercise.sentence.split(/_{2,}/);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (locked || !value.trim()) return;
    const correct = isCorrectKo(value, exercise.word.korean);
    setSubmitted(correct);
    if (hasVoice) {
      speak(exercise.sentence.replace(/_{2,}/, exercise.word.korean));
    }
    onResult({ correct, wrongWord: correct ? undefined : exercise.word });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-800/70">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Điền từ tiếng Hàn vào chỗ trống
        </p>

        <p
          lang="ko"
          className="mt-4 text-xl font-bold leading-relaxed text-slate-900 dark:text-white sm:text-2xl"
        >
          {parts.length > 1 ? (
            <>
              {parts[0]}
              <span
                className={`mx-1 inline-block min-w-20 rounded-xl border-b-2 px-3 py-0.5 align-baseline ${
                  submitted === true
                    ? 'border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : submitted === false
                      ? 'border-rose-500 bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
                      : 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                }`}
              >
                {locked ? exercise.word.korean : value || '___'}
              </span>
              {parts.slice(1).join('___')}
            </>
          ) : (
            exercise.sentence
          )}
        </p>

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Gợi ý:{' '}
          <strong>{exercise.word.exampleVi ?? exercise.word.meaning}</strong>
        </p>
      </div>

      <div className="mx-auto max-w-md space-y-3">
        <input
          type="text"
          lang="ko"
          autoFocus
          disabled={locked}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Gõ từ còn thiếu..."
          className="w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-center text-xl font-semibold text-slate-900 outline-none transition focus:border-indigo-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-indigo-400 dark:disabled:bg-slate-800"
        />

        {!locked && (
          <KoreanKeyboard
            value={value}
            onChange={setValue}
            disabled={locked}
          />
        )}

        {!locked && (
          <button
            type="submit"
            disabled={!value.trim()}
            className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Kiểm tra
          </button>
        )}
      </div>

      {locked && (
        <div
          className={`rounded-2xl p-4 text-center text-sm ${
            submitted
              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200'
          }`}
        >
          <p className="font-bold">
            Đáp án:{' '}
            <span lang="ko" className="text-lg">
              {exercise.word.korean}
            </span>{' '}
            ({exercise.word.meaning})
          </p>
        </div>
      )}
    </form>
  );
}
