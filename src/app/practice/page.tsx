'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { AiDeckGenerator } from '@/components/AiDeckGenerator';
import { ExercisePicker } from '@/components/ExercisePicker';
import { ExercisePlayer } from '@/components/ExercisePlayer';
import { VoiceGuideBanner } from '@/components/Flashcard';
import { useSettings } from '@/components/SettingsProvider';
import { BUILTIN_DECKS, getUnit } from '@/data/roadmap';
import { AiClientError, aiReading, enrichDeck } from '@/lib/aiClient';
import { db } from '@/lib/db';
import {
  availableTypes,
  generateExercises,
  unavailableReason,
  type Direction,
  type Exercise,
  type PracticeConfig,
  type Section,
} from '@/lib/exercises';
import { getRecentMistakeIds } from '@/lib/mistakes';
import { isDeckUnlocked } from '@/lib/progress';
import { localDate } from '@/lib/srs';
import { logActivity } from '@/lib/streak';
import { hasKoreanVoice } from '@/lib/tts';
import type { Deck, ReadingResult, UnitProgress, Word } from '@/lib/types';
import { getWordMediaMap, hydrateWords } from '@/lib/wordMedia';

type SourceKind = 'deck' | 'starred' | 'due' | 'mistakes' | 'ai';

const LAST_PRACTICE_KEY = 'lastPractice';

const SOURCE_TABS: { kind: SourceKind; label: string }[] = [
  { kind: 'deck', label: 'Bộ từ' },
  { kind: 'starred', label: 'Từ đánh dấu ⭐' },
  { kind: 'due', label: 'Đến hạn ôn' },
  { kind: 'mistakes', label: 'Hay sai (14 ngày)' },
  { kind: 'ai', label: '✨ Tự động sinh từ mới' },
];

const DIRECTION_OPTIONS: { value: Direction | 'mixed'; label: string }[] = [
  { value: 'ko-vi', label: 'Hàn → Việt' },
  { value: 'vi-ko', label: 'Việt → Hàn' },
  { value: 'mixed', label: 'Trộn lẫn' },
];

const ORDER_OPTIONS: { value: 'grouped' | 'shuffled'; label: string }[] = [
  { value: 'grouped', label: 'Theo từng dạng' },
  { value: 'shuffled', label: 'Trộn ngẫu nhiên' },
];

function isReadingResult(val: unknown): val is ReadingResult {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.passage === 'string' && Array.isArray(obj.questions);
}

function inferDecksLevel(decks: Deck[]): 1 | 2 | 3 | 4 | 5 | 6 {
  let maxLevel = 1;
  for (const deck of decks) {
    const unit = getUnit(deck.id);
    if (unit && unit.level > maxLevel) {
      maxLevel = unit.level;
    } else {
      const match = deck.name.match(/TOPIK\s+([1-6])/i);
      if (match) {
        const lvl = Number(match[1]);
        if (lvl > maxLevel) maxLevel = lvl;
      }
    }
  }
  return Math.min(6, Math.max(1, maxLevel)) as 1 | 2 | 3 | 4 | 5 | 6;
}

function getDeckBadge(deck: Deck): string {
  if (deck.source === 'upload') return 'Của bạn';
  const unit = getUnit(deck.id);
  if (!unit) return 'Có sẵn';
  if (unit.kind === 'hangul') return 'Hangul';
  return `Cấp ${unit.level}`;
}

function mergeUniqueWords(decks: Deck[]): Word[] {
  const seenIds = new Set<string>();
  const seenKorean = new Set<string>();
  const result: Word[] = [];
  for (const deck of decks) {
    for (const w of deck.words) {
      const koKey = w.korean.trim();
      if (seenIds.has(w.id) || (koKey && seenKorean.has(koKey))) continue;
      seenIds.add(w.id);
      if (koKey) seenKorean.add(koKey);
      result.push(w);
    }
  }
  return result;
}

function defaultSectionsFor(words: Word[], hasVoice: boolean): Section[] {
  const avail = availableTypes(words).filter(
    (t) => t !== 'trace' && (hasVoice || t !== 'listen-write'),
  );
  if (avail.length === 0) return [];
  const chosen = avail.slice(0, 3);
  if (avail.includes('cloze') && !chosen.includes('cloze')) {
    chosen.push('cloze');
  }
  return chosen.map((type) => ({
    type,
    count: type === 'match' ? 1 : 4,
  }));
}

function allSectionsForAiDeck(
  words: Word[],
  hasVoice: boolean,
  hasReading: boolean,
): Section[] {
  const avail = availableTypes(words).filter(
    (t) => t !== 'trace' && (hasVoice || t !== 'listen-write'),
  );
  const imgCount = words.filter((w) => Boolean(w.image)).length;
  const sections: Section[] = avail.map((type) => {
    switch (type) {
      case 'match':
        return { type, count: 1 };
      case 'picture-write':
        return { type, count: Math.min(4, imgCount) };
      case 'listen-write':
        return { type, count: 3 };
      default:
        return { type, count: 4 };
    }
  });
  if (hasReading) {
    sections.push({ type: 'reading', count: 1 });
  }
  return sections;
}

function PracticeContent() {
  const searchParams = useSearchParams();
  const { settings } = useSettings();

  const deckIdParam = searchParams.get('deckId');
  const sourceParam = searchParams.get('source');

  const [allDecks, setAllDecks] = useState<Deck[]>(BUILTIN_DECKS);
  const [progressMap, setProgressMap] = useState<Record<string, UnitProgress>>(
    {},
  );
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [dueIds, setDueIds] = useState<string[]>([]);
  const [mistakeIds, setMistakeIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [hasVoice, setHasVoice] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);

  const [sourceKind, setSourceKind] = useState<SourceKind>('deck');
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [deckSearch, setDeckSearch] = useState('');
  const [customWordIds, setCustomWordIds] = useState<string[] | null>(null);
  const [showWordPicker, setShowWordPicker] = useState(false);

  const [sections, setSections] = useState<Section[]>([
    { type: 'mcq', count: 5 },
    { type: 'scramble', count: 3 },
  ]);
  const [direction, setDirection] = useState<Direction | 'mixed'>('ko-vi');
  const [order, setOrder] = useState<'grouped' | 'shuffled'>('grouped');

  const [playingExercises, setPlayingExercises] = useState<Exercise[] | null>(
    null,
  );
  const [playKey, setPlayKey] = useState(0);
  const [enrichLoading, setEnrichLoading] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void hasKoreanVoice().then((ok) => {
      if (active) {
        setHasVoice(ok);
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
      try {
        const today = localDate();
        const [
          uploadedDecks,
          allCards,
          recentMistakes,
          savedRow,
          progressRows,
          mediaMap,
        ] = await Promise.all([
          db.decks.toArray(),
          db.cards.toArray(),
          getRecentMistakeIds(today),
          db.kv.get(LAST_PRACTICE_KEY),
          db.progress.toArray(),
          getWordMediaMap(),
        ]);

        if (!active) return;

        const nextProgress: Record<string, UnitProgress> = {};
        for (const row of progressRows) {
          nextProgress[row.unitId] = row;
        }
        setProgressMap(nextProgress);

        const rawMerged = [
          ...uploadedDecks.filter(
            (d) =>
              d.source === 'upload' &&
              !BUILTIN_DECKS.some((b) => b.id === d.id),
          ),
          ...BUILTIN_DECKS,
        ];

        const hydratedDecks = await Promise.all(
          rawMerged.map(async (d) => ({
            ...d,
            words: await hydrateWords(d.words, mediaMap),
          })),
        );
        if (!active) return;

        setAllDecks(hydratedDecks);

        const initialUnlocked = hydratedDecks.filter((d) =>
          isDeckUnlocked(
            d,
            nextProgress,
            settings.unlockAll,
            settings.unlockedLevels ?? [],
          ),
        );

        setStarredIds(allCards.filter((c) => c.starred).map((c) => c.wordId));
        setDueIds(allCards.filter((c) => c.due <= today).map((c) => c.wordId));
        setMistakeIds(recentMistakes);

        const saved = savedRow?.value as Partial<PracticeConfig> | undefined;
        if (saved?.sections && Array.isArray(saved.sections)) {
          setSections(saved.sections);
        }
        if (saved?.direction) {
          setDirection(saved.direction);
        }
        if (saved?.order) {
          setOrder(saved.order);
        }

        if (deckIdParam && initialUnlocked.some((d) => d.id === deckIdParam)) {
          setSourceKind('deck');
          setSelectedDeckIds([deckIdParam]);
          setCustomWordIds(null);
        } else if (
          sourceParam === 'starred' ||
          sourceParam === 'due' ||
          sourceParam === 'mistakes'
        ) {
          setSourceKind(sourceParam);
        } else if (saved?.source) {
          const savedSource = saved.source;
          setSourceKind(savedSource.kind);
          if (
            savedSource.kind === 'deck' &&
            initialUnlocked.some((d) => d.id === savedSource.deckId)
          ) {
            setSelectedDeckIds([savedSource.deckId]);
            setCustomWordIds(savedSource.wordIds ?? null);
          } else if (initialUnlocked.length > 0) {
            setSelectedDeckIds([initialUnlocked[0].id]);
          }
        } else if (initialUnlocked.length > 0) {
          setSelectedDeckIds([initialUnlocked[0].id]);
        }
      } catch {
        // IndexedDB unavailable; keep defaults
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [deckIdParam, sourceParam, settings.unlockAll, settings.unlockedLevels]);

  const unlockedDecks = useMemo(
    () =>
      allDecks.filter((d) =>
        isDeckUnlocked(
          d,
          progressMap,
          settings.unlockAll,
          settings.unlockedLevels ?? [],
        ),
      ),
    [allDecks, progressMap, settings.unlockAll, settings.unlockedLevels],
  );

  const filteredUnlockedDecks = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    if (!q) return unlockedDecks;
    return unlockedDecks.filter((d) => d.name.toLowerCase().includes(q));
  }, [unlockedDecks, deckSearch]);

  const wordLookup = useMemo(() => {
    const map = new Map<string, Word>();
    for (const deck of allDecks) {
      for (const word of deck.words) {
        if (!map.has(word.id)) {
          map.set(word.id, word);
        }
      }
    }
    return map;
  }, [allDecks]);

  const activeSelectedDecks = useMemo(() => {
    const idSet = new Set(selectedDeckIds);
    return unlockedDecks.filter((d) => idSet.has(d.id));
  }, [unlockedDecks, selectedDeckIds]);

  const activeDeck =
    activeSelectedDecks.length === 1 ? activeSelectedDecks[0] : undefined;

  const selectedWords = useMemo<Word[]>(() => {
    if (sourceKind === 'ai') return [];
    if (sourceKind === 'deck') {
      if (activeSelectedDecks.length === 0) return [];
      if (activeDeck) {
        if (!customWordIds) return activeDeck.words;
        const allowed = new Set(customWordIds);
        return activeDeck.words.filter((w) => allowed.has(w.id));
      }
      return mergeUniqueWords(activeSelectedDecks);
    }

    const ids =
      sourceKind === 'starred'
        ? starredIds
        : sourceKind === 'due'
          ? dueIds
          : mistakeIds;

    const result: Word[] = [];
    for (const id of ids) {
      const found = wordLookup.get(id);
      if (found) result.push(found);
    }
    return result;
  }, [
    sourceKind,
    activeSelectedDecks,
    activeDeck,
    customWordIds,
    starredIds,
    dueIds,
    mistakeIds,
    wordLookup,
  ]);

  const validSections = useMemo(
    () =>
      sections.filter(
        (s) =>
          (s.type === 'reading' && selectedWords.length > 0) ||
          (unavailableReason(s.type, selectedWords) === null &&
            (hasVoice || s.type !== 'listen-write')),
      ),
    [sections, selectedWords, hasVoice],
  );

  const handleEnrichActiveDeck = async () => {
    if (!activeDeck || activeDeck.source !== 'upload' || enrichLoading) return;
    setEnrichLoading(true);
    setEnrichError(null);
    try {
      const updated = await enrichDeck(activeDeck.id);
      if (updated) {
        setAllDecks((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d)),
        );
      }
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setEnrichError(err.message);
        }
      } else {
        setEnrichError('Hệ thống đang bận, thử lại sau');
      }
    } finally {
      setEnrichLoading(false);
    }
  };

  const handleToggleDeck = (deckId: string) => {
    setSelectedDeckIds((prev) =>
      prev.includes(deckId)
        ? prev.filter((id) => id !== deckId)
        : [...prev, deckId],
    );
    setCustomWordIds(null);
    setShowWordPicker(false);
    setEnrichError(null);
  };

  const handleToggleWord = (wordId: string) => {
    if (!activeDeck) return;
    const currentSet = new Set(
      customWordIds ?? activeDeck.words.map((w) => w.id),
    );
    if (currentSet.has(wordId)) {
      currentSet.delete(wordId);
    } else {
      currentSet.add(wordId);
    }
    setCustomWordIds(Array.from(currentSet));
  };

  const handleStart = async () => {
    if (sourceKind === 'ai' || starting) return;
    const hydratedSelectedWords = await hydrateWords(selectedWords);
    const chosenSections =
      validSections.length > 0
        ? validSections
        : defaultSectionsFor(hydratedSelectedWords, hasVoice);
    if (hydratedSelectedWords.length === 0 || chosenSections.length === 0) {
      return;
    }

    setStartError(null);
    const wantsReading = chosenSections.some((s) => s.type === 'reading');
    let readingExercise: Exercise | null = null;

    if (wantsReading) {
      setStarting(true);
      try {
        const cacheId =
          sourceKind === 'deck' && activeSelectedDecks.length > 0
            ? activeSelectedDecks
                .map((d) => d.id)
                .sort()
                .join('+')
            : sourceKind;
        const readingKey = `reading:${cacheId}`;
        const cachedRow = await db.kv.get(readingKey);
        let readingResult: ReadingResult;
        if (cachedRow && isReadingResult(cachedRow.value)) {
          readingResult = cachedRow.value;
        } else {
          const level = inferDecksLevel(
            sourceKind === 'deck' ? activeSelectedDecks : [],
          );
          const koreanWords = hydratedSelectedWords
            .slice(0, 12)
            .map((w) => w.korean);
          readingResult = await aiReading(koreanWords, level);
          await db.kv.put({ key: readingKey, value: readingResult });
        }
        readingExercise = {
          type: 'reading',
          passage: readingResult.passage,
          translation: readingResult.translation,
          questions: readingResult.questions,
        };
      } catch (err) {
        if (err instanceof AiClientError) {
          if (err.code !== 'cancelled') {
            setStartError(err.message);
          }
        } else {
          setStartError('Hệ thống đang bận, thử lại sau');
        }
        setStarting(false);
        return;
      } finally {
        setStarting(false);
      }
    }

    const seed = Date.now() & 0xffffffff;
    const config: PracticeConfig = {
      source:
        sourceKind === 'deck'
          ? {
              kind: 'deck',
              deckId: activeDeck?.id ?? activeSelectedDecks[0]?.id ?? '',
              ...(activeDeck && customWordIds ? { wordIds: customWordIds } : {}),
            }
          : { kind: sourceKind },
      sections: chosenSections,
      direction,
      order,
      seed,
    };

    await db.kv.put({ key: LAST_PRACTICE_KEY, value: config });

    const generated = generateExercises(hydratedSelectedWords, chosenSections, {
      seed,
      direction,
      order,
    });
    if (readingExercise) {
      generated.push(readingExercise);
    }
    setPlayKey((prev) => prev + 1);
    setPlayingExercises(generated);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="h-20 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="h-72 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
      </div>
    );
  }

  if (playingExercises) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPlayingExercises(null)}
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            ← Thay đổi cấu hình luyện tập
          </button>
        </div>

        <ExercisePlayer
          key={playKey}
          exercises={playingExercises}
          hasVoice={hasVoice}
          showRomanization={settings.showRomanization}
          title="Luyện tập tuỳ chọn"
          onComplete={() => {
            void logActivity('review');
          }}
          onExit={() => setPlayingExercises(null)}
          exitLabel="Về cấu hình luyện tập"
        />
      </div>
    );
  }

  const canStart =
    sourceKind !== 'ai' &&
    selectedWords.length > 0 &&
    validSections.length > 0 &&
    !starting;

  const activeDeckNeedsEnrich =
    sourceKind === 'deck' &&
    activeDeck?.source === 'upload' &&
    activeDeck.words.some((w) => !w.cloze || !w.english);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Luyện tập tuỳ chọn
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Chọn nguồn từ vựng, dạng bài tập và số lượng câu phù hợp với mục tiêu
          của bạn.
        </p>
      </div>

      {voiceChecked && !hasVoice && <VoiceGuideBanner />}

      {/* 1. Source Picker */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            1. Chọn nguồn từ vựng
          </h2>
          <span className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {selectedWords.length} từ được chọn
          </span>
        </div>

        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {SOURCE_TABS.map((tab) => {
            const active = sourceKind === tab.kind;
            return (
              <button
                key={tab.kind}
                type="button"
                onClick={() => {
                  setSourceKind(tab.kind);
                  setEnrichError(null);
                }}
                className={`shrink-0 whitespace-nowrap rounded-2xl border px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {sourceKind === 'ai' && (
          <AiDeckGenerator
            onDeckCreated={(deck, reading) => {
              setAllDecks((prev) => [deck, ...prev]);
              setSelectedDeckIds([deck.id]);
              setCustomWordIds(null);
              setSourceKind('deck');
              setSections(
                allSectionsForAiDeck(deck.words, hasVoice, Boolean(reading)),
              );
            }}
          />
        )}

        {sourceKind === 'deck' && (
          <div className="space-y-3 pt-1">
            {unlockedDecks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Bạn chưa có bộ từ nào được mở khoá
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Vượt qua bài kiểm tra ≥ 80% trên lộ trình học, tải lên bộ từ
                  riêng hoặc tự động sinh bộ từ mới.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    href="/"
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
                  >
                    Học lộ trình
                  </Link>
                  <Link
                    href="/decks/import"
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Tải lên bộ từ
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSourceKind('ai')}
                    className="rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300"
                  >
                    ✨ Tự động sinh từ mới
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={deckSearch}
                    onChange={(e) => setDeckSearch(e.target.value)}
                    placeholder="Tìm bộ từ đã mở khoá..."
                    className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:w-auto sm:flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDeckIds(unlockedDecks.map((d) => d.id));
                      setCustomWordIds(null);
                      setShowWordPicker(false);
                    }}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    Chọn tất cả đã mở khoá
                  </button>
                  <button
                    type="button"
                    disabled={selectedDeckIds.length === 0}
                    onClick={() => {
                      setSelectedDeckIds([]);
                      setCustomWordIds(null);
                      setShowWordPicker(false);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Bỏ chọn
                  </button>
                </div>

                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                  {filteredUnlockedDecks.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Không tìm thấy bộ từ phù hợp.
                    </p>
                  ) : (
                    filteredUnlockedDecks.map((deck) => {
                      const checked = selectedDeckIds.includes(deck.id);
                      return (
                        <label
                          key={deck.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                            checked
                              ? 'border-indigo-300 bg-indigo-50/70 dark:border-indigo-500/40 dark:bg-indigo-500/15'
                              : 'border-transparent bg-white hover:border-slate-200 dark:bg-slate-900 dark:hover:border-slate-700'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDeck(deck.id)}
                              className="h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="truncate font-bold text-slate-900 dark:text-white">
                              {deck.name}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {getDeckBadge(deck)}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {deck.words.length} từ
                            </span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Đã chọn{' '}
                    <strong className="text-indigo-700 dark:text-indigo-300">
                      {activeSelectedDecks.length} bộ từ
                    </strong>{' '}
                    ·{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedWords.length} từ vựng
                    </strong>
                  </span>
                  {activeDeck && (
                    <button
                      type="button"
                      onClick={() => setShowWordPicker((prev) => !prev)}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {showWordPicker ? 'Ẩn chọn từng từ' : 'Chọn từng từ'}
                    </button>
                  )}
                </div>

                {activeDeckNeedsEnrich && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={enrichLoading}
                      onClick={() => {
                        void handleEnrichActiveDeck();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                    >
                      {enrichLoading ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent dark:border-indigo-300"
                          />
                          <span>
                            Đang bổ sung câu điền từ &amp; gợi ý tranh...
                          </span>
                        </>
                      ) : (
                        <span>
                          ✨ Tự động bổ sung câu điền từ &amp; gợi ý tranh
                        </span>
                      )}
                    </button>
                    {enrichError && (
                      <p
                        role="alert"
                        className="text-xs font-semibold text-rose-600 dark:text-rose-400"
                      >
                        {enrichError}
                      </p>
                    )}
                  </div>
                )}

                {showWordPicker && activeDeck && (
                  <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Đánh dấu các từ muốn luyện:
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setCustomWordIds(null)}
                          className="font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Chọn tất cả
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomWordIds([])}
                          className="font-bold text-slate-500 hover:underline dark:text-slate-400"
                        >
                          Bỏ chọn hết
                        </button>
                      </div>
                    </div>
                    <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 md:grid-cols-3">
                      {activeDeck.words.map((w) => {
                        const checked =
                          customWordIds === null ||
                          customWordIds.includes(w.id);
                        return (
                          <label
                            key={w.id}
                            className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs dark:bg-slate-900"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleWord(w.id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                            />
                            <span lang="ko" className="truncate font-bold">
                              {w.korean}
                            </span>
                            <span className="truncate text-slate-500 dark:text-slate-400">
                              {w.meaning}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {sourceKind !== 'deck' &&
          sourceKind !== 'ai' &&
          selectedWords.length === 0 && (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {sourceKind === 'starred'
              ? 'Chưa có từ nào được đánh dấu ⭐. Hãy đánh dấu sao khi học Flashcard.'
              : sourceKind === 'due'
                ? 'Hôm nay chưa có từ nào đến hạn ôn tập.'
                : 'Chưa có từ hay sai nào trong 14 ngày qua.'}
          </p>
        )}
      </section>

      {/* 2. Exercise Types */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          2. Chọn dạng bài tập và số câu
        </h2>
        <ExercisePicker
          value={sections}
          onChange={setSections}
          words={selectedWords}
          hasVoice={hasVoice}
          allowReading
        />
      </section>

      {/* 3. Direction & Order */}
      <section className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 sm:p-6">
        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Chiều câu hỏi trắc nghiệm
          </p>
          <div className="flex flex-wrap gap-2">
            {DIRECTION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDirection(opt.value)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  direction === opt.value
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Thứ tự hiển thị câu hỏi
          </p>
          <div className="flex flex-wrap gap-2">
            {ORDER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setOrder(opt.value)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  order === opt.value
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {startError && (
        <p
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
        >
          {startError}
        </p>
      )}

      <button
        type="button"
        disabled={!canStart}
        onClick={() => {
          void handleStart();
        }}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
      >
        {starting ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
            />
            <span>Đang tạo bài đọc hiểu...</span>
          </>
        ) : (
          <span>Bắt đầu luyện tập</span>
        )}
      </button>
    </div>
  );
}

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-20 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-72 animate-pulse rounded-3xl bg-slate-200/80 dark:bg-slate-800" />
        </div>
      }
    >
      <PracticeContent />
    </Suspense>
  );
}
