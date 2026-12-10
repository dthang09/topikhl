'use client';

import { useMemo, useState } from 'react';
import type { Exercise } from '@/lib/exercises';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

type ReadingExercise = Extract<Exercise, { type: 'reading' }>;

type PassageSegment = {
  text: string;
  word?: Word;
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function segmentPassage(passage: string, deckWords?: Word[]): PassageSegment[] {
  if (!deckWords || deckWords.length === 0) {
    return [{ text: passage }];
  }

  const byKorean = new Map<string, Word>();
  for (const w of deckWords) {
    const key = w.korean.trim();
    if (key.length > 0 && !byKorean.has(key)) {
      byKorean.set(key, w);
    }
  }

  const keys = Array.from(byKorean.keys()).sort((a, b) => b.length - a.length);
  if (keys.length === 0) {
    return [{ text: passage }];
  }

  const regex = new RegExp(keys.map(escapeRegExp).join('|'), 'g');
  const segments: PassageSegment[] = [];
  let lastIndex = 0;

  for (const match of passage.matchAll(regex)) {
    const start = match.index ?? 0;
    const text = match[0];
    if (start > lastIndex) {
      segments.push({ text: passage.slice(lastIndex, start) });
    }
    segments.push({ text, word: byKorean.get(text) });
    lastIndex = start + text.length;
  }

  if (lastIndex < passage.length) {
    segments.push({ text: passage.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ text: passage }];
}

export function Reading({
  exercise,
  onResult,
  hasVoice = true,
  deckWords,
}: {
  exercise: ReadingExercise;
  onResult?: (res: { correct: boolean }) => void;
  hasVoice?: boolean;
  deckWords?: Word[];
}) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [showTranslation, setShowTranslation] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);

  const segments = useMemo(
    () => segmentPassage(exercise.passage, deckWords),
    [exercise.passage, deckWords],
  );

  const hasHighlights = useMemo(
    () => segments.some((s) => Boolean(s.word)),
    [segments],
  );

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
    onResult?.({ correct: correctCount === exercise.questions.length });
  };

  const correctCount = submitted
    ? exercise.questions.filter((q, idx) => answers[idx] === q.answer).length
    : 0;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-700 dark:bg-slate-800/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Đoạn văn đọc hiểu
          </span>
          <div className="flex flex-wrap items-center gap-2">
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
                {showTranslation ? 'Ẩn bản dịch' : 'Xem bản dịch tiếng Việt'}
              </button>
            )}
          </div>
        </div>

        <p
          lang="ko"
          className="font-kr mt-3 whitespace-pre-line text-base leading-relaxed text-slate-900 dark:text-white sm:text-lg"
        >
          {segments.map((seg, idx) => {
            if (!seg.word) {
              return <span key={`seg-${idx}`}>{seg.text}</span>;
            }
            const word = seg.word;
            const active = selectedWord?.id === word.id;
            return (
              <button
                key={`seg-${idx}`}
                type="button"
                onClick={() =>
                  setSelectedWord((prev) => (prev?.id === word.id ? null : word))
                }
                className={`mx-0.5 inline rounded-md px-1 py-0.5 font-semibold underline decoration-dotted underline-offset-4 transition ${
                  active
                    ? 'bg-indigo-600 text-white decoration-white/80 dark:bg-indigo-500'
                    : 'bg-indigo-100/80 text-indigo-900 decoration-indigo-400 hover:bg-indigo-200/80 dark:bg-indigo-500/20 dark:text-indigo-200 dark:hover:bg-indigo-500/35'
                }`}
              >
                {seg.text}
              </button>
            );
          })}
        </p>

        {hasHighlights && !selectedWord && (
          <p className="mt-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Nhấn vào các từ được tô sáng để xem nghĩa và phiên âm.
          </p>
        )}

        {selectedWord && (
          <div
            role="status"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-indigo-200 bg-white p-3.5 shadow-xs dark:border-indigo-500/30 dark:bg-slate-900"
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  lang="ko"
                  className="font-kr text-base font-bold text-indigo-700 dark:text-indigo-300"
                >
                  {selectedWord.korean}
                </span>
                {selectedWord.romanization && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    [{selectedWord.romanization}]
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {selectedWord.meaning}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {hasVoice && (
                <button
                  type="button"
                  onClick={() => speak(selectedWord.korean)}
                  aria-label={`Nghe phát âm ${selectedWord.korean}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-sm text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  🔊
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedWord(null)}
                aria-label="Đóng nghĩa từ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>
          </div>
        )}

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
