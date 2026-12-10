'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Grade } from '@/lib/srs';
import { speak } from '@/lib/tts';
import type { CardState, Word } from '@/lib/types';
import { WordImage } from './WordImage';

const HANGUL_JAMO_RE = /^[\u1100-\u11FF\u3130-\u318F]+$/;

const GRADE_BUTTONS: {
  grade: Grade;
  keyHint: string;
  label: string;
  sublabel: string;
  classes: string;
}[] = [
  {
    grade: 'again',
    keyHint: '1',
    label: 'Quên',
    sublabel: 'Học lại ngay',
    classes:
      'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25',
  },
  {
    grade: 'hard',
    keyHint: '2',
    label: 'Khó',
    sublabel: 'Ôn sớm',
    classes:
      'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500/25',
  },
  {
    grade: 'good',
    keyHint: '3',
    label: 'Được',
    sublabel: 'Đúng nhịp',
    classes:
      'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25',
  },
  {
    grade: 'easy',
    keyHint: '4',
    label: 'Dễ',
    sublabel: 'Giãn lịch',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25',
  },
];

export function VoiceGuideBanner() {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 text-left font-semibold"
        aria-expanded={open}
      >
        <span>
          🔇 Thiết bị chưa có giọng đọc tiếng Hàn (ko-KR) — nút phát âm đang tạm
          ẩn
        </span>
        <span className="shrink-0 text-xs underline underline-offset-2">
          {open ? 'Thu gọn' : 'Hướng dẫn cài đặt'}
        </span>
      </button>

      {open && (
        <ul className="mt-3 space-y-1.5 border-t border-amber-200/80 pt-3 text-xs leading-relaxed text-amber-900/90 dark:border-amber-500/20 dark:text-amber-200/90">
          <li>
            <strong>Windows:</strong> Cài đặt → Thời gian &amp; ngôn ngữ → Giọng
            nói → Thêm giọng nói → chọn <em>Tiếng Hàn (한국어)</em> rồi tải lại
            trình duyệt.
          </li>
          <li>
            <strong>macOS:</strong> Cài đặt hệ thống → Trợ năng → Nội dung được
            đọc → Giọng nói hệ thống → Quản lý giọng nói → tải giọng{' '}
            <em>Tiếng Hàn (Yuna / Sora)</em>.
          </li>
          <li>
            <strong>iOS / iPadOS:</strong> Cài đặt → Trợ năng → Nội dung được
            đọc → Giọng nói → Tiếng Hàn → tải giọng đọc.
          </li>
          <li>
            <strong>Android:</strong> Cài đặt → Quản lý chung / Trợ năng →
            Chuyển văn bản thành giọng nói → Dịch vụ giọng nói của Google → Cài
            đặt dữ liệu giọng nói → tải <em>Tiếng Hàn</em>.
          </li>
        </ul>
      )}
    </div>
  );
}

export function Flashcard({
  word,
  card,
  onGrade,
  onToggleStar,
  showRomanization,
  hasVoice,
}: {
  word: Word;
  card?: CardState;
  onGrade: (g: Grade) => void;
  onToggleStar?: () => void;
  showRomanization: boolean;
  hasVoice: boolean;
}) {
  const [flipped, setFlipped] = useState(false);

  const submitGrade = useCallback(
    (grade: Grade) => {
      setFlipped(false);
      onGrade(grade);
    },
    [onGrade],
  );

  useEffect(() => {
    setFlipped(false);
  }, [word.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space' || event.key === 'Enter') {
        event.preventDefault();
        setFlipped((prev) => !prev);
        return;
      }

      if (!flipped) return;

      if (event.key === '1') {
        event.preventDefault();
        submitGrade('again');
      } else if (event.key === '2') {
        event.preventDefault();
        submitGrade('hard');
      } else if (event.key === '3') {
        event.preventDefault();
        submitGrade('good');
      } else if (event.key === '4') {
        event.preventDefault();
        submitGrade('easy');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [flipped, submitGrade]);

  const isHangulJamo =
    !word.image && HANGUL_JAMO_RE.test(word.korean.trim());
  const isStarred = Boolean(card?.starred);

  return (
    <div className="mx-auto w-full max-w-xl space-y-5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setFlipped((prev) => !prev)}
        aria-label={
          flipped
            ? 'Mặt sau thẻ ghi nhớ, nhấn để lật về mặt trước'
            : 'Mặt trước thẻ ghi nhớ, nhấn để xem nghĩa'
        }
        className="group relative flex min-h-[340px] cursor-pointer flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-200/50 transition hover:border-indigo-200 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/30 dark:hover:border-indigo-500/40 sm:p-8"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {flipped ? 'Mặt sau · Nghĩa & ví dụ' : 'Mặt trước · Tiếng Hàn'}
          </span>

          <div className="flex items-center gap-2">
            {hasVoice && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  speak(word.korean);
                }}
                aria-label={`Nghe phát âm ${word.korean}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-lg text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              >
                🔊
              </button>
            )}

            {onToggleStar && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleStar();
                }}
                aria-label={isStarred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao'}
                aria-pressed={isStarred}
                className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition ${
                  isStarred
                    ? 'border-amber-300 bg-amber-50 text-amber-500 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500 dark:hover:text-amber-300'
                }`}
              >
                {isStarred ? '⭐' : '☆'}
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        {!flipped ? (
          <div className="my-6 flex flex-col items-center justify-center gap-5 text-center">
            {isHangulJamo ? (
              <div className="flex h-28 w-28 flex-col items-center justify-center rounded-3xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-500/20">
                <span className="font-kr text-5xl font-bold leading-none">
                  {word.korean}
                </span>
                <span className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-teal-50">
                  Hangul
                </span>
              </div>
            ) : (
              <WordImage word={word} size={132} />
            )}

            <p className="font-kr text-4xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
              {word.korean}
            </p>
          </div>
        ) : (
          <div className="my-5 flex flex-col items-center justify-center gap-4 text-center">
            <div className="space-y-1.5">
              <p className="font-kr text-2xl font-bold text-indigo-600 dark:text-indigo-300 sm:text-3xl">
                {word.korean}
              </p>
              {showRomanization && word.romanization && (
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  [{word.romanization}]
                </p>
              )}
              <p className="pt-1 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                {word.meaning}
              </p>
            </div>

            {word.example && (
              <div className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/90 p-4 text-left dark:border-slate-700/80 dark:bg-slate-800/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      Ví dụ
                    </p>
                    <p className="font-kr text-base font-semibold text-slate-800 dark:text-slate-100">
                      {word.example}
                    </p>
                    {word.exampleVi && (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {word.exampleVi}
                      </p>
                    )}
                  </div>

                  {hasVoice && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        speak(word.example ?? '');
                      }}
                      aria-label="Nghe câu ví dụ"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-base text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-slate-800"
                    >
                      🔊
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer prompt */}
        <div className="text-center text-xs font-medium text-slate-400 dark:text-slate-500">
          {flipped
            ? 'Chọn mức độ nhớ bên dưới hoặc nhấn thẻ để lật lại'
            : 'Nhấn vào thẻ hoặc bấm Space để xem nghĩa'}
        </div>
      </div>

      {/* Grade controls when flipped */}
      {flipped ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {GRADE_BUTTONS.map((btn) => (
              <button
                key={btn.grade}
                type="button"
                onClick={() => submitGrade(btn.grade)}
                className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-3 text-center transition active:scale-[0.98] ${btn.classes}`}
              >
                <span className="text-sm font-bold">{btn.label}</span>
                <span className="mt-0.5 text-[11px] opacity-80">
                  {btn.sublabel} · [{btn.keyHint}]
                </span>
              </button>
            ))}
          </div>
          <p className="text-center text-xs text-slate-400 dark:text-slate-500">
            Phím tắt: Space / Enter để lật thẻ · 1–4 để đánh giá
          </p>
        </div>
      ) : (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setFlipped(true)}
            className="rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-700 active:scale-[0.99] dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Xem đáp án (Space)
          </button>
        </div>
      )}
    </div>
  );
}
