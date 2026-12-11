'use client';

import { useState } from 'react';
import { composeAppend, composeBackspace } from '@/lib/hangulCompose';

type KeyDef = {
  normal: string;
  shift?: string;
  kind: 'consonant' | 'vowel';
};

const ROW_1: KeyDef[] = [
  { normal: 'ㅂ', shift: 'ㅃ', kind: 'consonant' },
  { normal: 'ㅈ', shift: 'ㅉ', kind: 'consonant' },
  { normal: 'ㄷ', shift: 'ㄸ', kind: 'consonant' },
  { normal: 'ㄱ', shift: 'ㄲ', kind: 'consonant' },
  { normal: 'ㅅ', shift: 'ㅆ', kind: 'consonant' },
  { normal: 'ㅛ', kind: 'vowel' },
  { normal: 'ㅕ', kind: 'vowel' },
  { normal: 'ㅑ', kind: 'vowel' },
  { normal: 'ㅐ', shift: 'ㅒ', kind: 'vowel' },
  { normal: 'ㅔ', shift: 'ㅖ', kind: 'vowel' },
];

const ROW_2: KeyDef[] = [
  { normal: 'ㅁ', kind: 'consonant' },
  { normal: 'ㄴ', kind: 'consonant' },
  { normal: 'ㅇ', kind: 'consonant' },
  { normal: 'ㄹ', kind: 'consonant' },
  { normal: 'ㅎ', kind: 'consonant' },
  { normal: 'ㅗ', kind: 'vowel' },
  { normal: 'ㅓ', kind: 'vowel' },
  { normal: 'ㅏ', kind: 'vowel' },
  { normal: 'ㅣ', kind: 'vowel' },
];

const ROW_3: KeyDef[] = [
  { normal: 'ㅋ', kind: 'consonant' },
  { normal: 'ㅌ', kind: 'consonant' },
  { normal: 'ㅊ', kind: 'consonant' },
  { normal: 'ㅍ', kind: 'consonant' },
  { normal: 'ㅠ', kind: 'vowel' },
  { normal: 'ㅜ', kind: 'vowel' },
  { normal: 'ㅡ', kind: 'vowel' },
];

export function KoreanKeyboard({
  value,
  onChange,
  disabled = false,
  defaultOpen = true,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [shifted, setShifted] = useState(false);

  const handleKey = (keyDef: KeyDef) => {
    if (disabled) return;
    const ch = shifted && keyDef.shift ? keyDef.shift : keyDef.normal;
    onChange(composeAppend(value, ch));
    if (shifted) setShifted(false);
  };

  const handleSpace = () => {
    if (disabled) return;
    onChange(composeAppend(value, ' '));
    if (shifted) setShifted(false);
  };

  const handleBackspace = () => {
    if (disabled || !value) return;
    onChange(composeBackspace(value));
  };

  const handleClear = () => {
    if (disabled || !value) return;
    onChange('');
    if (shifted) setShifted(false);
  };

  const renderKey = (keyDef: KeyDef) => {
    const label = shifted && keyDef.shift ? keyDef.shift : keyDef.normal;
    const colorClass =
      keyDef.kind === 'consonant'
        ? 'border-indigo-200/80 bg-indigo-50/70 text-slate-900 hover:bg-indigo-100 active:bg-indigo-200 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-100 dark:hover:bg-indigo-900/60'
        : 'border-teal-200/80 bg-teal-50/70 text-slate-900 hover:bg-teal-100 active:bg-teal-200 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-100 dark:hover:bg-teal-900/60';

    return (
      <button
        key={keyDef.normal}
        type="button"
        disabled={disabled}
        onClick={() => handleKey(keyDef)}
        lang="ko"
        className={`font-kr flex h-10 min-w-0 flex-1 items-center justify-center rounded-xl border text-base font-bold shadow-xs transition active:scale-95 disabled:opacity-40 sm:h-11 sm:text-lg ${colorClass}`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 dark:border-slate-700 dark:bg-slate-800/60">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between text-xs font-semibold text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
      >
        <span>⌨️ Bàn phím tiếng Hàn</span>
        <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-slate-500 shadow-xs dark:bg-slate-900 dark:text-slate-400">
          {open ? 'Ẩn' : 'Hiện'}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-1.5 select-none">
          <div className="flex gap-1 sm:gap-1.5">{ROW_1.map(renderKey)}</div>

          <div className="flex gap-1 px-2 sm:gap-1.5 sm:px-3">
            {ROW_2.map(renderKey)}
          </div>

          <div className="flex gap-1 sm:gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShifted((prev) => !prev)}
              aria-label="Chuyển phụ âm đôi"
              aria-pressed={shifted}
              className={`flex h-10 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-bold shadow-xs transition active:scale-95 disabled:opacity-40 sm:h-11 sm:w-12 ${
                shifted
                  ? 'border-indigo-500 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              ⇧
            </button>

            {ROW_3.map(renderKey)}

            <button
              type="button"
              disabled={disabled || !value}
              onClick={handleBackspace}
              aria-label="Xoá một nét"
              className="flex h-10 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-700 shadow-xs transition hover:bg-slate-100 active:scale-95 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:h-11 sm:w-12"
            >
              ⌫
            </button>
          </div>

          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={disabled}
              onClick={handleSpace}
              className="flex h-10 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Khoảng trắng (Cách)
            </button>
            <button
              type="button"
              disabled={disabled || !value}
              onClick={handleClear}
              className="flex h-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 shadow-xs transition hover:bg-rose-100 active:scale-95 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50"
            >
              Xoá hết
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
