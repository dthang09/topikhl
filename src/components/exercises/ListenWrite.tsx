'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { isCorrectKo } from '@/lib/answer';
import type { Exercise } from '@/lib/exercises';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type ListenWriteExercise = Extract<Exercise, { type: 'listen-write' }>;

export function ListenWrite({
  exercise,
  onResult,
  hasVoice = true,
}: {
  exercise: ListenWriteExercise;
  onResult: (res: { correct: boolean; wrongWord?: Word }) => void;
  hasVoice?: boolean;
}) {
  const [value, setValue] = useState('');
  const [submitted, setSubmitted] = useState<boolean | null>(null);
  const locked = submitted !== null;

  useEffect(() => {
    if (hasVoice) {
      speak(exercise.word.korean);
    }
  }, [exercise.word.korean, hasVoice]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (locked || !value.trim()) return;
    const correct = isCorrectKo(value, exercise.word.korean);
    setSubmitted(correct);
    onResult({ correct, wrongWord: correct ? undefined : exercise.word });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-800/70">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Nghe phát âm và gõ lại bằng tiếng Hàn
        </p>

        <div className="mt-4 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => speak(exercise.word.korean)}
            className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-3xl text-white shadow-md transition hover:bg-indigo-700 active:scale-95 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            aria-label="Phát lại âm thanh"
          >
            🔊
          </button>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nhấn để nghe lại
          </span>
        </div>

        {!hasVoice && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            Thiết bị chưa có giọng đọc tiếng Hàn. Gợi ý nghĩa:{' '}
            <strong>{exercise.word.meaning}</strong>
          </p>
        )}
      </div>

      <div className="mx-auto max-w-md space-y-3">
        <input
          type="text"
          lang="ko"
          autoFocus
          disabled={locked}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Gõ từ tiếng Hàn bạn nghe được..."
          className="w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-center text-xl font-semibold text-slate-900 outline-none transition focus:border-indigo-500 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-indigo-400 dark:disabled:bg-slate-800"
        />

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
            <span lang="ko" className="text-lg">
              {exercise.word.korean}
            </span>{' '}
            — {exercise.word.meaning}
          </p>
        </div>
      )}
    </form>
  );
}
