'use client';

import {
  EXERCISE_LABELS,
  unavailableReason,
  type ExerciseType,
  type Section,
} from '@/lib/exercises';
import type { Word } from '@/lib/types';

const DEFAULT_TYPES: ExerciseType[] = [
  'mcq',
  'match',
  'scramble',
  'listen-write',
  'picture-write',
  'cloze',
  'trace',
];

const PRESETS = [
  { label: 'Nhanh (10)', total: 10 },
  { label: 'Vừa (20)', total: 20 },
  { label: 'Đầy đủ (40)', total: 40 },
] as const;

export function ExercisePicker({
  value,
  onChange,
  words,
  allowedTypes,
  hasVoice = true,
  allowReading = false,
  locked = false,
  allowAllPlanned = false,
}: {
  value: Section[];
  onChange: (next: Section[]) => void;
  words: Word[];
  allowedTypes?: ExerciseType[];
  hasVoice?: boolean;
  allowReading?: boolean;
  locked?: boolean;
  allowAllPlanned?: boolean;
}) {
  const types =
    allowedTypes ??
    (allowReading ? [...DEFAULT_TYPES, 'reading'] : DEFAULT_TYPES);

  const getDisabledReason = (type: ExerciseType): string | null => {
    if (allowAllPlanned) {
      if (type === 'listen-write' && !hasVoice) {
        return 'Thiết bị chưa có giọng đọc tiếng Hàn';
      }
      return null;
    }
    if (type === 'reading' && allowReading) {
      return words.length === 0 ? 'Chưa có từ vựng nào' : null;
    }
    const baseReason = unavailableReason(type, words);
    if (baseReason) return baseReason;
    if (type === 'listen-write' && !hasVoice) {
      return 'Thiết bị chưa có giọng đọc tiếng Hàn';
    }
    return null;
  };

  const sectionMap = new Map<ExerciseType, number>(
    value.map((s) => [s.type, s.count]),
  );

  const totalCount = value.reduce((sum, s) => {
    if (getDisabledReason(s.type) !== null) return sum;
    return sum + s.count;
  }, 0);

  const toggleType = (type: ExerciseType) => {
    if (locked) return;
    if (sectionMap.has(type)) {
      onChange(value.filter((s) => s.type !== type));
    } else {
      const defaultCount = type === 'match' || type === 'reading' ? 1 : 5;
      onChange([...value, { type, count: defaultCount }]);
    }
  };

  const updateCount = (type: ExerciseType, raw: string) => {
    if (locked) return;
    const parsed = Number.parseInt(raw, 10);
    const clamped = Number.isFinite(parsed)
      ? Math.min(50, Math.max(1, parsed))
      : 1;
    onChange(
      value.map((s) => (s.type === type ? { ...s, count: clamped } : s)),
    );
  };

  const applyPreset = (targetTotal: number) => {
    if (locked) return;
    const enabled = types.filter((t) => getDisabledReason(t) === null);
    const preferred = enabled.filter((t) => t !== 'trace' && t !== 'reading');
    const pool = preferred.length > 0 ? preferred : enabled;
    if (pool.length === 0) {
      onChange([]);
      return;
    }

    const counts = new Map<ExerciseType, number>();
    let remaining = targetTotal;

    // Keep match to 1-2 groups so presets stay brisk.
    if (pool.includes('match') && pool.length > 1) {
      const matchCount = targetTotal >= 40 ? 2 : 1;
      counts.set('match', matchCount);
      remaining -= matchCount;
    }

    const others = pool.filter((t) => !counts.has(t));
    if (others.length > 0 && remaining > 0) {
      const base = Math.floor(remaining / others.length);
      let rem = remaining % others.length;
      for (const t of others) {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        const c = Math.min(50, base + extra);
        if (c > 0) {
          counts.set(t, c);
        }
      }
    } else if (pool.length === 1) {
      counts.set(pool[0], Math.min(50, targetTotal));
    }

    const next: Section[] = [];
    for (const t of pool) {
      const c = counts.get(t);
      if (c && c > 0) {
        next.push({ type: t, count: c });
      }
    }
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Chọn nhanh:
          </span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={locked}
              onClick={() => applyPreset(preset.total)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/15"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <span className="rounded-xl bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          Tổng: {totalCount} câu
        </span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {types.map((type) => {
          const reason = getDisabledReason(type);
          const disabled = reason !== null;
          const isLockedOrDisabled = disabled || locked;
          const checked = !disabled && sectionMap.has(type);
          const count = sectionMap.get(type) ?? (type === 'match' ? 1 : 5);

          return (
            <div
              key={type}
              className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition ${
                disabled
                  ? 'border-slate-200/70 bg-slate-50/70 opacity-60 dark:border-slate-800 dark:bg-slate-900/50'
                  : checked
                    ? `border-indigo-400 bg-indigo-50/50 dark:border-indigo-500/60 dark:bg-indigo-500/10 ${locked ? 'opacity-75' : ''}`
                    : `border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 ${locked ? 'opacity-65' : ''}`
              }`}
            >
              <label
                className={`flex min-w-0 items-start gap-3 ${
                  isLockedOrDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={isLockedOrDisabled}
                  onChange={() => toggleType(type)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                    {EXERCISE_LABELS[type]}
                  </p>
                  {reason && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {reason}
                    </p>
                  )}
                </div>
              </label>

              {checked && (
                <div className="flex items-center gap-1.5 pl-7">
                  {type === 'reading' ? (
                    <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                      1 bài
                    </span>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={count}
                        disabled={locked}
                        onChange={(e) => updateCount(type, e.target.value)}
                        aria-label={`Số câu ${EXERCISE_LABELS[type]}`}
                        className="w-16 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-center text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {type === 'match' ? 'nhóm' : 'câu'}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
