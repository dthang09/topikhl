'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '@/components/SettingsProvider';
import { UNITS } from '@/data/roadmap';
import { clearSavedPassword, getSavedPassword } from '@/lib/aiClient';
import { exportBackup, importBackup } from '@/lib/backup';
import { db } from '@/lib/db';
import {
  getCurrentLevel,
  recommendedDailyGoal,
  UNLOCK_THRESHOLD,
} from '@/lib/progress';
import { addDays, localDate } from '@/lib/srs';
import { computeStreak } from '@/lib/streak';
import type { DayLog, UnitProgress } from '@/lib/types';

type StatsState = {
  learnedWords: number;
  streak: number;
  totalReviews: number;
  completedUnits: number;
  days: DayLog[];
  progress: Record<string, UnitProgress>;
};

const EMPTY_STATS: StatsState = {
  learnedWords: 0,
  streak: 0,
  totalReviews: 0,
  completedUnits: 0,
  days: [],
  progress: {},
};

const GOAL_PRESETS = [5, 10, 20, 30];
const HEATMAP_DAYS = 84;

function formatViDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

function heatmapCellClass(total: number): string {
  if (total <= 0) {
    return 'bg-slate-100 dark:bg-slate-800';
  }
  if (total < 5) {
    return 'bg-emerald-200 dark:bg-emerald-900/80';
  }
  if (total < 10) {
    return 'bg-emerald-400 dark:bg-emerald-700';
  }
  if (total < 20) {
    return 'bg-emerald-500 dark:bg-emerald-500';
  }
  return 'bg-emerald-700 dark:bg-emerald-400';
}

export default function SettingsPage() {
  const { settings, refreshSettings, updateSettings } = useSettings();
  const [stats, setStats] = useState<StatsState>(EMPTY_STATS);
  const [today, setToday] = useState<string | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [hasPassword, setHasPassword] = useState(false);
  const [goalInput, setGoalInput] = useState(String(settings.dailyGoal));

  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [restoring, setRestoring] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGoalInput(String(settings.dailyGoal));
  }, [settings.dailyGoal]);

  const loadPageData = useCallback(async () => {
    setLoadingStats(true);
    const currentToday = localDate();
    setToday(currentToday);
    try {
      const [learnedWords, days, progressRows, savedPw] = await Promise.all([
        db.cards.count(),
        db.days.toArray(),
        db.progress.toArray(),
        getSavedPassword(),
      ]);

      const progressMap: Record<string, UnitProgress> = {};
      for (const row of progressRows) {
        progressMap[row.unitId] = row;
      }

      const completedUnits = UNITS.filter(
        (u) => (progressMap[u.id]?.bestScore ?? 0) >= UNLOCK_THRESHOLD,
      ).length;
      const totalReviews = days.reduce((sum, d) => sum + d.reviews, 0);

      setStats({
        learnedWords,
        streak: computeStreak(days, currentToday),
        totalReviews,
        completedUnits,
        days,
        progress: progressMap,
      });
      setHasPassword(Boolean(savedPw));
    } catch {
      // IndexedDB unavailable; keep defaults
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    void loadPageData();
  }, [loadPageData]);

  const heatmapWeeks = useMemo(() => {
    if (!today) return [];
    const dayMap = new Map<string, DayLog>();
    for (const d of stats.days) {
      dayMap.set(d.date, d);
    }

    const cells = Array.from({ length: HEATMAP_DAYS }, (_, idx) => {
      const date = addDays(today, -(HEATMAP_DAYS - 1) + idx);
      const log = dayMap.get(date);
      const reviews = log?.reviews ?? 0;
      const newWords = log?.newWords ?? 0;
      const total = reviews + newWords;
      return { date, reviews, newWords, total };
    });

    const weeks: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [stats.days, today]);

  const autoDailyGoal = settings.autoDailyGoal !== false;
  const currentLevel = getCurrentLevel(
    stats.progress,
    settings.unlockedLevels ?? [],
  );
  const autoGoalValue = recommendedDailyGoal(currentLevel);

  const handleGoalChange = (raw: string) => {
    setGoalInput(raw);
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 500) {
      void updateSettings({ dailyGoal: parsed, autoDailyGoal: false });
    }
  };

  const handleGoalBlur = () => {
    const parsed = Number.parseInt(goalInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setGoalInput(String(settings.dailyGoal));
      return;
    }
    const clamped = Math.min(500, Math.max(1, parsed));
    setGoalInput(String(clamped));
    if (clamped !== settings.dailyGoal || autoDailyGoal) {
      void updateSettings({ dailyGoal: clamped, autoDailyGoal: false });
    }
  };

  const handleForgetPassword = async () => {
    await clearSavedPassword();
    setHasPassword(false);
    setPasswordNotice('Đã xoá mật khẩu dùng chung khỏi máy này.');
  };

  const handleExportBackup = async () => {
    if (exporting) return;
    setExporting(true);
    setBackupNotice(null);
    try {
      const blob = await exportBackup();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `topik-backup-${localDate()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBackupNotice({
        kind: 'success',
        text: 'Đã tải file sao lưu JSON thành công.',
      });
    } catch {
      setBackupNotice({
        kind: 'error',
        text: 'Không thể tạo file sao lưu. Vui lòng thử lại.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePickRestoreFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (file) {
      setBackupNotice(null);
      setPendingRestoreFile(file);
    }
    event.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile || restoring) return;
    setRestoring(true);
    setBackupNotice(null);
    try {
      await importBackup(pendingRestoreFile);
      await refreshSettings();
      await loadPageData();
      setBackupNotice({
        kind: 'success',
        text: 'Khôi phục dữ liệu thành công! Toàn bộ tiến độ và cài đặt đã được cập nhật.',
      });
      setPendingRestoreFile(null);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'File sao lưu không hợp lệ';
      setBackupNotice({
        kind: 'error',
        text: message,
      });
      setPendingRestoreFile(null);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Cài đặt & Thống kê
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Theo dõi tiến độ học tiếng Hàn, tuỳ chỉnh giao diện và sao lưu dữ liệu
          trên máy của bạn.
        </p>
      </header>

      {/* 1. Thống kê học tập */}
      <section className="min-w-0 space-y-5 overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Thống kê học tập
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Dữ liệu được lưu trực tiếp trên trình duyệt này.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Từ đã học
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              {loadingStats ? '—' : stats.learnedWords}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Chuỗi ngày học
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {loadingStats ? '—' : `${stats.streak} 🔥`}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tổng lượt ôn tập
            </p>
            <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
              {loadingStats ? '—' : stats.totalReviews}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Bài đã hoàn thành
            </p>
            <p className="mt-1 text-2xl font-bold text-teal-600 dark:text-teal-400">
              {loadingStats ? '—' : `${stats.completedUnits}/${UNITS.length}`}
            </p>
          </div>
        </div>

        {/* 12-week (84-day) heatmap */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Hoạt động 12 tuần gần nhất (84 ngày)
            </h3>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span>Ít</span>
              <span className="h-3 w-3 rounded-[3px] bg-slate-100 dark:bg-slate-800" />
              <span className="h-3 w-3 rounded-[3px] bg-emerald-200 dark:bg-emerald-900/80" />
              <span className="h-3 w-3 rounded-[3px] bg-emerald-400 dark:bg-emerald-700" />
              <span className="h-3 w-3 rounded-[3px] bg-emerald-500 dark:bg-emerald-500" />
              <span className="h-3 w-3 rounded-[3px] bg-emerald-700 dark:bg-emerald-400" />
              <span>Nhiều</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            {loadingStats || !today ? (
              <div
                aria-busy="true"
                aria-label="Đang tải biểu đồ nhiệt hoạt động học tập"
                className="h-[146px] w-full max-w-[280px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
              />
            ) : (
              <div
                role="img"
                aria-label="Biểu đồ nhiệt hoạt động học tập 12 tuần gần nhất"
                className="inline-grid grid-flow-col gap-1.5"
              >
                {heatmapWeeks.map((week, weekIdx) => (
                  <div key={weekIdx} className="grid grid-rows-7 gap-1.5">
                    {week.map((cell) => {
                      const label =
                        cell.total > 0
                          ? `${formatViDate(cell.date)}: ${cell.total} lượt (${cell.reviews} ôn tập, ${cell.newWords} từ mới)`
                          : `${formatViDate(cell.date)}: Chưa học`;
                      return (
                        <div
                          key={cell.date}
                          title={label}
                          aria-label={label}
                          className={`h-4 w-4 rounded-[4px] transition-colors sm:h-4.5 sm:w-4.5 ${heatmapCellClass(cell.total)}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Cài đặt học tập & giao diện */}
      <section className="space-y-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Cài đặt học tập & giao diện
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Mọi thay đổi được lưu tự động ngay lập tức.
          </p>
        </div>

        {/* Daily goal */}
        <div className="space-y-4 border-b border-slate-100 pb-5 dark:border-slate-800">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Mục tiêu mỗi ngày
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Số từ/lượt học mỗi ngày để hoàn thành mục tiêu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {GOAL_PRESETS.map((preset) => {
                const active = !autoDailyGoal && settings.dailyGoal === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      void updateSettings({
                        dailyGoal: preset,
                        autoDailyGoal: false,
                      })
                    }
                    className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              <input
                type="number"
                min={1}
                max={500}
                value={goalInput}
                onChange={(e) => handleGoalChange(e.target.value)}
                onBlur={handleGoalBlur}
                aria-label="Nhập số từ mục tiêu mỗi ngày"
                className="w-20 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-center text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-2xl border border-teal-100/80 bg-teal-50/50 p-3.5 dark:border-teal-500/20 dark:bg-teal-500/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Tự động theo cấp độ hiện tại
                </p>
                {autoDailyGoal && (
                  <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800 dark:bg-teal-500/20 dark:text-teal-300">
                    Cấp {currentLevel}: {autoGoalValue} từ/ngày
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cấp 0: 10 · Cấp 1: 15 · Cấp 2: 20 · Cấp 3: 25 · Cấp 4: 30 · Cấp 5: 35 · Cấp 6: 40 từ/ngày
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoDailyGoal}
              aria-label="Tự động theo cấp độ hiện tại"
              onClick={() =>
                void updateSettings({ autoDailyGoal: !autoDailyGoal })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                autoDailyGoal
                  ? 'bg-indigo-600 dark:bg-indigo-500'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                  autoDailyGoal ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Theme */}
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Chế độ giao diện
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chọn giao diện sáng hoặc tối cho dễ nhìn.
            </p>
          </div>
          <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => void updateSettings({ theme: 'light' })}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold transition ${
                settings.theme === 'light'
                  ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              ☀️ Sáng
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ theme: 'dark' })}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold transition ${
                settings.theme === 'dark'
                  ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              🌙 Tối
            </button>
          </div>
        </div>

        {/* Font scale */}
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Cỡ chữ ({Math.round(settings.fontScale * 100)}%)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Điều chỉnh kích thước chữ từ 90% đến 130%.
            </p>
          </div>
          <div className="flex items-center gap-3 sm:w-64">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              90%
            </span>
            <input
              type="range"
              min={0.9}
              max={1.3}
              step={0.05}
              value={settings.fontScale}
              onChange={(e) =>
                void updateSettings({
                  fontScale: Number.parseFloat(e.target.value),
                })
              }
              aria-label="Cỡ chữ"
              className="h-2 flex-1 cursor-pointer accent-indigo-600"
            />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              130%
            </span>
          </div>
        </div>

        {/* Show romanization */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-5 dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Hiển thị phiên âm Latinh
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tắt đi khi bạn đã quen đọc chữ Hangul để luyện phản xạ tự nhiên hơn.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showRomanization}
            aria-label="Hiển thị phiên âm Latinh"
            onClick={() =>
              void updateSettings({
                showRomanization: !settings.showRomanization,
              })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              settings.showRomanization
                ? 'bg-indigo-600 dark:bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                settings.showRomanization ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Unlock all units */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Mở khoá tất cả bài học
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dành cho người đã biết tiếng Hàn cơ bản, muốn nhảy thẳng tới bất kỳ
              bài nào trên lộ trình.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.unlockAll}
            aria-label="Mở khoá tất cả bài học"
            onClick={() =>
              void updateSettings({ unlockAll: !settings.unlockAll })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              settings.unlockAll
                ? 'bg-indigo-600 dark:bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                settings.unlockAll ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* 3. Mật khẩu dùng chung */}
      <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Mật khẩu dùng chung
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Dùng cho các tính năng tạo ví dụ, tạo tranh minh hoạ và bài đọc hiểu
            tự động. Mật khẩu chỉ lưu cục bộ trên máy này và không bao giờ nằm trong
            file sao lưu.
          </p>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                hasPassword ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {hasPassword
                ? 'Đã lưu mật khẩu dùng chung trên máy này'
                : 'Chưa nhập mật khẩu'}
            </span>
          </div>

          <button
            type="button"
            disabled={!hasPassword}
            onClick={() => void handleForgetPassword()}
            className="rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-500/10"
          >
            Quên mật khẩu đã lưu
          </button>
        </div>

        {passwordNotice && (
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {passwordNotice}
          </p>
        )}
      </section>

      {/* 4. Sao lưu & Khôi phục */}
      <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Sao lưu & Khôi phục
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ứng dụng không yêu cầu tài khoản. Xuất file JSON để chuyển tiến độ
            học, bộ từ tự tải lên và cài đặt sang máy khác.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {exporting ? 'Đang tạo file...' : 'Tải file sao lưu (.json)'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Khôi phục từ file
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handlePickRestoreFile}
            className="hidden"
          />
        </div>

        {backupNotice && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
              backupNotice.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
            }`}
          >
            {backupNotice.text}
          </div>
        )}
      </section>

      {/* Restore confirmation dialog */}
      {pendingRestoreFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="restore-dialog-title"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              Xác nhận khôi phục dữ liệu?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Bạn chuẩn bị khôi phục từ file{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {pendingRestoreFile.name}
              </span>
              . Toàn bộ bộ từ tải lên, tiến độ học và cài đặt hiện tại trên máy
              này sẽ bị ghi đè. (Mật khẩu dùng chung đã lưu sẽ được giữ nguyên.)
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestoreFile(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                {restoring ? 'Đang khôi phục...' : 'Xác nhận khôi phục'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
