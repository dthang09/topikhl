'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExercisePlayer, type ExerciseCompletePayload } from '@/components/ExercisePlayer';
import { Reading } from '@/components/exercises/Reading';
import { Flashcard, VoiceGuideBanner } from '@/components/Flashcard';
import { useSettings } from '@/components/SettingsProvider';
import { getDeck, getDeckAsync, getUnit } from '@/data/roadmap';
import { AiClientError, aiReading } from '@/lib/aiClient';
import { db } from '@/lib/db';
import {
  availableTypes,
  generateExercises,
  type Exercise,
  type ExerciseType,
  type Section,
} from '@/lib/exercises';
import {
  markUnitLearned,
  orderedUnits,
  saveQuizScore,
  UNLOCK_THRESHOLD,
} from '@/lib/progress';
import { localDate, newCard, review, type Grade } from '@/lib/srs';
import { logActivity } from '@/lib/streak';
import { hasKoreanVoice } from '@/lib/tts';
import type { CardState, Deck, ReadingResult, Unit, Word } from '@/lib/types';

function buildMixedSections(
  words: Word[],
  total: number,
  hasVoice: boolean,
): Section[] {
  const excluded = new Set<ExerciseType>(['trace', 'reading']);
  if (!hasVoice) excluded.add('listen-write');

  const pool = availableTypes(words).filter((t) => !excluded.has(t));
  if (pool.length === 0) return [];

  const counts = new Map<ExerciseType, number>();
  let remaining = total;

  if (pool.includes('match') && pool.length > 1) {
    counts.set('match', 1);
    remaining -= 1;
  }

  const others = pool.filter((t) => !counts.has(t));
  if (others.length > 0 && remaining > 0) {
    const base = Math.floor(remaining / others.length);
    let rem = remaining % others.length;
    for (const type of others) {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      const c = base + extra;
      if (c > 0) counts.set(type, c);
    }
  } else if (pool.length === 1) {
    counts.set(pool[0], total);
  }

  return pool
    .map((type) => ({ type, count: counts.get(type) ?? 0 }))
    .filter((s) => s.count > 0);
}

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

  const [practiceExercises, setPracticeExercises] = useState<Exercise[]>([]);
  const [practiceRunId, setPracticeRunId] = useState(0);
  const [practiceTab, setPracticeTab] = useState<'exercises' | 'reading'>('exercises');
  const [readingData, setReadingData] = useState<ReadingResult | null>(null);
  const [readingRunId, setReadingRunId] = useState(0);
  const [readingLoading, setReadingLoading] = useState(false);
  const [readingError, setReadingError] = useState<string | null>(null);
  const [quizExercises, setQuizExercises] = useState<Exercise[]>([]);
  const [quizRunId, setQuizRunId] = useState(0);
  const [quizOutcome, setQuizOutcome] = useState<{
    passed: boolean;
    percent: number;
  } | null>(null);

  const nextUnit = useMemo(() => {
    if (!unit) return undefined;
    const sorted = orderedUnits();
    const idx = sorted.findIndex((u) => u.id === unit.id);
    return idx >= 0 && idx + 1 < sorted.length ? sorted[idx + 1] : undefined;
  }, [unit]);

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
      setPracticeExercises([]);
      setPracticeTab('exercises');
      setReadingData(null);
      setReadingError(null);
      setQuizExercises([]);
      setQuizOutcome(null);

      try {
        const targetDeckId = deckIdParam ?? unit?.deckId ?? unitId;
        const resolvedDeck =
          (targetDeckId ? getDeck(targetDeckId) : undefined) ??
          (targetDeckId ? await getDeckAsync(targetDeckId) : undefined);

        if (!active) return;

        if (!resolvedDeck) {
          setDeck(null);
          setQueue([]);
          return;
        }

        const existingCards = await db.cards.bulkGet(
          resolvedDeck.words.map((w) => w.id),
        );
        const cachedReading = await db.kv.get(`reading:${resolvedDeck.id}`);
        if (!active) return;

        const nextMap: Record<string, CardState> = {};
        for (const card of existingCards) {
          if (card) {
            nextMap[card.wordId] = card;
          }
        }

        const cachedVal = cachedReading?.value as Partial<ReadingResult> | undefined;
        if (
          cachedVal &&
          typeof cachedVal.passage === 'string' &&
          Array.isArray(cachedVal.questions)
        ) {
          setReadingData({
            passage: cachedVal.passage,
            translation: typeof cachedVal.translation === 'string' ? cachedVal.translation : '',
            questions: cachedVal.questions,
          });
        }

        setDeck(resolvedDeck);
        setCardsMap(nextMap);
        setQueue([...resolvedDeck.words]);
      } catch {
        if (active) {
          setDeck(null);
          setQueue([]);
        }
      } finally {
        if (active) setLoading(false);
      }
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
      } catch {
        // IndexedDB unavailable
      } finally {
        gradingRef.current = false;
      }
    },
    [currentWord, queue, unit],
  );

  const handleToggleStar = useCallback(async () => {
    if (!currentWord) return;

    try {
      const today = localDate();
      const existing = await db.cards.get(currentWord.id);
      const base = existing ?? newCard(currentWord.id, today);
      const updated: CardState = { ...base, starred: !base.starred };

      await db.cards.put(updated);
      setCardsMap((prev) => ({ ...prev, [updated.wordId]: updated }));
    } catch {
      // IndexedDB unavailable
    }
  }, [currentWord]);

  const handleRestart = () => {
    if (!deck) return;
    setQueue([...deck.words]);
    setCompletedIds([]);
    setStats({ graded: 0, againCount: 0 });
    setFinished(false);
    setStage('flashcard');
  };

  const startPracticeStage = useCallback(() => {
    if (!deck) return;
    const sections = buildMixedSections(deck.words, 10, hasVoice);
    const seed = Date.now() & 0xffffffff;
    setPracticeExercises(
      generateExercises(deck.words, sections, {
        seed,
        direction: 'mixed',
        order: 'shuffled',
      }),
    );
    setPracticeRunId((prev) => prev + 1);
    setStage('practice');
  }, [deck, hasVoice]);

  const startQuizStage = useCallback(() => {
    if (!deck) return;
    const sections = buildMixedSections(deck.words, 10, hasVoice);
    const seed = (Date.now() ^ 0x5a5a5a5a) & 0xffffffff;
    setQuizExercises(
      generateExercises(deck.words, sections, {
        seed,
        direction: 'mixed',
        order: 'shuffled',
      }),
    );
    setQuizOutcome(null);
    setQuizRunId((prev) => prev + 1);
    setStage('quiz');
  }, [deck, hasVoice]);

  const handleGenerateReading = useCallback(async () => {
    if (!deck || readingLoading) return;
    const wordList = deck.words
      .map((w) => w.korean.trim())
      .filter(Boolean)
      .slice(0, 20);
    if (wordList.length === 0) {
      setReadingError('Bộ từ chưa có từ tiếng Hàn để tạo bài đọc.');
      return;
    }

    const rawLevel = unit?.level ?? 1;
    const level = Math.min(6, Math.max(1, rawLevel)) as 1 | 2 | 3 | 4 | 5 | 6;

    setReadingLoading(true);
    setReadingError(null);
    try {
      const result = await aiReading(wordList, level);
      await db.kv.put({ key: `reading:${deck.id}`, value: result });
      setReadingData(result);
      setReadingRunId((prev) => prev + 1);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setReadingError(err.message);
        }
      } else {
        setReadingError('Hệ thống đang bận, thử lại sau');
      }
    } finally {
      setReadingLoading(false);
    }
  }, [deck, readingLoading, unit]);

  const handleStageSelect = (target: Stage) => {
    if (target === 'practice') {
      if (practiceExercises.length === 0) {
        startPracticeStage();
      } else {
        setStage('practice');
      }
      return;
    }
    if (target === 'quiz') {
      if (quizExercises.length === 0) {
        startQuizStage();
      } else {
        setStage('quiz');
      }
      return;
    }
    setStage('flashcard');
  };

  const handleQuizComplete = useCallback(
    async ({ score, total, wrongWords, isRetry }: ExerciseCompletePayload) => {
      const today = localDate();

      try {
        if (!isRetry) {
          const ratio = total > 0 ? score / total : 0;
          const passed = ratio >= UNLOCK_THRESHOLD;
          setQuizOutcome({
            passed,
            percent: Math.round(ratio * 100),
          });

          if (unit) {
            await saveQuizScore(unit.id, ratio);
          }
        }

        if (wrongWords.length > 0) {
          const updates: Record<string, CardState> = {};
          for (const w of wrongWords) {
            const existing = await db.cards.get(w.id);
            const resetCard = review(
              existing ?? newCard(w.id, today),
              'again',
              today,
            );
            await db.cards.put(resetCard);
            updates[w.id] = resetCard;
          }
          setCardsMap((prev) => ({ ...prev, ...updates }));
        }

        await logActivity('review', today);
      } catch {
        // IndexedDB unavailable
      }
    },
    [unit],
  );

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
          <h1 className="mt-1 break-words text-2xl font-bold text-slate-900 dark:text-white">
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
        className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:gap-2"
      >
        {STAGES.map((item) => {
          const active = stage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleStageSelect(item.id)}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-2.5 text-xs font-bold transition sm:gap-1.5 sm:px-2 sm:text-sm ${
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
            <div className="mx-auto max-w-xl rounded-3xl border border-emerald-200/90 bg-white p-5 text-center shadow-md dark:border-emerald-500/30 dark:bg-slate-900 sm:p-8">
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
                <button
                  type="button"
                  onClick={startPracticeStage}
                  className="rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  Sang bước 2: Luyện tập →
                </button>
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

      {/* Stage 2: Practice */}
      {stage === 'practice' && (
        <div className="space-y-4">
          {/* Sub-tabs: Mixed exercises vs AI Reading */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setPracticeTab('exercises')}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
                practiceTab === 'exercises'
                  ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              ⚡ Bài tập tổng hợp
            </button>
            <button
              type="button"
              onClick={() => setPracticeTab('reading')}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
                practiceTab === 'reading'
                  ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              📖 Bài đọc hiểu
            </button>
          </div>

          {practiceTab === 'exercises' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Luyện tập nhanh các từ trong bài này
                </span>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={startPracticeStage}
                    className="font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Tạo bộ câu hỏi mới
                  </button>
                  <Link
                    href={`/practice?deckId=${encodeURIComponent(deck.id)}`}
                    className="rounded-xl bg-indigo-50 px-3 py-1.5 font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    Tuỳ chỉnh bài tập ↗
                  </Link>
                </div>
              </div>

              <ExercisePlayer
                key={`practice-${practiceRunId}`}
                exercises={practiceExercises}
                hasVoice={hasVoice}
                showRomanization={settings.showRomanization}
                title="Luyện tập"
                onComplete={() => {
                  void logActivity('review');
                }}
                onExit={startQuizStage}
                exitLabel="Sang bước 3: Kiểm tra →"
              />
            </>
          ) : (
            <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    📖 Bài đọc hiểu
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Đoạn văn ngắn sử dụng từ vựng của bài học này kèm câu hỏi đọc hiểu.
                  </p>
                </div>
                {readingData && (
                  <button
                    type="button"
                    disabled={readingLoading}
                    onClick={() => {
                      void handleGenerateReading();
                    }}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    {readingLoading ? 'Đang tạo bài mới...' : '🔄 Tạo bài mới'}
                  </button>
                )}
              </div>

              {readingError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  {readingError}
                </div>
              )}

              {readingData ? (
                <Reading
                  key={`reading-${deck.id}-${readingRunId}`}
                  exercise={{
                    type: 'reading',
                    passage: readingData.passage,
                    translation: readingData.translation,
                    questions: readingData.questions,
                  }}
                  hasVoice={hasVoice}
                  deckWords={deck.words}
                  onResult={() => {
                    void logActivity('review');
                  }}
                />
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-8 text-center dark:border-slate-700 dark:bg-slate-800/40">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Chưa có bài đọc cho bài học này. Nhấn nút bên dưới để tạo tự động
                    đoạn văn đọc hiểu từ danh sách từ vựng của bạn.
                  </p>
                  <button
                    type="button"
                    disabled={readingLoading}
                    onClick={() => {
                      void handleGenerateReading();
                    }}
                    className="mt-4 inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    {readingLoading ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                        />
                        <span>Đang tạo bài đọc...</span>
                      </>
                    ) : (
                      <span>✨ Tạo bài đọc hiểu</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stage 3: Unlock Quiz (fixed 10 questions, >= 80% unlocks next unit) */}
      {stage === 'quiz' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-200/80 bg-teal-50/70 px-4 py-3 text-xs text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
            <span className="font-semibold">
              Bài kiểm tra gồm 10 câu trộn nhiều dạng · Đạt tối thiểu 80% để mở
              khoá bài tiếp theo.
            </span>
            <button
              type="button"
              onClick={startQuizStage}
              className="font-bold text-teal-700 hover:underline dark:text-teal-300"
            >
              Làm đề mới
            </button>
          </div>

          <ExercisePlayer
            key={`quiz-${quizRunId}`}
            exercises={quizExercises}
            hasVoice={hasVoice}
            showRomanization={settings.showRomanization}
            title="Kiểm tra mở khoá"
            onComplete={(payload) => {
              void handleQuizComplete(payload);
            }}
            summaryExtra={
              quizOutcome && (
                <div
                  className={`rounded-2xl border p-4 text-sm font-semibold ${
                    quizOutcome.passed
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                  }`}
                >
                  {quizOutcome.passed ? (
                    <div className="space-y-3">
                      <p className="text-base font-bold">
                        {nextUnit
                          ? 'Đã mở khoá bài tiếp theo! 🎉'
                          : 'Hoàn thành bài kiểm tra! 🎉'}
                      </p>
                      {nextUnit && (
                        <Link
                          href={`/learn/${nextUnit.id}`}
                          className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                        >
                          Học tiếp: {nextUnit.title} →
                        </Link>
                      )}
                    </div>
                  ) : (
                    <p>
                      Bạn đạt {quizOutcome.percent}%. Cần tối thiểu 80% để mở
                      khoá bài tiếp theo — các từ sai đã được đưa về ôn ngay!
                    </p>
                  )}
                </div>
              )
            }
            onExit={startQuizStage}
            exitLabel="Thử lại bài kiểm tra"
          />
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
