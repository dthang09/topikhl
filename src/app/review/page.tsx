'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Flashcard, VoiceGuideBanner } from '@/components/Flashcard';
import { useSettings } from '@/components/SettingsProvider';
import { BUILTIN_DECKS } from '@/data/roadmap';
import { db } from '@/lib/db';
import { localDate, review, type Grade } from '@/lib/srs';
import { logActivity } from '@/lib/streak';
import { hasKoreanVoice } from '@/lib/tts';
import type { CardState, Word } from '@/lib/types';

type ReviewItem = {
  word: Word;
  card: CardState;
};

type FilterMode = 'all' | 'starred';

export default function ReviewPage() {
  const { settings } = useSettings();

  const [loading, setLoading] = useState(true);
  const [dueItems, setDueItems] = useState<ReviewItem[]>([]);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [queue, setQueue] = useState<ReviewItem[]>([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [againCount, setAgainCount] = useState(0);
  const [hasVoice, setHasVoice] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const gradingRef = useRef(false);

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

    async function loadDueCards() {
      setLoading(true);
      try {
        const today = localDate();
        const [dueCards, customDecks] = await Promise.all([
          db.cards.where('due').belowOrEqual(today).toArray(),
          db.decks.toArray(),
        ]);

        const wordMap = new Map<string, Word>();
        for (const deck of [...BUILTIN_DECKS, ...customDecks]) {
          for (const word of deck.words) {
            if (!wordMap.has(word.id)) {
              wordMap.set(word.id, word);
            }
          }
        }

        const resolved: ReviewItem[] = [];
        for (const card of dueCards) {
          const word = wordMap.get(card.wordId);
          if (word) {
            resolved.push({ word, card });
          }
        }

        if (!active) return;
        setDueItems(resolved);
        setQueue(resolved);
      } catch {
        // IndexedDB unavailable
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDueCards();
    return () => {
      active = false;
    };
  }, []);

  const handleFilterChange = (nextFilter: FilterMode) => {
    setFilter(nextFilter);
    setQueue(
      nextFilter === 'starred'
        ? dueItems.filter((item) => Boolean(item.card.starred))
        : [...dueItems],
    );
  };

  const currentItem = queue[0];
  const starredDueCount = dueItems.filter((item) =>
    Boolean(item.card.starred),
  ).length;

  const handleGrade = useCallback(
    async (grade: Grade) => {
      if (!currentItem || gradingRef.current) return;
      gradingRef.current = true;

      try {
        const today = localDate();
        const existing = await db.cards.get(currentItem.word.id);
        const updated = review(existing ?? currentItem.card, grade, today);

        await db.cards.put(updated);
        await logActivity('review', today);

        const remaining = queue.slice(1);

        if (grade === 'again') {
          const updatedItem: ReviewItem = {
            word: currentItem.word,
            card: updated,
          };
          setAgainCount((prev) => prev + 1);
          setDueItems((prev) =>
            prev.map((item) =>
              item.word.id === updated.wordId ? updatedItem : item,
            ),
          );
          setQueue([...remaining, updatedItem]);
          return;
        }

        setReviewedCount((prev) => prev + 1);
        setDueItems((prev) =>
          prev.filter((item) => item.word.id !== currentItem.word.id),
        );
        setQueue(remaining);
      } finally {
        gradingRef.current = false;
      }
    },
    [currentItem, queue],
  );

  const handleToggleStar = useCallback(async () => {
    if (!currentItem) return;

    const existing = await db.cards.get(currentItem.word.id);
    const base = existing ?? currentItem.card;
    const updated: CardState = { ...base, starred: !base.starred };

    await db.cards.put(updated);

    const updatedItem: ReviewItem = { word: currentItem.word, card: updated };
    setDueItems((prev) =>
      prev.map((item) =>
        item.word.id === updated.wordId ? updatedItem : item,
      ),
    );
    setQueue((prev) =>
      prev.map((item) =>
        item.word.id === updated.wordId ? updatedItem : item,
      ),
    );
  }, [currentItem]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="h-24 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="h-80 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Ôn tập hôm nay
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Ôn lại các từ đến hạn theo lịch nhắc nhớ thông minh SM-2.
          </p>
        </div>

        <span className="rounded-2xl bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30">
          Còn {queue.length} thẻ · Đã ôn {reviewedCount}
        </span>
      </div>

      {/* Filter toggle */}
      <div
        role="tablist"
        aria-label="Lọc thẻ ôn tập"
        className="flex w-full rounded-2xl border border-slate-200/90 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:inline-flex sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          onClick={() => handleFilterChange('all')}
          className={`flex-1 rounded-xl px-2.5 py-2 text-xs font-bold transition sm:flex-initial sm:px-4 sm:text-sm ${
            filter === 'all'
              ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Tất cả đến hạn ({dueItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'starred'}
          onClick={() => handleFilterChange('starred')}
          className={`flex-1 rounded-xl px-2.5 py-2 text-xs font-bold transition sm:flex-initial sm:px-4 sm:text-sm ${
            filter === 'starred'
              ? 'bg-amber-500 text-white shadow-sm dark:bg-amber-500'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Chỉ từ đánh dấu ⭐ ({starredDueCount})
        </button>
      </div>

      {/* Voice guide banner when ko-KR voice is unavailable */}
      {voiceChecked && !hasVoice && <VoiceGuideBanner />}

      {/* Main review body */}
      {currentItem ? (
        <Flashcard
          key={`${currentItem.word.id}-${reviewedCount + againCount}`}
          word={currentItem.word}
          card={currentItem.card}
          onGrade={(grade) => {
            void handleGrade(grade);
          }}
          onToggleStar={() => {
            void handleToggleStar();
          }}
          showRomanization={settings.showRomanization}
          hasVoice={hasVoice}
        />
      ) : filter === 'starred' && dueItems.length > 0 ? (
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-5 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-3xl dark:bg-amber-500/15">
            ⭐
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Không có từ đánh dấu sao nào đến hạn
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Bạn vẫn còn <strong>{dueItems.length}</strong> thẻ khác cần ôn hôm
            nay.
          </p>
          <button
            type="button"
            onClick={() => handleFilterChange('all')}
            className="mt-6 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Xem tất cả thẻ đến hạn
          </button>
        </div>
      ) : (
        <div className="mx-auto max-w-xl rounded-3xl border border-emerald-200/90 bg-white p-5 text-center shadow-md dark:border-emerald-500/30 dark:bg-slate-900 sm:p-8">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-3xl dark:bg-emerald-500/15">
            🎉
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Xong rồi! 🎉
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {reviewedCount > 0
              ? 'Bạn đã hoàn thành toàn bộ thẻ đến hạn hôm nay. Giữ vững phong độ nhé!'
              : 'Hiện chưa có thẻ nào đến hạn ôn tập. Hãy học thêm bài mới trên lộ trình!'}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/80">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Đã ôn trong phiên
              </p>
              <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                {reviewedCount}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/80">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Lượt cần nhớ lại
              </p>
              <p className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400">
                {againCount}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              Về lộ trình học
            </Link>
            <Link
              href="/practice"
              className="rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Luyện tập thêm
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
