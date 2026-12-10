'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BUILTIN_DECKS, getUnit } from '@/data/roadmap';
import { db } from '@/lib/db';
import type { Deck } from '@/lib/types';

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
  const [uploadedDecks, setUploadedDecks] = useState<Deck[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Deck | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadDecks() {
      setLoading(true);
      try {
        const all = await db.decks.toArray();
        if (!active) return;
        const custom = all
          .filter((d) => d.source === 'upload')
          .sort((a, b) => b.createdAt - a.createdAt);
        setUploadedDecks(custom);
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
          className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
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
                className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/decks/${encodeURIComponent(deck.id)}`}
                      className="block truncate text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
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
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bộ từ có sẵn
          </h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {BUILTIN_DECKS.length} bộ từ
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {BUILTIN_DECKS.map((deck) => (
            <div
              key={deck.id}
              className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/decks/${encodeURIComponent(deck.id)}`}
                    className="block truncate text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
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
          ))}
        </div>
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
