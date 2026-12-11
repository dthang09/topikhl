'use client';

import Link from 'next/link';
import { useState } from 'react';
import { getDeck, UNITS } from '@/data/roadmap';
import { isUnlocked, orderedUnits, UNLOCK_THRESHOLD } from '@/lib/progress';
import type { Unit, UnitProgress } from '@/lib/types';

type LevelMeta = {
  level: number;
  badge: string;
  title: string;
  subtitle: string;
  headerBg: string;
  accentRing: string;
  accentBg: string;
};

const LEVEL_META: LevelMeta[] = [
  {
    level: 0,
    badge: 'Cấp 0',
    title: 'Cấp 0: Bảng chữ cái Hangul (Người mới bắt đầu)',
    subtitle: 'Làm quen nguyên âm, phụ âm, patchim và ghép âm tiết tiếng Hàn',
    headerBg:
      'from-teal-500 to-emerald-500 dark:from-teal-600 dark:to-emerald-600',
    accentRing: 'ring-teal-200 dark:ring-teal-500/40',
    accentBg: 'bg-teal-500',
  },
  {
    level: 1,
    badge: 'Cấp 1',
    title: 'Cấp 1: Sơ cấp 1 (TOPIK 1)',
    subtitle: 'Từ vựng và mẫu câu giao tiếp nền tảng hằng ngày',
    headerBg:
      'from-indigo-500 to-blue-500 dark:from-indigo-600 dark:to-blue-600',
    accentRing: 'ring-indigo-200 dark:ring-indigo-500/40',
    accentBg: 'bg-indigo-500',
  },
  {
    level: 2,
    badge: 'Cấp 2',
    title: 'Cấp 2: Sơ cấp 2 (TOPIK 2)',
    subtitle: 'Mở rộng vốn từ thực tế và tự tin chinh phục TOPIK 2',
    headerBg:
      'from-rose-500 to-orange-400 dark:from-rose-600 dark:to-orange-500',
    accentRing: 'ring-rose-200 dark:ring-rose-500/40',
    accentBg: 'bg-rose-500',
  },
  {
    level: 3,
    badge: 'Cấp 3',
    title: 'Cấp 3: Trung cấp 1 (TOPIK 3)',
    subtitle: 'Giao tiếp công sở, xã hội và chủ đề thực tế nâng cao',
    headerBg:
      'from-amber-500 to-orange-500 dark:from-amber-600 dark:to-orange-600',
    accentRing: 'ring-amber-200 dark:ring-amber-500/40',
    accentBg: 'bg-amber-500',
  },
  {
    level: 4,
    badge: 'Cấp 4',
    title: 'Cấp 4: Trung cấp 2 (TOPIK 4)',
    subtitle: 'Kinh doanh, thời sự, học thuật cơ bản và văn viết TOPIK II',
    headerBg:
      'from-violet-500 to-purple-500 dark:from-violet-600 dark:to-purple-600',
    accentRing: 'ring-violet-200 dark:ring-violet-500/40',
    accentBg: 'bg-violet-500',
  },
  {
    level: 5,
    badge: 'Cấp 5',
    title: 'Cấp 5: Cao cấp 1 (TOPIK 5)',
    subtitle: 'Kinh tế, chính sách, nghị luận và thành ngữ tiếng Hàn',
    headerBg:
      'from-sky-500 to-cyan-500 dark:from-sky-600 dark:to-cyan-600',
    accentRing: 'ring-sky-200 dark:ring-sky-500/40',
    accentBg: 'bg-sky-500',
  },
  {
    level: 6,
    badge: 'Cấp 6',
    title: 'Cấp 6: Cao cấp 2 (TOPIK 6)',
    subtitle: 'Chuyên ngành cao cấp, học thuật và sắc thái bản ngữ',
    headerBg:
      'from-emerald-600 to-teal-700 dark:from-emerald-700 dark:to-teal-800',
    accentRing: 'ring-emerald-200 dark:ring-emerald-500/40',
    accentBg: 'bg-emerald-600',
  },
];

// Horizontal zig-zag offsets on the path (center -> right -> center -> left)
const ZIGZAG_CLASSES = [
  'sm:translate-x-0',
  'sm:translate-x-10',
  'sm:translate-x-0',
  'sm:-translate-x-10',
];

const MOBILE_ZIGZAG_CLASSES = [
  'translate-x-0',
  'translate-x-1.5',
  'translate-x-0',
  '-translate-x-1.5',
];

type RoadmapMapProps = {
  progress: Record<string, UnitProgress>;
  unlockAll: boolean;
  unlockedLevels?: number[];
  onUnlockLevel?: (level: number) => void;
  units?: Unit[];
};

export function RoadmapMap({
  progress,
  unlockAll,
  unlockedLevels = [],
  onUnlockLevel,
  units = UNITS,
}: RoadmapMapProps) {
  const [selectedLevel, setSelectedLevel] = useState<'all' | number>('all');
  const sorted = orderedUnits(units);
  const availableLevels = LEVEL_META.filter((meta) =>
    sorted.some((u) => u.level === meta.level),
  );
  const visibleLevels =
    selectedLevel === 'all'
      ? availableLevels
      : availableLevels.filter((meta) => meta.level === selectedLevel);
  const level1FirstUnit = sorted.find((u) => u.level === 1);
  const level1Unlocked = level1FirstUnit
    ? isUnlocked(level1FirstUnit, progress, unlockAll, sorted, unlockedLevels)
    : true;

  return (
    <section aria-label="Bản đồ lộ trình học" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Bản đồ lộ trình
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Đạt tối thiểu 80% ở bài kiểm tra cuối mỗi bài để mở khoá bài tiếp
            theo.
          </p>
        </div>
        {unlockAll && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            🔓 Đang bật mở khoá tất cả bài
          </span>
        )}
      </div>

      {/* Level filter pill bar */}
      <div
        role="tablist"
        aria-label="Lọc theo cấp độ"
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedLevel === 'all'}
          onClick={() => setSelectedLevel('all')}
          className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
            selectedLevel === 'all'
              ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Tất cả
        </button>
        {availableLevels.map((meta) => {
          const active = selectedLevel === meta.level;
          return (
            <button
              key={meta.level}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedLevel(meta.level)}
              className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
                active
                  ? `${meta.accentBg} text-white shadow-xs`
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {meta.badge}
            </button>
          );
        })}
      </div>

      <div className="space-y-8">
        {visibleLevels.map((meta) => {
          const levelUnits = sorted.filter((u) => u.level === meta.level);
          if (levelUnits.length === 0) return null;

          const completedCount = levelUnits.filter(
            (u) => (progress[u.id]?.bestScore ?? 0) >= UNLOCK_THRESHOLD,
          ).length;
          const totalWords = levelUnits.reduce(
            (sum, u) => sum + (getDeck(u.deckId)?.words.length ?? 0),
            0,
          );
          const levelItemLabel =
            levelUnits[0]?.kind === 'hangul' ? 'ký tự' : 'từ';
          const firstUnitUnlocked = isUnlocked(
            levelUnits[0],
            progress,
            unlockAll,
            sorted,
            unlockedLevels,
          );
          const isSkippedLevel = unlockedLevels.includes(meta.level);

          return (
            <div
              key={meta.level}
              className="min-w-0 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              {/* Level header banner */}
              <div
                className={`bg-gradient-to-r ${meta.headerBg} px-5 py-4 text-white sm:px-6`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold tracking-wide uppercase backdrop-blur-xs">
                        {meta.badge}
                      </span>
                      {isSkippedLevel && (
                        <span className="inline-block rounded-full bg-amber-300/90 px-2.5 py-0.5 text-xs font-bold text-slate-900 shadow-xs">
                          ⚡ Đã mở nhanh
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold leading-snug">
                      {meta.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-white/90 sm:text-sm">
                      {meta.subtitle}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/20 px-3.5 py-2 text-right backdrop-blur-xs">
                    <span className="block text-xs text-white/85">
                      Hoàn thành
                    </span>
                    <span className="text-base font-bold">
                      {completedCount} / {levelUnits.length} bài · {totalWords}{' '}
                      {levelItemLabel}
                    </span>
                  </div>
                </div>

                {meta.level > 0 &&
                  !firstUnitUnlocked &&
                  !unlockAll &&
                  onUnlockLevel && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => onUnlockLevel(meta.level)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-white/90 sm:text-sm"
                      >
                        ⏩ Bỏ qua cấp trước · Học cấp này
                      </button>
                    </div>
                  )}

                {meta.level === 0 &&
                  !level1Unlocked &&
                  !unlockAll &&
                  onUnlockLevel && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => onUnlockLevel(1)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/30 backdrop-blur-xs transition hover:bg-white/25"
                      >
                        Đã biết Hangul? ⏩ Nhảy lên Cấp 1
                      </button>
                    </div>
                  )}
              </div>

              {/* Zig-zag unit path */}
              <div className="relative px-4 py-6 sm:px-8">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-10 bottom-10 left-1/2 w-0.5 -translate-x-1/2 bg-gradient-to-b from-slate-200 via-slate-200 to-transparent dark:from-slate-700 dark:via-slate-700"
                />

                <ol className="relative mx-auto flex max-w-xl flex-col items-center gap-4">
                  {levelUnits.map((unit, idx) => {
                    const unitProgress = progress[unit.id];
                    const bestScore = unitProgress?.bestScore ?? 0;
                    const completed = bestScore >= UNLOCK_THRESHOLD;
                    const unlocked = isUnlocked(
                      unit,
                      progress,
                      unlockAll,
                      sorted,
                      unlockedLevels,
                    );
                    const deck = getDeck(unit.deckId);
                    const wordCount = deck?.words.length ?? 0;
                    const itemUnitLabel =
                      unit.kind === 'hangul' ? 'ký tự' : 'từ';
                    const scorePercent = Math.round(bestScore * 100);
                    const offsetClass = `${MOBILE_ZIGZAG_CLASSES[idx % MOBILE_ZIGZAG_CLASSES.length]} ${ZIGZAG_CLASSES[idx % ZIGZAG_CLASSES.length]}`;

                    const cardBody = (
                      <div className="flex items-center gap-2.5 sm:gap-3.5">
                        {/* Status node circle */}
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-base font-bold shadow-xs sm:h-12 sm:w-12 sm:text-lg ${
                            completed
                              ? 'bg-emerald-500 text-white shadow-emerald-500/25'
                              : unlocked
                                ? `${meta.accentBg} text-white ring-4 ${meta.accentRing}`
                                : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-500'
                          }`}
                        >
                          {completed ? (
                            <span aria-label="Hoàn thành">✓</span>
                          ) : unlocked ? (
                            <span>{unit.order}</span>
                          ) : (
                            <span aria-label="Đã khoá">🔒</span>
                          )}
                        </div>

                        {/* Text content */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                              Bài {unit.order}
                            </span>
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              · {wordCount} {itemUnitLabel}
                            </span>
                            {completed && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                Hoàn thành · {scorePercent}%
                              </span>
                            )}
                            {!completed && unlocked && bestScore > 0 && (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                                Cao nhất {scorePercent}%
                              </span>
                            )}
                            {!completed &&
                              unlocked &&
                              bestScore === 0 &&
                              unitProgress?.learned && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                                  Đã học · Chưa kiểm tra
                                </span>
                              )}
                          </div>

                          <p
                            className={`mt-0.5 truncate text-base font-bold ${
                              unlocked
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {unit.title}
                          </p>

                          {!unlocked && (
                            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                              Hoàn thành bài trước ≥ 80% để mở
                            </p>
                          )}
                        </div>

                        {/* Action indicator */}
                        {unlocked && (
                          <span
                            className={`shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-bold sm:px-3 ${
                              completed
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                            }`}
                          >
                            {completed ? 'Ôn lại' : 'Học ngay →'}
                          </span>
                        )}
                      </div>
                    );

                    return (
                      <li
                        key={unit.id}
                        className={`w-full min-w-0 max-w-md transition-transform ${offsetClass}`}
                      >
                        {unlocked ? (
                          <Link
                            href={`/learn/${unit.id}`}
                            className={`block rounded-2xl border p-3.5 transition hover:-translate-y-0.5 hover:shadow-md sm:p-4 ${
                              completed
                                ? 'border-emerald-200/90 bg-emerald-50/40 hover:border-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/5'
                                : 'border-slate-200 bg-white shadow-xs hover:border-indigo-300 dark:border-slate-700/80 dark:bg-slate-800/80 dark:hover:border-indigo-500/60'
                            }`}
                          >
                            {cardBody}
                          </Link>
                        ) : (
                          <div
                            aria-disabled="true"
                            title="Hoàn thành bài trước ≥ 80% để mở"
                            className="cursor-not-allowed rounded-2xl border border-dashed border-slate-200 bg-slate-50/90 p-3.5 opacity-75 dark:border-slate-800 dark:bg-slate-900/60 sm:p-4"
                          >
                            {cardBody}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
