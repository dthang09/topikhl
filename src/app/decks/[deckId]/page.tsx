'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { VoiceGuideBanner } from '@/components/Flashcard';
import { WordImage } from '@/components/WordImage';
import { getDeckAsync } from '@/data/roadmap';
import { db } from '@/lib/db';
import { hasKoreanVoice, speak } from '@/lib/tts';
import type { Deck } from '@/lib/types';

export default function DeckDetailPage() {
  const params = useParams<{ deckId: string }>();
  const router = useRouter();
  const deckId = decodeURIComponent(params?.deckId ?? '');

  const [deck, setDeck] = useState<Deck | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasVoice, setHasVoice] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void hasKoreanVoice().then((available) => {
      if (active) {
        setHasVoice(available);
        setVoiceChecked(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const found = deckId ? await getDeckAsync(deckId) : undefined;
      if (!active) return;
      setDeck(found ?? null);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [deckId]);

  const handleDelete = async () => {
    if (!deck || deck.source !== 'upload' || deleting) return;
    setDeleting(true);
    try {
      await db.decks.delete(deck.id);
      router.push('/decks');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="h-24 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="h-96 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
      </div>
    );
  }

  if (!deck) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Không tìm thấy bộ từ
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Bộ từ này không tồn tại hoặc đã bị xoá.
        </p>
        <Link
          href="/decks"
          className="mt-6 inline-flex items-center justify-center rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          ← Quay về danh sách bộ từ
        </Link>
      </div>
    );
  }

  const flashcardHref =
    deck.source === 'builtin'
      ? `/learn/${encodeURIComponent(deck.id)}`
      : `/learn/deck?deckId=${encodeURIComponent(deck.id)}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <div>
          <Link
            href="/decks"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            ← Tất cả bộ từ
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {deck.name}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                deck.source === 'upload'
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {deck.source === 'upload' ? 'Bộ từ của bạn' : 'Bộ từ có sẵn'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {deck.words.length} từ vựng
          </p>
        </div>

        {/* Action bar (extensible for AI enrich & batch image buttons in Task 9) */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <Link
            href={flashcardHref}
            className="inline-flex items-center justify-center rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Học Flashcard
          </Link>
          <Link
            href={`/practice?deckId=${encodeURIComponent(deck.id)}`}
            className="inline-flex items-center justify-center rounded-2xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400"
          >
            Luyện tập
          </Link>
          <Link
            href={`/worksheet?deckId=${encodeURIComponent(deck.id)}`}
            className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Tạo phiếu PDF
          </Link>

          {deck.source === 'upload' && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="ml-auto inline-flex items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
            >
              Xoá bộ từ
            </button>
          )}
        </div>
      </div>

      {voiceChecked && !hasVoice && <VoiceGuideBanner />}

      {/* Word table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-4 py-3.5">Ảnh</th>
                <th className="px-4 py-3.5">Tiếng Hàn</th>
                <th className="px-4 py-3.5">Nghĩa</th>
                <th className="px-4 py-3.5">Phiên âm</th>
                <th className="px-4 py-3.5">Ví dụ</th>
                <th className="px-4 py-3.5 text-right">Nghe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {deck.words.map((word) => (
                <tr
                  key={word.id}
                  className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3">
                    <WordImage word={word} size={52} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-kr text-lg font-bold text-slate-900 dark:text-white">
                      {word.korean}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                    {word.meaning}
                    {word.english && (
                      <span className="mt-0.5 block text-xs text-slate-400 dark:text-slate-500">
                        {word.english}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {word.romanization || '—'}
                  </td>
                  <td className="max-w-xs px-4 py-3">
                    {word.example ? (
                      <div className="space-y-0.5">
                        <p className="font-kr text-slate-800 dark:text-slate-200">
                          {word.example}
                        </p>
                        {word.exampleVi && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {word.exampleVi}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">
                        —
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => speak(word.korean)}
                      aria-label={`Nghe phát âm ${word.korean}`}
                      title="Nghe phát âm"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-base transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/15"
                    >
                      🔊
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete confirmation modal */}
      {confirmDelete && deck.source === 'upload' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-deck"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="confirm-delete-deck"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              Xoá bộ từ &ldquo;{deck.name}&rdquo;?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Bộ từ gồm {deck.words.length} từ sẽ bị xoá vĩnh viễn khỏi trình
              duyệt này và không thể hoàn tác.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  void handleDelete();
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
