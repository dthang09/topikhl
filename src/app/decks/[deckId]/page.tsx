'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { VoiceGuideBanner } from '@/components/Flashcard';
import { useSettings } from '@/components/SettingsProvider';
import { WordImage } from '@/components/WordImage';
import { getDeckAsync, getUnit, UNITS } from '@/data/roadmap';
import {
  AiClientError,
  aiEnrich,
  generateDeckImages,
  type EnrichedWord,
} from '@/lib/aiClient';
import { normalizeKo } from '@/lib/answer';
import { db } from '@/lib/db';
import { isDeckUnlocked, isUnlocked } from '@/lib/progress';
import { hasKoreanVoice, speak } from '@/lib/tts';
import type { Deck, UnitProgress, Word } from '@/lib/types';
import { hydrateWords } from '@/lib/wordMedia';

type ToastState = {
  kind: 'success' | 'error' | 'info';
  text: string;
};

function needsEnrich(w: Word): boolean {
  return (
    !w.romanization?.trim() ||
    !w.english?.trim() ||
    !w.example?.trim() ||
    !w.exampleVi?.trim() ||
    !w.cloze?.trim()
  );
}

function mergeEnriched(word: Word, enriched: EnrichedWord): Word {
  return {
    ...word,
    romanization: word.romanization?.trim()
      ? word.romanization
      : enriched.romanization?.trim() || word.romanization,
    english: word.english?.trim()
      ? word.english
      : enriched.english?.trim() || word.english,
    example: word.example?.trim()
      ? word.example
      : enriched.example?.trim() || word.example,
    exampleVi: word.exampleVi?.trim()
      ? word.exampleVi
      : enriched.exampleVi?.trim() || word.exampleVi,
    cloze: word.cloze?.trim()
      ? word.cloze
      : enriched.cloze?.trim() || word.cloze,
  };
}

export default function DeckDetailPage() {
  const params = useParams<{ deckId: string }>();
  const router = useRouter();
  const { settings } = useSettings();
  const deckId = decodeURIComponent(params?.deckId ?? '');

  const [deck, setDeck] = useState<Deck | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, UnitProgress>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [hasVoice, setHasVoice] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const [generatingImages, setGeneratingImages] = useState(false);
  const [imageProgress, setImageProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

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
      try {
        const [found, progressRows] = await Promise.all([
          deckId ? getDeckAsync(deckId) : Promise.resolve(undefined),
          db.progress.toArray(),
        ]);
        if (!active) return;

        const nextProgress: Record<string, UnitProgress> = {};
        for (const row of progressRows) {
          nextProgress[row.unitId] = row;
        }
        setProgressMap(nextProgress);

        if (found) {
          const hydratedWords = await hydrateWords(found.words);
          if (!active) return;
          setDeck({ ...found, words: hydratedWords });
        } else {
          setDeck(null);
        }
      } catch {
        if (active) setDeck(null);
      } finally {
        if (active) setLoading(false);
      }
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

  const handleAiEnrich = async () => {
    if (!deck || deck.source !== 'upload' || enriching || generatingImages) return;

    const targets = deck.words.filter(needsEnrich);
    if (targets.length === 0) {
      setToast({
        kind: 'info',
        text: 'Tất cả từ trong bộ đã có đầy đủ phiên âm, tiếng Anh và ví dụ.',
      });
      return;
    }

    setEnriching(true);
    setToast(null);
    setEnrichProgress({ done: 0, total: targets.length });

    let currentDeck = deck;
    let processed = 0;

    try {
      const CHUNK_SIZE = 30;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const chunk = targets.slice(i, i + CHUNK_SIZE);
        const enrichedList = await aiEnrich(
          chunk.map((w) => ({ korean: w.korean, meaning: w.meaning })),
        );

        const byKorean = new Map<string, EnrichedWord>();
        for (const item of enrichedList) {
          const key = normalizeKo(item.korean ?? '');
          if (key) {
            byKorean.set(key, item);
          }
        }

        const chunkIds = new Set(chunk.map((w) => w.id));
        const nextWords = currentDeck.words.map((w) => {
          if (!chunkIds.has(w.id)) return w;
          const match = byKorean.get(normalizeKo(w.korean));
          return match ? mergeEnriched(w, match) : w;
        });

        currentDeck = { ...currentDeck, words: nextWords };
        await db.decks.put(currentDeck);
        setDeck(currentDeck);

        processed += chunk.length;
        setEnrichProgress({ done: processed, total: targets.length });
      }

      setToast({
        kind: 'success',
        text: `Đã bổ sung thông tin tự động cho ${processed} từ vựng!`,
      });
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code === 'cancelled') {
          if (processed > 0) {
            setToast({
              kind: 'info',
              text: `Đã dừng. Đã lưu thông tin bổ sung cho ${processed} từ.`,
            });
          }
        } else {
          setToast({ kind: 'error', text: err.message });
        }
      } else {
        setToast({ kind: 'error', text: 'Hệ thống đang bận, thử lại sau' });
      }
    } finally {
      setEnriching(false);
      setEnrichProgress(null);
    }
  };

  const handleGenerateAllImages = async () => {
    if (!deck || deck.source !== 'upload' || generatingImages || enriching) return;

    const missingImages = deck.words.filter(
      (w) => Boolean(w.english?.trim()) && !w.image,
    );
    if (missingImages.length === 0) {
      const missingEnglish = deck.words.some((w) => !w.english?.trim() && !w.image);
      setToast({
        kind: 'info',
        text: missingEnglish
          ? 'Chưa có từ tiếng Anh để tạo tranh. Hãy bấm "✨ Tự động bổ sung thông tin" trước.'
          : 'Tất cả từ trong bộ đã có tranh minh hoạ.',
      });
      return;
    }

    setGeneratingImages(true);
    setToast(null);
    setImageProgress({ done: 0, total: missingImages.length });

    try {
      const { generated, stoppedByQuota } = await generateDeckImages(
        deck.id,
        (done, total) => {
          setImageProgress({ done, total });
          if (done > 0) {
            void db.decks.get(deck.id).then((latest) => {
              if (latest) setDeck(latest);
            });
          }
        },
      );

      const latest = await db.decks.get(deck.id);
      if (latest) setDeck(latest);

      if (stoppedByQuota) {
        setToast({
          kind: 'error',
          text:
            generated > 0
              ? `Hết lượt tạo tự động hôm nay, mai thử lại (đã lưu ${generated} tranh).`
              : 'Hết lượt tạo tự động hôm nay, mai thử lại',
        });
      } else if (generated > 0) {
        setToast({
          kind: 'success',
          text: `Đã tạo thành công ${generated} tranh minh hoạ!`,
        });
      }
    } catch (err) {
      const latest = await db.decks.get(deck.id);
      if (latest) setDeck(latest);

      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setToast({ kind: 'error', text: err.message });
        }
      } else {
        setToast({ kind: 'error', text: 'Hệ thống đang bận, thử lại sau' });
      }
    } finally {
      setGeneratingImages(false);
      setImageProgress(null);
    }
  };

  const handleWordImageGenerated = (wordId: string, url: string) => {
    setDeck((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        words: prev.words.map((w) =>
          w.id === wordId ? { ...w, image: url } : w,
        ),
      };
    });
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

  if (
    deck.source === 'builtin' &&
    !isDeckUnlocked(
      deck,
      progressMap,
      settings.unlockAll,
      settings.unlockedLevels ?? [],
    )
  ) {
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

    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-amber-200/80 bg-white p-8 text-center shadow-sm dark:border-amber-500/30 dark:bg-slate-900">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-2xl dark:bg-amber-500/15">
          🔒
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Bộ từ &ldquo;{deck.name}&rdquo; chưa mở khoá
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Hãy vượt qua bài kiểm tra đạt từ 80% trở lên trên lộ trình học để mở
          khoá bộ từ này.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={roadmapUnlocked ? `/learn/${encodeURIComponent(deck.id)}` : '/'}
            className="inline-flex items-center justify-center rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {roadmapUnlocked ? 'Học bài này để mở khoá →' : 'Về lộ trình học →'}
          </Link>
          <Link
            href="/decks"
            className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            ← Danh sách bộ từ
          </Link>
        </div>
      </div>
    );
  }

  const flashcardHref =
    deck.source === 'builtin'
      ? `/learn/${encodeURIComponent(deck.id)}`
      : `/learn/deck?deckId=${encodeURIComponent(deck.id)}`;

  const aiBusy = enriching || generatingImages;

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
            <h1 className="break-words text-2xl font-bold text-slate-900 dark:text-white">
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

        {/* Action bar */}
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
            <>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => {
                  void handleAiEnrich();
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-bold text-violet-700 transition hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
              >
                {enriching ? 'Đang bổ sung...' : '✨ Tự động bổ sung thông tin'}
              </button>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => {
                  void handleGenerateAllImages();
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
              >
                {generatingImages ? 'Đang tạo tranh...' : '🎨 Tạo tranh cho cả bộ'}
              </button>
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20 sm:ml-auto"
              >
                Xoá bộ từ
              </button>
            </>
          )}
        </div>

        {/* AI progress bars */}
        {enrichProgress && (
          <div className="space-y-1.5 rounded-2xl border border-violet-200/80 bg-violet-50/70 p-4 dark:border-violet-500/30 dark:bg-violet-500/10">
            <div className="flex items-center justify-between text-xs font-bold text-violet-800 dark:text-violet-200">
              <span>
                Đang bổ sung thông tin tự động: {enrichProgress.done} /{' '}
                {enrichProgress.total} từ...
              </span>
              <span>
                {enrichProgress.total > 0
                  ? Math.round((enrichProgress.done / enrichProgress.total) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-violet-200/80 dark:bg-violet-950">
              <div
                className="h-full rounded-full bg-violet-600 transition-all duration-300 dark:bg-violet-400"
                style={{
                  width: `${
                    enrichProgress.total > 0
                      ? Math.round((enrichProgress.done / enrichProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {imageProgress && (
          <div className="space-y-1.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
              <span>
                Đang tạo {imageProgress.done} / {imageProgress.total} tranh...
              </span>
              <span>
                {imageProgress.total > 0
                  ? Math.round((imageProgress.done / imageProgress.total) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200/80 dark:bg-amber-950">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-300 dark:bg-amber-400"
                style={{
                  width: `${
                    imageProgress.total > 0
                      ? Math.round((imageProgress.done / imageProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Toast banner */}
        {toast && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold ${
              toast.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                : toast.kind === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Đóng thông báo"
              className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold opacity-75 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}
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
                    <WordImage
                      word={word}
                      size={52}
                      deckId={deck.source === 'upload' ? deck.id : undefined}
                      allowGenerate={deck.source === 'upload'}
                      onImageGenerated={
                        deck.source === 'upload'
                          ? (url) => handleWordImageGenerated(word.id, url)
                          : undefined
                      }
                    />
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
