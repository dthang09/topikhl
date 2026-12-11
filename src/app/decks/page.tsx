'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '@/components/SettingsProvider';
import { BUILTIN_DECKS, getUnit, UNITS } from '@/data/roadmap';
import { db } from '@/lib/db';
import { isDeckUnlocked, isUnlocked } from '@/lib/progress';
import type { Deck, UnitProgress } from '@/lib/types';

type BuiltinFilter =
  | 'all'
  | 'unlocked'
  | 'hangul'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6';

const BUILTIN_FILTERS: { key: BuiltinFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unlocked', label: 'Đã mở khoá' },
  { key: 'hangul', label: 'Hangul' },
  { key: '1', label: 'Cấp 1' },
  { key: '2', label: 'Cấp 2' },
  { key: '3', label: 'Cấp 3' },
  { key: '4', label: 'Cấp 4' },
  { key: '5', label: 'Cấp 5' },
  { key: '6', label: 'Cấp 6' },
];

function formatDate(timestamp: number): string {
  if (!timestamp) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

function getLevelLabel(deckId: string): string {
  const unit = getUnit(deckId);
  if (!unit) return 'Có sẵn';
  if (unit.kind === 'hangul') return 'Hangul';
  return `Cấp ${unit.level}`;
}

export default function DecksPage() {
  const { settings } = useSettings();
  const [uploadedDecks, setUploadedDecks] = useState<Deck[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, UnitProgress>>(
    {},
  );
  const [builtinFilter, setBuiltinFilter] = useState<BuiltinFilter>('all');
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Deck | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadDecks() {
      setLoading(true);
      try {
        const [all, progressRows] = await Promise.all([
          db.decks.toArray(),
          db.progress.toArray(),
        ]);
        if (!active) return;
        const custom = all
          .filter((d) => d.source === 'upload')
          .sort((a, b) => b.createdAt - a.createdAt);
        setUploadedDecks(custom);
        const nextProgress: Record<string, UnitProgress> = {};
        for (const row of progressRows) {
          nextProgress[row.unitId] = row;
        }
        setProgressMap(nextProgress);
      } catch {
        // IndexedDB unavailable
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDecks();
    return () => {
      active = false;
    };
  }, []);

  const unlockedBuiltinCount = useMemo(
    () =>
      BUILTIN_DECKS.filter((deck) =>
        isDeckUnlocked(
          deck,
          progressMap,
          settings.unlockAll,
          settings.unlockedLevels ?? [],
        ),
      ).length,
    [progressMap, settings.unlockAll, settings.unlockedLevels],
  );

  const filteredBuiltinDecks = useMemo(() => {
    return BUILTIN_DECKS.filter((deck) => {
      if (builtinFilter === 'all') return true;
      if (builtinFilter === 'unlocked') {
        return isDeckUnlocked(
          deck,
          progressMap,
          settings.unlockAll,
          settings.unlockedLevels ?? [],
        );
      }
      const unit = getUnit(deck.id);
      if (builtinFilter === 'hangul') {
        return unit?.kind === 'hangul';
      }
      return unit?.kind === 'vocab' && String(unit.level) === builtinFilter;
    });
  }, [builtinFilter, progressMap, settings.unlockAll, settings.unlockedLevels]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await db.decks.delete(deleteTarget.id);
      setUploadedDecks((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Quản lý bộ từ
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Tải lên bộ từ riêng từ CSV/Excel hoặc chọn bộ từ có sẵn để học và
            luyện tập.
          </p>
        </div>

        <Link
          href="/decks/import"
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 sm:w-auto"
        >
          <span>+ Tải lên bộ từ</span>
        </Link>
      </div>

      {/* Uploaded decks */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bộ từ của bạn
          </h2>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            {uploadedDecks.length} bộ từ
          </span>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-36 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-36 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
          </div>
        ) : uploadedDecks.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-700 dark:bg-slate-900/60">
            <p className="text-base font-bold text-slate-800 dark:text-slate-100">
              Bạn chưa có bộ từ riêng nào
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Tải lên file CSV/Excel hoặc dán danh sách từ vựng để học ngay bằng
              Flashcard, luyện tập và tạo phiếu in.
            </p>
            <Link
              href="/decks/import"
              className="mt-4 inline-flex items-center justify-center rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              + Tải lên bộ từ đầu tiên
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {uploadedDecks.map((deck) => (
              <div
                key={deck.id}
                className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/decks/${encodeURIComponent(deck.id)}`}
                      className="block break-words text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                    >
                      {deck.name}
                    </Link>
                    <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {deck.words.length} từ
                      {deck.createdAt ? ` · Tạo ngày ${formatDate(deck.createdAt)}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(deck)}
                    aria-label={`Xoá bộ từ ${deck.name}`}
                    className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  >
                    Xoá
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/decks/${encodeURIComponent(deck.id)}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Xem bộ từ
                  </Link>
                  <Link
                    href={`/learn/deck?deckId=${encodeURIComponent(deck.id)}`}
                    className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                  >
                    Flashcard
                  </Link>
                  <Link
                    href={`/practice?deckId=${encodeURIComponent(deck.id)}`}
                    className="rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-500/25"
                  >
                    Luyện tập
                  </Link>
                  <Link
                    href={`/worksheet?deckId=${encodeURIComponent(deck.id)}`}
                    className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                  >
                    Tạo phiếu
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Built-in decks */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bộ từ có sẵn
          </h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {unlockedBuiltinCount}/{BUILTIN_DECKS.length} đã mở khoá
          </span>
        </div>

        {/* Filter bar */}
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {BUILTIN_FILTERS.map((f) => {
            const active = builtinFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setBuiltinFilter(f.key)}
                className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {filteredBuiltinDecks.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-700 dark:bg-slate-900/60">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              {builtinFilter === 'unlocked'
                ? 'Bạn chưa mở khoá bộ từ có sẵn nào'
                : 'Không có bộ từ nào trong mục này'}
            </p>
            {builtinFilter === 'unlocked' && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Vượt qua bài kiểm tra ≥ 80% trên lộ trình học để mở khoá bộ từ tương ứng.
              </p>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filteredBuiltinDecks.map((deck) => {
              const unlocked = isDeckUnlocked(
                deck,
                progressMap,
                settings.unlockAll,
                settings.unlockedLevels ?? [],
              );
              const unit = getUnit(deck.id);
              const roadmapUnlocked = unit
                ? isUnlocked(
                    unit,
                    progressMap,
                    settings.unlockAll,
                    UNITS,
                    settings.unlockedLevels,
                  )
                : false;

              if (!unlocked) {
                return (
                  <div
                    key={deck.id}
                    className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-200/70 bg-slate-50/80 p-5 opacity-75 dark:border-slate-800/80 dark:bg-slate-900/50"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          🔒 Chưa vượt qua
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          {getLevelLabel(deck.id)}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <p className="break-words text-base font-bold text-slate-600 dark:text-slate-300">
                          {deck.name}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-400 dark:text-slate-500">
                          {deck.words.length} từ
                        </p>
                      </div>
                    </div>

                    <div>
                      {roadmapUnlocked ? (
                        <Link
                          href={`/learn/${encodeURIComponent(deck.id)}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                        >
                          Học bài này để mở khoá →
                        </Link>
                      ) : (
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Vượt qua bài kiểm tra ≥ 80% trên lộ trình để mở khoá
                        </p>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={deck.id}
                  className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/decks/${encodeURIComponent(deck.id)}`}
                        className="block break-words text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                      >
                        {deck.name}
                      </Link>
                      <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {deck.words.length} từ
                      </p>
                    </div>

                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {getLevelLabel(deck.id)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/decks/${encodeURIComponent(deck.id)}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Xem bộ từ
                    </Link>
                    <Link
                      href={`/learn/${encodeURIComponent(deck.id)}`}
                      className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                    >
                      Flashcard
                    </Link>
                    <Link
                      href={`/practice?deckId=${encodeURIComponent(deck.id)}`}
                      className="rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-500/25"
                    >
                      Luyện tập
                    </Link>
                    <Link
                      href={`/worksheet?deckId=${encodeURIComponent(deck.id)}`}
                      className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                    >
                      Tạo phiếu
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-deck-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="delete-deck-title"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              Xoá bộ từ &ldquo;{deleteTarget.name}&rdquo;?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Bộ từ gồm {deleteTarget.words.length} từ sẽ bị xoá vĩnh viễn khỏi
              trình duyệt này và không thể hoàn tác.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  void handleConfirmDelete();
                }}
                className="rounded-2xl bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Đang xoá...' : 'Xoá bộ từ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
