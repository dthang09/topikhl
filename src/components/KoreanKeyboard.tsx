'use client';

import { useEffect, useRef, useState } from 'react';
import { composeAppend, composeBackspace } from '@/lib/hangulCompose';

type KeyDef = {
  code: string;
  latin: string;
  normal: string;
  shift?: string;
  kind: 'consonant' | 'vowel';
};

const ROW_1: KeyDef[] = [
  { code: 'KeyQ', latin: 'Q', normal: 'ㅂ', shift: 'ㅃ', kind: 'consonant' },
  { code: 'KeyW', latin: 'W', normal: 'ㅈ', shift: 'ㅉ', kind: 'consonant' },
  { code: 'KeyE', latin: 'E', normal: 'ㄷ', shift: 'ㄸ', kind: 'consonant' },
  { code: 'KeyR', latin: 'R', normal: 'ㄱ', shift: 'ㄲ', kind: 'consonant' },
  { code: 'KeyT', latin: 'T', normal: 'ㅅ', shift: 'ㅆ', kind: 'consonant' },
  { code: 'KeyY', latin: 'Y', normal: 'ㅛ', kind: 'vowel' },
  { code: 'KeyU', latin: 'U', normal: 'ㅕ', kind: 'vowel' },
  { code: 'KeyI', latin: 'I', normal: 'ㅑ', kind: 'vowel' },
  { code: 'KeyO', latin: 'O', normal: 'ㅐ', shift: 'ㅒ', kind: 'vowel' },
  { code: 'KeyP', latin: 'P', normal: 'ㅔ', shift: 'ㅖ', kind: 'vowel' },
];

const ROW_2: KeyDef[] = [
  { code: 'KeyA', latin: 'A', normal: 'ㅁ', kind: 'consonant' },
  { code: 'KeyS', latin: 'S', normal: 'ㄴ', kind: 'consonant' },
  { code: 'KeyD', latin: 'D', normal: 'ㅇ', kind: 'consonant' },
  { code: 'KeyF', latin: 'F', normal: 'ㄹ', kind: 'consonant' },
  { code: 'KeyG', latin: 'G', normal: 'ㅎ', kind: 'consonant' },
  { code: 'KeyH', latin: 'H', normal: 'ㅗ', kind: 'vowel' },
  { code: 'KeyJ', latin: 'J', normal: 'ㅓ', kind: 'vowel' },
  { code: 'KeyK', latin: 'K', normal: 'ㅏ', kind: 'vowel' },
  { code: 'KeyL', latin: 'L', normal: 'ㅣ', kind: 'vowel' },
];

const ROW_3: KeyDef[] = [
  { code: 'KeyZ', latin: 'Z', normal: 'ㅋ', kind: 'consonant' },
  { code: 'KeyX', latin: 'X', normal: 'ㅌ', kind: 'consonant' },
  { code: 'KeyC', latin: 'C', normal: 'ㅊ', kind: 'consonant' },
  { code: 'KeyV', latin: 'V', normal: 'ㅍ', kind: 'consonant' },
  { code: 'KeyB', latin: 'B', normal: 'ㅠ', kind: 'vowel' },
  { code: 'KeyN', latin: 'N', normal: 'ㅜ', kind: 'vowel' },
  { code: 'KeyM', latin: 'M', normal: 'ㅡ', kind: 'vowel' },
];

const CODE_MAP = new Map<string, KeyDef>(
  [...ROW_1, ...ROW_2, ...ROW_3].map((k) => [k.code, k]),
);

function isOtherControlFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    // Allow capturing when focused on our Korean text input (lang="ko"), ignore password/number/etc.
    if (input.type !== 'text' || input.lang !== 'ko') return true;
  }
  return false;
}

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
  const [laptopMode, setLaptopMode] = useState(true);
  const [shifted, setShifted] = useState(false);
  const [physicalShift, setPhysicalShift] = useState(false);
  const [activeCode, setActiveCode] = useState<string | null>(null);

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const shiftedRef = useRef(shifted);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    shiftedRef.current = shifted;
  }, [shifted]);

  const flashKey = (code: string) => {
    setActiveCode(code);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setActiveCode(null);
    }, 150);
  };

  useEffect(() => {
    if (disabled || !laptopMode) {
      setPhysicalShift(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (isOtherControlFocused()) return;

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setPhysicalShift(true);
        return;
      }

      const keyDef = CODE_MAP.get(e.code);
      if (keyDef) {
        e.preventDefault();
        const useShift = e.shiftKey || shiftedRef.current;
        const ch = useShift && keyDef.shift ? keyDef.shift : keyDef.normal;
        onChangeRef.current(composeAppend(valueRef.current, ch));
        if (shiftedRef.current) setShifted(false);
        flashKey(keyDef.code);
        return;
      }

      if (e.code === 'Backspace') {
        if (!valueRef.current) return;
        e.preventDefault();
        onChangeRef.current(composeBackspace(valueRef.current));
        flashKey('Backspace');
        return;
      }

      if (e.code === 'Space') {
        // Don't hijack Space if user focused a button to click it
        if (document.activeElement?.tagName === 'BUTTON') return;
        e.preventDefault();
        onChangeRef.current(composeAppend(valueRef.current, ' '));
        if (shiftedRef.current) setShifted(false);
        flashKey('Space');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setPhysicalShift(false);
      }
    };

    const onBlur = () => {
      setPhysicalShift(false);
      setActiveCode(null);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [disabled, laptopMode]);

  const effectiveShift = shifted || physicalShift;

  const handleKey = (keyDef: KeyDef) => {
    if (disabled) return;
    const ch = effectiveShift && keyDef.shift ? keyDef.shift : keyDef.normal;
    onChange(composeAppend(value, ch));
    if (shifted) setShifted(false);
    flashKey(keyDef.code);
  };

  const handleSpace = () => {
    if (disabled) return;
    onChange(composeAppend(value, ' '));
    if (shifted) setShifted(false);
    flashKey('Space');
  };

  const handleBackspace = () => {
    if (disabled || !value) return;
    onChange(composeBackspace(value));
    flashKey('Backspace');
  };

  const handleClear = () => {
    if (disabled || !value) return;
    onChange('');
    if (shifted) setShifted(false);
  };

  const renderKey = (keyDef: KeyDef) => {
    const label = effectiveShift && keyDef.shift ? keyDef.shift : keyDef.normal;
    const isPressed = activeCode === keyDef.code;
    const colorClass =
      keyDef.kind === 'consonant'
        ? isPressed
          ? 'scale-95 border-indigo-500 bg-indigo-200 text-indigo-950 ring-2 ring-indigo-400/60 dark:border-indigo-400 dark:bg-indigo-700 dark:text-white'
          : 'border-indigo-200/80 bg-indigo-50/70 text-slate-900 hover:bg-indigo-100 active:bg-indigo-200 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-100 dark:hover:bg-indigo-900/60'
        : isPressed
          ? 'scale-95 border-teal-500 bg-teal-200 text-teal-950 ring-2 ring-teal-400/60 dark:border-teal-400 dark:bg-teal-700 dark:text-white'
          : 'border-teal-200/80 bg-teal-50/70 text-slate-900 hover:bg-teal-100 active:bg-teal-200 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-100 dark:hover:bg-teal-900/60';

    return (
      <button
        key={keyDef.code}
        type="button"
        disabled={disabled}
        onClick={() => handleKey(keyDef)}
        title={`Phím ${keyDef.latin} → ${label}`}
        className={`relative flex h-11 min-w-0 flex-1 items-center justify-center rounded-lg border shadow-xs transition active:scale-95 disabled:opacity-40 sm:h-12 sm:rounded-xl ${colorClass}`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 left-1 font-sans text-[9px] font-bold leading-none text-slate-400 dark:text-slate-400 sm:text-[10px]"
        >
          {keyDef.latin}
        </span>
        <span lang="ko" className="font-kr pt-1.5 text-base font-bold sm:text-lg">
          {label}
        </span>
      </button>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-2 dark:border-slate-700 dark:bg-slate-800/60 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          ⌨️ Bàn phím tiếng Hàn
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setLaptopMode((prev) => !prev)}
            aria-pressed={laptopMode}
            title="Khi bật, gõ trực tiếp phím chữ cái trên laptop sẽ tự chuyển thành tiếng Hàn"
            className={`rounded-lg px-2 py-0.5 text-[11px] font-bold shadow-xs transition disabled:opacity-40 ${
              laptopMode
                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200'
                : 'bg-white text-slate-500 dark:bg-slate-900 dark:text-slate-400'
            }`}
          >
            Phím laptop: {laptopMode ? 'Bật' : 'Tắt'}
          </button>
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-slate-500 shadow-xs transition hover:text-slate-900 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            {open ? 'Ẩn' : 'Hiện'}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-1.5 select-none">
          <div className="flex gap-0.5 sm:gap-1.5">{ROW_1.map(renderKey)}</div>

          <div className="flex gap-0.5 px-1 sm:gap-1.5 sm:px-3">
            {ROW_2.map(renderKey)}
          </div>

          <div className="flex gap-0.5 sm:gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShifted((prev) => !prev)}
              aria-label="Chuyển phụ âm đôi (Shift)"
              aria-pressed={effectiveShift}
              className={`relative flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border text-base font-bold shadow-xs transition active:scale-95 disabled:opacity-40 sm:h-12 sm:w-12 sm:rounded-xl ${
                effectiveShift
                  ? 'border-indigo-500 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-0.5 left-1 text-[8px] font-bold leading-none ${
                  effectiveShift ? 'text-indigo-100' : 'text-slate-400'
                }`}
              >
                Shift
              </span>
              <span className="pt-1.5">⇧</span>
            </button>

            {ROW_3.map(renderKey)}

            <button
              type="button"
              disabled={disabled || !value}
              onClick={handleBackspace}
              aria-label="Xoá một nét (Backspace)"
              className={`relative flex h-11 w-9 shrink-0 items-center justify-center rounded-lg border text-base font-bold shadow-xs transition active:scale-95 disabled:opacity-40 sm:h-12 sm:w-12 sm:rounded-xl ${
                activeCode === 'Backspace'
                  ? 'scale-95 border-slate-500 bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0.5 left-1 text-[8px] font-bold leading-none text-slate-400"
              >
                Bksp
              </span>
              <span className="pt-1.5">⌫</span>
            </button>
          </div>

          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={disabled}
              onClick={handleSpace}
              className={`flex h-10 flex-1 items-center justify-center rounded-xl border text-xs font-semibold shadow-xs transition active:scale-[0.99] disabled:opacity-40 ${
                activeCode === 'Space'
                  ? 'scale-[0.99] border-indigo-400 bg-indigo-100 text-indigo-900 dark:bg-indigo-900/50 dark:text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              Khoảng trắng (Space)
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
