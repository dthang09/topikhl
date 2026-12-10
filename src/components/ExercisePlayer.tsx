'use client';

import { useState, type ReactNode } from 'react';
import { Cloze } from '@/components/exercises/Cloze';
import { ListenWrite } from '@/components/exercises/ListenWrite';
import { Match } from '@/components/exercises/Match';
import { Mcq } from '@/components/exercises/Mcq';
import { PictureWrite } from '@/components/exercises/PictureWrite';
import { Reading } from '@/components/exercises/Reading';
import { Scramble } from '@/components/exercises/Scramble';
import { EXERCISE_LABELS, type Exercise } from '@/lib/exercises';
import { recordMistake } from '@/lib/mistakes';
import { speak } from '@/lib/tts';
import type { Word } from '@/lib/types';

export type ExerciseCompletePayload = {
  score: number;
  total: number;
  wrongWords: Word[];
  isRetry: boolean;
};

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

function describeExercise(ex: Exercise): { prompt: string; answer: string } {
  switch (ex.type) {
    case 'mcq': {
      const prompt =
        ex.direction === 'ko-vi' ? ex.word.korean : ex.word.meaning;
      const opt = ex.options[ex.answer] ?? '';
      return {
        prompt,
        answer: `${CIRCLE_NUMS[ex.answer] ?? `${ex.answer + 1})`} ${opt}`,
      };
    }
    case 'match':
      return {
        prompt: `Nối ${ex.pairs.length} cặp từ`,
        answer: ex.pairs.map((p) => `${p.korean} = ${p.meaning}`).join(' · '),
      };
    case 'scramble':
    case 'listen-write':
    case 'picture-write':
      return {
        prompt: ex.word.meaning,
        answer: `${ex.word.korean}${ex.word.romanization ? ` (${ex.word.romanization})` : ''}`,
      };
    case 'cloze':
      return {
        prompt: ex.sentence,
        answer: `${ex.word.korean} (${ex.word.meaning})`,
      };
    case 'reading':
      return {
        prompt: `Bài đọc (${ex.questions.length} câu hỏi)`,
        answer: ex.questions
          .map(
            (q, i) =>
              `Câu ${i + 1}: ${CIRCLE_NUMS[q.answer] ?? `${q.answer + 1})`} ${q.options[q.answer] ?? ''}`,
          )
          .join(' · '),
      };
    case 'trace':
      return {
        prompt: 'Tập viết',
        answer: ex.text,
      };
  }
}

export function ExercisePlayer({
  exercises,
  onComplete,
  hasVoice = true,
  showRomanization = false,
  title,
  summaryExtra,
  onExit,
  exitLabel = 'Quay lại',
}: {
  exercises: Exercise[];
  onComplete?: (result: ExerciseCompletePayload) => void;
  hasVoice?: boolean;
  showRomanization?: boolean;
  title?: string;
  summaryExtra?: ReactNode;
  onExit?: () => void;
  exitLabel?: string;
}) {
  const [activeList, setActiveList] = useState<Exercise[]>(exercises);
  const [isRetryWrong, setIsRetryWrong] = useState(false);
  const [runId, setRunId] = useState(0);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<Word[]>([]);
  const [wrongExercises, setWrongExercises] = useState<Exercise[]>([]);
  const [stepResult, setStepResult] = useState<boolean | null>(null);
  const [stepSavedMistake, setStepSavedMistake] = useState(false);
  const [stepOutcomes, setStepOutcomes] = useState<boolean[]>([]);
  const [showAnswers, setShowAnswers] = useState(true);
  const [finished, setFinished] = useState(false);

  const total = activeList.length;
  const current = activeList[index];

  const handleStepResult = (res: {
    correct: boolean;
    wrongWord?: Word;
    wrongWords?: Word[];
  }) => {
    if (stepResult !== null) return;
    setStepResult(res.correct);
    setStepOutcomes((prev) => [...prev, res.correct]);

    if (res.correct) {
      setScore((prev) => prev + 1);
    } else if (current) {
      setWrongExercises((prev) => [...prev, current]);
    }

    const newlyWrong: Word[] = [
      ...(res.wrongWord ? [res.wrongWord] : []),
      ...(res.wrongWords ?? []),
    ];
    setStepSavedMistake(newlyWrong.length > 0);

    if (newlyWrong.length > 0) {
      setWrongWords((prev) => {
        const seen = new Set(prev.map((w) => w.id));
        const next = [...prev];
        for (const w of newlyWrong) {
          if (!seen.has(w.id)) {
            seen.add(w.id);
            next.push(w);
          }
        }
        return next;
      });

      for (const w of newlyWrong) {
        void recordMistake(w.id);
      }
    }
  };

  const handleNext = () => {
    if (index + 1 < total) {
      setIndex((prev) => prev + 1);
      setStepResult(null);
      setStepSavedMistake(false);
      return;
    }

    setFinished(true);
    onComplete?.({
      score,
      total,
      wrongWords,
      isRetry: isRetryWrong,
    });
  };

  const handleRetryWrong = () => {
    if (wrongExercises.length === 0) return;
    setActiveList(wrongExercises);
    setIsRetryWrong(true);
    setRunId((prev) => prev + 1);
    setIndex(0);
    setScore(0);
    setWrongWords([]);
    setWrongExercises([]);
    setStepResult(null);
    setStepSavedMistake(false);
    setStepOutcomes([]);
    setFinished(false);
  };

  const handleRestartAll = () => {
    setActiveList(exercises);
    setIsRetryWrong(false);
    setRunId((prev) => prev + 1);
    setIndex(0);
    setScore(0);
    setWrongWords([]);
    setWrongExercises([]);
    setStepResult(null);
    setStepSavedMistake(false);
    setStepOutcomes([]);
    setFinished(false);
  };

  if (total === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p className="text-base font-bold text-slate-900 dark:text-white">
          Không có câu hỏi nào phù hợp với lựa chọn hiện tại.
        </p>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="mt-4 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 dark:bg-indigo-500"
          >
            {exitLabel}
          </button>
        )}
      </div>
    );
  }

  if (finished) {
    const percent = Math.round((score / total) * 100);
    return (
      <div className="mx-auto max-w-xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-md dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-3xl dark:bg-indigo-500/15">
          {percent >= 80 ? '🎉' : '💪'}
        </div>

        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Hoàn thành bài tập!
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Bạn trả lời đúng{' '}
            <strong className="text-slate-900 dark:text-white">
              {score} / {total}
            </strong>{' '}
            câu ({percent}%)
          </p>
        </div>

        {summaryExtra}

        {wrongWords.length > 0 && (
          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/70 p-4 text-left dark:border-rose-500/30 dark:bg-rose-500/10">
            <p className="text-xs font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
              Từ cần ôn thêm ({wrongWords.length})
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {wrongWords.map((w) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-2 text-slate-800 dark:text-slate-200"
                >
                  <span lang="ko" className="font-bold">
                    {w.korean}
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {w.meaning}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 text-left dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
              📋 Bảng đáp án chi tiết ({activeList.length} câu)
            </p>
            <button
              type="button"
              onClick={() => setShowAnswers((v) => !v)}
              className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {showAnswers ? 'Thu gọn' : 'Hiện đáp án'}
            </button>
          </div>
          {showAnswers && (
            <ol className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1 text-sm">
              {activeList.map((ex, i) => {
                const { prompt, answer } = describeExercise(ex);
                const ok = stepOutcomes[i];
                return (
                  <li
                    key={`ans-${runId}-${i}`}
                    className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-500 dark:text-slate-400">
                        Câu {i + 1} · {EXERCISE_LABELS[ex.type]}
                      </span>
                      <span
                        className={`font-bold ${
                          ok
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {ok ? '✓ Đúng' : '✕ Sai'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {prompt}
                    </p>
                    <p className="font-kr mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      Đáp án: {answer}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {wrongWords.length > 0 && wrongExercises.length > 0 && (
            <button
              type="button"
              onClick={handleRetryWrong}
              className="rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
            >
              Luyện lại các câu sai ({wrongExercises.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleRestartAll}
            className="rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Làm lại toàn bộ
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {exitLabel}
            </button>
          )}
        </div>
      </div>
    );
  }

  const progressPercent = Math.round(
    ((index + (stepResult !== null ? 1 : 0)) / total) * 100,
  );
  const itemKey = `${runId}-${index}`;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Header & progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            {title && (
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {title} ·
              </span>
            )}
            <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              {EXERCISE_LABELS[current.type]}
            </span>
          </div>
          <span>
            Câu {index + 1} / {total} · Đúng {score}
          </span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-500 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Exercise card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7">
        {current.type === 'mcq' && (
          <Mcq
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
            showRomanization={showRomanization}
          />
        )}
        {current.type === 'match' && (
          <Match
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'scramble' && (
          <Scramble
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'listen-write' && (
          <ListenWrite
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'picture-write' && (
          <PictureWrite
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'cloze' && (
          <Cloze
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'reading' && (
          <Reading
            key={itemKey}
            exercise={current}
            onResult={handleStepResult}
            hasVoice={hasVoice}
          />
        )}
        {current.type === 'trace' && (
          <div className="space-y-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Tập viết chữ Hangul
            </p>
            <p
              lang="ko"
              className="text-5xl font-bold text-slate-900 dark:text-white"
            >
              {current.text}
            </p>
            <div className="flex justify-center gap-3">
              {hasVoice && (
                <button
                  type="button"
                  onClick={() => speak(current.text)}
                  className="rounded-xl bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  🔊 Nghe phát âm
                </button>
              )}
              {stepResult === null && (
                <button
                  type="button"
                  onClick={() => handleStepResult({ correct: true })}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-emerald-700"
                >
                  Đã viết xong
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Feedback & Next */}
      {stepResult !== null && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
            stepResult
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
          }`}
        >
          <p className="text-sm font-bold">
            {stepResult
              ? '✓ Chính xác!'
              : stepSavedMistake
                ? '✕ Chưa chính xác — đã lưu vào từ hay sai.'
                : '✕ Chưa chính xác.'}
          </p>
          <button
            type="button"
            onClick={handleNext}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {index + 1 < total ? 'Câu tiếp theo →' : 'Xem kết quả'}
          </button>
        </div>
      )}
    </div>
  );
}
