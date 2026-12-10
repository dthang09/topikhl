'use client';

import { useState } from 'react';
import { isCorrectKo } from '@/lib/answer';
import type { Exercise } from '@/lib/exercises';
import { syllables } from '@/lib/hangul';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type ScrambleExercise = Extract<Exercise, { type: 'scramble' }>;

export function Scramble({
  exercise,
  onResult,
  hasVoice = true,
}: {
  exercise: ScrambleExercise;
  onResult: (res: { correct: boolean; wrongWord?: Word }) => void;
  hasVoice?: boolean;
}) {
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState<boolean | null>(null);

  const assembled = pickedIndices.map((idx) => exercise.tiles[idx]).join('');
  const locked = submitted !== null;

  const handlePickTile = (tileIndex: number) => {
    if (locked || pickedIndices.includes(tileIndex)) return;
    setPickedIndices((prev) => [...prev, tileIndex]);
  };

  const handleRemovePicked = (pos: number) => {
    if (locked) return;
    setPickedIndices((prev) => prev.filter((_, i) => i !== pos));
  };

  const handleClear = () => {
    if (locked) return;
    setPickedIndices([]);
  };

  const handleSubmit = () => {
    if (locked || pickedIndices.length === 0) return;
    const expected = syllables(exercise.word.korean).join('');
    const correct = isCorrectKo(assembled, expected);
    setSubmitted(correct);
    if (hasVoice) {
      speak(exercise.word.korean);
    }
    onResult({ correct, wrongWord: correct ? undefined : exercise.word });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-800/70">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Ghép các âm tiết thành từ tiếng Hàn đúng
        </p>
        <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
          {exercise.word.meaning}
        </p>
      </div>

      {/* Answer tray */}
      <div
        className={`flex min-h-16 flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-3 transition ${
          submitted === true
            ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-500/10'
            : submitted === false
              ? 'border-rose-400 bg-rose-50/70 dark:border-rose-500 dark:bg-rose-500/10'
              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        {pickedIndices.length === 0 ? (
          <span className="text-sm text-slate-400 dark:text-slate-500">
            Nhấn vào các âm tiết bên dưới theo đúng thứ tự...
          </span>
        ) : (
          pickedIndices.map((tileIdx, pos) => (
            <button
              key={`picked-${pos}-${tileIdx}`}
              type="button"
              disabled={locked}
              onClick={() => handleRemovePicked(pos)}
              lang="ko"
              className="rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-xl font-bold text-indigo-800 shadow-xs transition hover:bg-indigo-100 disabled:cursor-default dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200"
            >
              {exercise.tiles[tileIdx]}
            </button>
          ))
        )}
      </div>

      {/* Tile bank */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {exercise.tiles.map((tile, idx) => {
          const used = pickedIndices.includes(idx);
          return (
            <button
              key={`bank-${idx}-${tile}`}
              type="button"
              disabled={used || locked}
              onClick={() => handlePickTile(idx)}
              lang="ko"
              className={`rounded-xl border-2 px-4 py-2.5 text-xl font-bold transition ${
                used
                  ? 'border-slate-200 bg-slate-100 text-slate-300 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-600'
                  : 'border-slate-200 bg-white text-slate-900 shadow-xs hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-indigo-500'
              }`}
            >
              {tile}
            </button>
          );
        })}
      </div>

      {!locked && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleClear}
            disabled={pickedIndices.length === 0}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Xoá hết
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={pickedIndices.length === 0}
            className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Kiểm tra
          </button>
        </div>
      )}

      {submitted === false && (
        <p className="text-center text-sm font-semibold text-rose-600 dark:text-rose-400">
          Đáp án đúng:{' '}
          <span lang="ko" className="text-base font-bold">
            {exercise.word.korean}
          </span>
        </p>
      )}
    </div>
  );
}
