'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flashcard, VoiceGuideBanner } from '@/components/Flashcard';
import { useSettings } from '@/components/SettingsProvider';
import { getDeck, getDeckAsync, getUnit } from '@/data/roadmap';
import { db } from '@/lib/db';
import { markUnitLearned } from '@/lib/progress';
import { localDate, newCard, review, type Grade } from '@/lib/srs';
import { logActivity } from '@/lib/streak';
import { hasKoreanVoice } from '@/lib/tts';
import type { CardState, Deck, Unit, Word } from '@/lib/types';

type Stage = 'flashcard' | 'practice' | 'quiz';

const STAGES: { id: Stage; step: string; label: string }[] = [
  { id: 'flashcard', step: '1', label: 'Học Flashcard' },
  { id: 'practice', step: '2', label: 'Luyện tập' },
  { id: 'quiz', step: '3', label: 'Kiểm tra' },
];

type SessionStats = {
  graded: number;
  againCount: number;
};

function LearnContent() {
  const params = useParams<{ unitId: string }>();
  const searchParams = useSearchParams();
  const { settings } = useSettings();

  const unitId = params?.unitId ?? '';
  const deckIdParam = searchParams.get('deckId');

  const unit: Unit | undefined = useMemo(() => getUnit(unitId), [unitId]);

  const [deck, setDeck] = useState<Deck | null>(null);
  const [loading, setLoading] = useState(true);
  const [stage, setStage] = useState<Stage>('flashcard');
  const [hasVoice, setHasVoice] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const gradingRef = useRef(false);

  const [queue, setQueue] = useState<Word[]>([]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [cardsMap, setCardsMap] = useState<Record<string, CardState>>({});
  const [stats, setStats] = useState<SessionStats>({ graded: 0, againCount: 0 });
  const [finished, setFinished] = useState(false);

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

    async function loadData() {
      setLoading(true);
      setFinished(false);
      setStage('flashcard');
      setCompletedIds([]);
      setStats({ graded: 0, againCount: 0 });

      const targetDeckId = deckIdParam ?? unit?.deckId ?? unitId;
      const resolvedDeck =
        (targetDeckId ? getDeck(targetDeckId) : undefined) ??
        (targetDeckId ? await getDeckAsync(targetDeckId) : undefined);

      if (!active) return;

      if (!resolvedDeck) {
        setDeck(null);
        setQueue([]);
        setLoading(false);
        return;
      }

      const existingCards = await db.cards.bulkGet(
        resolvedDeck.words.map((w) => w.id),
      );
      if (!active) return;

      const nextMap: Record<string, CardState> = {};
      for (const card of existingCards) {
        if (card) {
          nextMap[card.wordId] = card;
        }
      }

      setDeck(resolvedDeck);
      setCardsMap(nextMap);
      setQueue([...resolvedDeck.words]);
      setLoading(false);
    }

    void loadData();
    return () => {
      active = false;
    };
  }, [unit, unitId, deckIdParam]);

  const currentWord = queue[0];

  const handleGrade = useCallback(
    async (grade: Grade) => {
      if (!currentWord || gradingRef.current) return;
      gradingRef.current = true;

      try {
        const today = localDate();
        const existing = await db.cards.get(currentWord.id);
        const updated = review(
          existing ?? newCard(currentWord.id, today),
          grade,
          today,
        );

        await db.cards.put(updated);
        await logActivity(existing && existing.reps > 0 ? 'review' : 'new', today);

        setCardsMap((prev) => ({ ...prev, [updated.wordId]: updated }));
        setStats((prev) => ({
          graded: prev.graded + 1,
          againCount: prev.againCount + (grade === 'again' ? 1 : 0),
        }));

        const remaining = queue.slice(1);
        if (grade === 'again') {
          setQueue([...remaining, currentWord]);
          return;
        }

        setCompletedIds((prev) =>
          prev.includes(currentWord.id) ? prev : [...prev, currentWord.id],
        );
        setQueue(remaining);

        if (remaining.length === 0) {
          if (unit) {
            await markUnitLearned(unit.id);
          }
          setFinished(true);
        }
      } finally {
        gradingRef.current = false;
      }
    },
    [currentWord, queue, unit],
  );

  const handleToggleStar = useCallback(async () => {
    if (!currentWord) return;

    const today = localDate();
    const existing = await db.cards.get(currentWord.id);
    const base = existing ?? newCard(currentWord.id, today);
    const updated: CardState = { ...base, starred: !base.starred };

    await db.cards.put(updated);
    setCardsMap((prev) => ({ ...prev, [updated.wordId]: updated }));
  }, [currentWord]);

  const handleRestart = () => {
    if (!deck) return;
    setQueue([...deck.words]);
    setCompletedIds([]);
    setStats({ graded: 0, againCount: 0 });
    setFinished(false);
    setStage('flashcard');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="h-24 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="h-80 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
      </div>
    );
  }

  if (!deck) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-2xl dark:bg-rose-500/15">
          🔍
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Không tìm thấy bài học này
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Bài học hoặc bộ từ bạn chọn không tồn tại hoặc đã bị xoá.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          ← Quay về lộ trình
        </Link>
      </div>
    );
  }

  const totalWords = deck.words.length;
  const completedCount = completedIds.length;
  const progressPercent =
    totalWords > 0 ? Math.round((completedCount / totalWords) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            ← Về lộ trình học
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {unit ? unit.title : deck.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {unit
              ? `Cấp ${unit.level} · ${totalWords} thẻ từ vựng`
              : `Bộ từ · ${totalWords} thẻ từ vựng`}
          </p>
        </div>

        <span className="rounded-2xl bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30">
          {completedCount} / {totalWords} từ đã nắm
        </span>
      </div>

      {/* 3-stage stepper */}
      <nav
        aria-label="Các bước học bài"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        {STAGES.map((item) => {
          const active = stage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStage(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-bold transition sm:text-sm ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {item.step}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Voice guide banner when ko-KR voice is unavailable */}
      {voiceChecked && !hasVoice && <VoiceGuideBanner />}

      {/* Stage 1: Flashcard */}
      {stage === 'flashcard' && (
        <div className="space-y-6">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Tiến độ phiên học</span>
              <span>
                {progressPercent}%
                {queue.length > 0 ? ` · còn ${queue.length} lượt` : ''}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-500 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {finished || !currentWord ? (
            <div className="mx-auto max-w-xl rounded-3xl border border-emerald-200/90 bg-white p-8 text-center shadow-md dark:border-emerald-500/30 dark:bg-slate-900">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-3xl dark:bg-emerald-500/15">
                🎉
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Hoàn thành Flashcard!
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Bạn đã hoàn tất toàn bộ <strong>{totalWords}</strong> thẻ trong
                bài <strong>{unit ? unit.title : deck.name}</strong>.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/80">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Tổng lượt đánh giá
                  </p>
                  <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {stats.graded}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/80">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Lượt cần nhớ lại
                  </p>
                  <p className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400">
                    {stats.againCount}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/review"
                  className="rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  Ôn tập hôm nay
                </Link>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Học lại bài này
                </button>
                <Link
                  href="/"
                  className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Về lộ trình
                </Link>
              </div>
            </div>
          ) : (
            <Flashcard
              key={`${currentWord.id}-${stats.graded}`}
              word={currentWord}
              card={cardsMap[currentWord.id]}
              onGrade={(grade) => {
                void handleGrade(grade);
              }}
              onToggleStar={() => {
                void handleToggleStar();
              }}
              showRomanization={settings.showRomanization}
              hasVoice={hasVoice}
            />
          )}
        </div>
      )}

      {/* Stage 2 & 3 placeholders for Task 6 */}
      {stage === 'practice' && (
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl dark:bg-indigo-500/15">
            ⚡
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bước 2: Luyện tập
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Sẽ kích hoạt ở bước luyện tập (trắc nghiệm, gõ từ, nghe chọn và điền
            chỗ trống).
          </p>
          <button
            type="button"
            onClick={() => setStage('flashcard')}
            className="mt-5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Quay lại học Flashcard
          </button>
        </div>
      )}

      {stage === 'quiz' && (
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-2xl dark:bg-teal-500/15">
            🎯
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Bước 3: Kiểm tra mở khoá bài tiếp theo
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Sẽ kích hoạt ở bước luyện tập (đạt tối thiểu 80% để mở khoá bài tiếp
            theo).
          </p>
          <button
            type="button"
            onClick={() => setStage('flashcard')}
            className="mt-5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Quay lại học Flashcard
          </button>
        </div>
      )}
    </div>
  );
}

export default function LearnUnitPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="h-24 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-80 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        </div>
      }
    >
      <LearnContent />
    </Suspense>
  );
}
