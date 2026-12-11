'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoadmapMap } from '@/components/RoadmapMap';
import { useSettings } from '@/components/SettingsProvider';
import { UNITS } from '@/data/roadmap';
import { db } from '@/lib/db';
import {
  getCurrentLevel,
  recommendedDailyGoal,
  UNLOCK_THRESHOLD,
} from '@/lib/progress';
import { localDate } from '@/lib/srs';
import { computeStreak } from '@/lib/streak';
import type { UnitProgress } from '@/lib/types';

type DashboardStats = {
  streak: number;
  todayWords: number;
  dueCards: number;
  progress: Record<string, UnitProgress>;
};

const EMPTY_STATS: DashboardStats = {
  streak: 0,
  todayWords: 0,
  dueCards: 0,
  progress: {},
};

export default function HomePage() {
  const { settings, updateSettings } = useSettings();
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadDashboard = async () => {
      try {
        const today = localDate();
        const [days, dueCards, progressRows] = await Promise.all([
          db.days.toArray(),
          db.cards.where('due').belowOrEqual(today).count(),
          db.progress.toArray(),
        ]);

        if (cancelled) return;

        const todayLog = days.find((d) => d.date === today);
        const todayWords = (todayLog?.reviews ?? 0) + (todayLog?.newWords ?? 0);
        const progressMap: Record<string, UnitProgress> = {};
        for (const row of progressRows) {
          progressMap[row.unitId] = row;
        }

        setStats({
          streak: computeStreak(days, today),
          todayWords,
          dueCards,
          progress: progressMap,
        });
      } catch {
        // IndexedDB unavailable or rejected; keep default empty stats
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentLevel = getCurrentLevel(
    stats.progress,
    settings.unlockedLevels ?? [],
  );
  const autoDailyGoal = settings.autoDailyGoal !== false;
  const dailyGoal = autoDailyGoal
    ? recommendedDailyGoal(currentLevel)
    : Math.max(1, settings.dailyGoal);
  const goalRatio = Math.min(100, Math.round((stats.todayWords / dailyGoal) * 100));
  const goalReached = stats.todayWords >= dailyGoal;
  const completedUnits = UNITS.filter(
    (u) => (stats.progress[u.id]?.bestScore ?? 0) >= UNLOCK_THRESHOLD,
  ).length;

  return (
    <div className="space-y-8">
      {/* Top dashboard card */}
      <section
        aria-label="Tổng quan học tập hôm nay"
        className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="bg-gradient-to-r from-indigo-600 via-indigo-500 to-teal-500 px-5 py-6 text-white sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-kr text-xs font-semibold tracking-wide text-indigo-100 uppercase">
                안녕하세요 · Xin chào!
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Hôm nay học tiếng Hàn nhé
              </h1>
              <p className="mt-1 text-sm text-indigo-50/90">
                Đã hoàn thành {completedUnits}/{UNITS.length} bài trong lộ trình
                Hangul &amp; TOPIK I.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/review"
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
              >
                <span>Ôn tập ngay</span>
                <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white">
                  {loading ? '…' : stats.dueCards}
                </span>
              </Link>
              <Link
                href="/practice"
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-white/30 backdrop-blur-xs transition hover:bg-white/25"
              >
                <span aria-hidden="true">⚡</span>
                <span>Luyện tập tuỳ chọn</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Stat tiles */}
        <div className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          {/* Streak */}
          <div className="flex items-center gap-4 rounded-2xl border border-orange-100 bg-orange-50/60 p-4 dark:border-orange-500/20 dark:bg-orange-500/10">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-2xl dark:bg-orange-500/20">
              🔥
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Chuỗi ngày học
              </p>
              <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">
                {loading ? '…' : `${stats.streak} ngày`}
              </p>
            </div>
          </div>

          {/* Daily goal */}
          <div className="rounded-2xl border border-teal-100 bg-teal-50/60 p-4 dark:border-teal-500/20 dark:bg-teal-500/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Mục tiêu hôm nay
                </p>
                {autoDailyGoal && (
                  <span className="rounded-full bg-teal-100/90 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
                    Cấp {currentLevel}
                  </span>
                )}
              </div>
              <span
                className={`text-xs font-bold ${
                  goalReached
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-teal-700 dark:text-teal-300'
                }`}
              >
                {goalReached ? 'Đã đạt ✓' : `${goalRatio}%`}
              </span>
            </div>
            <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">
              {loading ? '…' : `${stats.todayWords} / ${dailyGoal} từ`}
            </p>
            <div
              className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-teal-100 dark:bg-slate-800"
              role="progressbar"
              aria-valuenow={Math.min(stats.todayWords, dailyGoal)}
              aria-valuemin={0}
              aria-valuemax={dailyGoal}
              aria-label="Tiến độ mục tiêu hôm nay"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all"
                style={{ width: `${goalRatio}%` }}
              />
            </div>
          </div>

          {/* Due cards */}
          <Link
            href="/review"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:hover:border-indigo-400/40"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Thẻ cần ôn hôm nay
              </p>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="text-xl font-bold text-slate-900 dark:text-white">
                  {loading ? '…' : `${stats.dueCards} thẻ`}
                </p>
                {stats.dueCards > 0 && (
                  <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white">
                    Đến hạn
                  </span>
                )}
              </div>
            </div>
            <span className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-xs transition group-hover:translate-x-0.5 dark:bg-slate-800 dark:text-indigo-300">
              Ôn →
            </span>
          </Link>
        </div>
      </section>

      {/* Interactive Roadmap */}
      <RoadmapMap
        progress={stats.progress}
        unlockAll={settings.unlockAll}
        unlockedLevels={settings.unlockedLevels ?? []}
        onUnlockLevel={(level) =>
          void updateSettings({
            unlockedLevels: Array.from(
              new Set([...(settings.unlockedLevels ?? []), level]),
            ),
          })
        }
      />
    </div>
  );
}
