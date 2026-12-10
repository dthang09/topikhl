'use client';

import { useState } from 'react';
import type { Exercise } from '@/lib/exercises';
import { speak } from '@/lib/tts';

type ReadingExercise = Extract<Exercise, { type: 'reading' }>;

export function Reading({
  exercise,
  onResult,
  hasVoice = true,
}: {
  exercise: ReadingExercise;
  onResult: (res: { correct: boolean }) => void;
  hasVoice?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [showTranslation, setShowTranslation] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const allAnswered =
    exercise.questions.length > 0 &&
    exercise.questions.every((_, idx) => answers[idx] !== undefined);

  const handleSelect = (qIdx: number, optIdx: number) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
  };

  const handleSubmit = () => {
    if (submitted || !allAnswered) return;
    setSubmitted(true);
    const correctCount = exercise.questions.filter(
      (q, idx) => answers[idx] === q.answer,
    ).length;
    onResult({ correct: correctCount === exercise.questions.length });
  };

  const correctCount = submitted
    ? exercise.questions.filter((q, idx) => answers[idx] === q.answer).length
    : 0;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-700 dark:bg-slate-800/70">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Đoạn văn đọc hiểu
          </span>
          <div className="flex items-center gap-2">
            {hasVoice && (
              <button
                type="button"
                onClick={() => speak(exercise.passage)}
                className="rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300"
              >
                🔊 Nghe đoạn văn
              </button>
            )}
            {exercise.translation && (
              <button
                type="button"
                onClick={() => setShowTranslation((prev) => !prev)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {showTranslation ? 'Ẩn bản dịch' : 'Xem bản dịch'}
              </button>
            )}
          </div>
        </div>

        <p
          lang="ko"
          className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-900 dark:text-white sm:text-lg"
        >
          {exercise.passage}
        </p>

        {showTranslation && exercise.translation && (
          <p className="mt-3 border-t border-slate-200 pt-3 text-sm leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
            {exercise.translation}
          </p>
        )}
      </div>

      <div className="space-y-4">
        {exercise.questions.map((question, qIdx) => {
          const picked = answers[qIdx];
          return (
            <div
              key={`q-${qIdx}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Câu {qIdx + 1}: {question.q}
              </p>
              <div className="mt-3 grid gap-2">
                {question.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const isCorrectOpt = optIdx === question.answer;

                  let cls =
                    'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200';
                  if (submitted) {
                    if (isCorrectOpt) {
                      cls =
                        'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-200';
                    } else if (isPicked) {
                      cls =
                        'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-200';
                    } else {
                      cls =
                        'border-slate-200/70 bg-slate-50/70 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500';
                    }
                  } else if (isPicked) {
                    cls =
                      'border-indigo-600 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200';
                  }

                  return (
                    <button
                      key={`q-${qIdx}-opt-${optIdx}`}
                      type="button"
                      disabled={submitted}
                      onClick={() => handleSelect(qIdx, optIdx)}
                      className={`rounded-xl border-2 px-3.5 py-2.5 text-left text-sm font-medium transition ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {!submitted ? (
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!allAnswered}
          className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          Kiểm tra bài đọc
        </button>
      ) : (
        <p className="text-center text-sm font-bold text-slate-700 dark:text-slate-200">
          Bạn trả lời đúng {correctCount} / {exercise.questions.length} câu hỏi
          đọc hiểu.
        </p>
      )}
    </div>
  );
}
