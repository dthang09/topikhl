'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { AiDeckGenerator } from '@/components/AiDeckGenerator';
import { ExercisePicker } from '@/components/ExercisePicker';
import { AnswerKey } from '@/components/worksheet/AnswerKey';
import { WorksheetSheet } from '@/components/worksheet/WorksheetSection';
import { BUILTIN_DECKS, getUnit } from '@/data/roadmap';
import {
  AiClientError,
  aiReading,
  enrichDeck,
  generateDeckImages,
} from '@/lib/aiClient';
import { db } from '@/lib/db';
import {
  availableTypes,
  type Direction,
  type Section,
} from '@/lib/exercises';
import type { Deck, ReadingResult, Word } from '@/lib/types';
import {
  buildWorksheet,
  encodeConfig,
  PRINTABLE_TYPES,
  type WorksheetConfig,
} from '@/lib/worksheet';

const DIRECTION_OPTIONS: { value: Direction | 'mixed'; label: string }[] = [
  { value: 'ko-vi', label: 'Hàn → Việt' },
  { value: 'vi-ko', label: 'Việt → Hàn' },
  { value: 'mixed', label: 'Trộn lẫn' },
];

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function defaultSectionsFor(words: Word[]): Section[] {
  const avail = availableTypes(words).filter((t) => t !== 'listen-write');
  const next: Section[] = [];
  if (avail.includes('picture-write')) {
    next.push({ type: 'picture-write', count: Math.min(6, words.length) });
  }
  if (avail.includes('match')) {
    next.push({ type: 'match', count: 1 });
  }
  if (avail.includes('mcq')) {
    next.push({ type: 'mcq', count: Math.min(6, words.length) });
  }
  if (avail.includes('cloze')) {
    next.push({ type: 'cloze', count: Math.min(6, words.length) });
  }
  if (next.length === 0 && avail.length > 0) {
    next.push({ type: avail[0], count: Math.min(6, words.length) });
  }
  return next;
}

function allPrintableSectionsForAiDeck(
  words: Word[],
  hasReading: boolean,
): Section[] {
  const avail = availableTypes(words);
  const n = words.length;
  const imgCount = words.filter((w) => Boolean(w.image)).length;
  const next: Section[] = [];
  if (avail.includes('picture-write')) {
    next.push({ type: 'picture-write', count: Math.min(6, imgCount) });
  }
  if (avail.includes('match')) {
    next.push({ type: 'match', count: 1 });
  }
  if (avail.includes('mcq')) {
    next.push({ type: 'mcq', count: Math.min(6, n) });
  }
  if (avail.includes('cloze')) {
    next.push({ type: 'cloze', count: Math.min(5, n) });
  }
  if (avail.includes('scramble')) {
    next.push({ type: 'scramble', count: Math.min(4, n) });
  }
  if (hasReading) {
    next.push({ type: 'reading', count: 1 });
  }
  if (avail.includes('trace')) {
    next.push({ type: 'trace', count: Math.min(4, n) });
  }
  return next;
}

function isReadingResult(val: unknown): val is ReadingResult {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.passage === 'string' && Array.isArray(obj.questions);
}

function WorksheetBuilderContent() {
  const searchParams = useSearchParams();
  const deckIdParam = searchParams.get('deckId');

  const [allDecks, setAllDecks] = useState<Deck[]>(BUILTIN_DECKS);
  const [selectedDeckId, setSelectedDeckId] = useState<string>(
    BUILTIN_DECKS[0]?.id ?? '',
  );
  const [customWordIds, setCustomWordIds] = useState<string[] | null>(null);
  const [showWordPicker, setShowWordPicker] = useState(false);

  const [title, setTitle] = useState<string>(
    `Phiếu bài tập Tiếng Hàn – ${BUILTIN_DECKS[0]?.name ?? 'Từ vựng'}`,
  );
  const [sections, setSections] = useState<Section[]>(() =>
    defaultSectionsFor(BUILTIN_DECKS[0]?.words ?? []),
  );
  const [direction, setDirection] = useState<Direction | 'mixed'>('ko-vi');
  const [seed, setSeed] = useState<number>(() => 246810);
  const [answerKey, setAnswerKey] = useState<boolean>(true);
  const [previewTab, setPreviewTab] = useState<'all' | 'answer'>('all');

  const [sourceTab, setSourceTab] = useState<'deck' | 'ai'>('deck');
  const [enrichLoading, setEnrichLoading] = useState(false);
  const [imageProgress, setImageProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [deckAiError, setDeckAiError] = useState<string | null>(null);

  const [cachedReading, setCachedReading] = useState<ReadingResult | null>(
    null,
  );
  const [readingLoading, setReadingLoading] = useState(false);
  const [readingError, setReadingError] = useState<string | null>(null);

  // Load uploaded decks & respect ?deckId=
  useEffect(() => {
    let active = true;
    async function loadDecks() {
      try {
        const uploaded = await db.decks.toArray();
        if (!active) return;
        const merged = [...BUILTIN_DECKS, ...uploaded];
        setAllDecks(merged);

        if (deckIdParam) {
          const matched = merged.find((d) => d.id === deckIdParam);
          if (matched) {
            setSelectedDeckId(matched.id);
            setTitle(`Phiếu bài tập Tiếng Hàn – ${matched.name}`);
            setCustomWordIds(null);
            setSections(defaultSectionsFor(matched.words));
          }
        }
      } catch {
        // IndexedDB unavailable; keep built-in decks
      }
    }
    void loadDecks();
    return () => {
      active = false;
    };
  }, [deckIdParam]);

  // Load any cached AI reading for the selected deck
  const readingKey = `ws-reading:${selectedDeckId}`;
  useEffect(() => {
    let active = true;
    setReadingError(null);
    async function loadCachedReading() {
      try {
        const row = await db.kv.get(readingKey);
        if (!active) return;
        setCachedReading(row && isReadingResult(row.value) ? row.value : null);
      } catch {
        if (active) setCachedReading(null);
      }
    }
    void loadCachedReading();
    return () => {
      active = false;
    };
  }, [readingKey]);

  const currentDeck = useMemo(
    () => allDecks.find((d) => d.id === selectedDeckId) ?? allDecks[0],
    [allDecks, selectedDeckId],
  );

  const selectedWords = useMemo(() => {
    const deckWords = currentDeck?.words ?? [];
    if (!customWordIds) return deckWords;
    const allowed = new Set(customWordIds);
    return deckWords.filter((w) => allowed.has(w.id));
  }, [currentDeck, customWordIds]);

  const hasReadingChecked = sections.some((s) => s.type === 'reading');

  const config: WorksheetConfig = useMemo(
    () => ({
      deckId: currentDeck?.id ?? selectedDeckId,
      wordIds: customWordIds ?? undefined,
      title,
      sections,
      direction,
      seed,
      answerKey,
      readingKey: hasReadingChecked && cachedReading ? readingKey : undefined,
    }),
    [
      currentDeck,
      selectedDeckId,
      customWordIds,
      title,
      sections,
      direction,
      seed,
      answerKey,
      hasReadingChecked,
      cachedReading,
      readingKey,
    ],
  );

  const builtSections = useMemo(() => {
    if (selectedWords.length === 0) return [];
    return buildWorksheet(
      currentDeck?.words ?? [],
      config,
      hasReadingChecked ? (cachedReading ?? undefined) : undefined,
    );
  }, [selectedWords.length, currentDeck, config, hasReadingChecked, cachedReading]);

  const printHref = useMemo(
    () => `/worksheet/print?c=${encodeConfig(config)}`,
    [config],
  );

  const handleDeckChange = (nextId: string) => {
    setSelectedDeckId(nextId);
    setCustomWordIds(null);
    setDeckAiError(null);
    const nextDeck = allDecks.find((d) => d.id === nextId);
    if (nextDeck) {
      setTitle(`Phiếu bài tập Tiếng Hàn – ${nextDeck.name}`);
      setSections(defaultSectionsFor(nextDeck.words));
    }
  };

  const handleEnrichDeck = async () => {
    if (!currentDeck || currentDeck.source !== 'upload' || enrichLoading) return;
    setEnrichLoading(true);
    setDeckAiError(null);
    try {
      const updated = await enrichDeck(currentDeck.id);
      if (updated) {
        setAllDecks((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d)),
        );
      }
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setDeckAiError(err.message);
        }
      } else {
        setDeckAiError('AI đang lỗi, thử lại sau');
      }
    } finally {
      setEnrichLoading(false);
    }
  };

  const handleGenerateImages = async () => {
    if (!currentDeck || currentDeck.source !== 'upload' || imageProgress) return;
    setDeckAiError(null);
    setImageProgress({ done: 0, total: 0 });
    try {
      const result = await generateDeckImages(currentDeck.id, (done, total) => {
        setImageProgress({ done, total });
      });
      const updated = await db.decks.get(currentDeck.id);
      if (updated) {
        setAllDecks((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d)),
        );
      }
      if (result.stoppedByQuota) {
        setDeckAiError('Hết lượt AI hôm nay, mai thử lại');
      }
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setDeckAiError(err.message);
        }
      } else {
        setDeckAiError('AI đang lỗi, thử lại sau');
      }
    } finally {
      setImageProgress(null);
    }
  };

  const toggleWordId = (wordId: string) => {
    const allIds = (currentDeck?.words ?? []).map((w) => w.id);
    const currentSet = new Set(customWordIds ?? allIds);
    if (currentSet.has(wordId)) {
      currentSet.delete(wordId);
    } else {
      currentSet.add(wordId);
    }
    const next = Array.from(currentSet);
    setCustomWordIds(next.length === allIds.length ? null : next);
  };

  const handleGenerateReading = async () => {
    if (selectedWords.length === 0 || readingLoading) return;
    setReadingLoading(true);
    setReadingError(null);
    try {
      const unit = getUnit(selectedDeckId);
      const rawLevel = unit?.level ?? 1;
      const level = (Math.min(4, Math.max(1, rawLevel)) as 1 | 2 | 3 | 4);
      const koreanWords = selectedWords.slice(0, 12).map((w) => w.korean);
      const result = await aiReading(koreanWords, level);
      await db.kv.put({ key: readingKey, value: result });
      setCachedReading(result);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setReadingError(err.message);
        }
      } else {
        setReadingError('AI đang lỗi, thử lại sau');
      }
    } finally {
      setReadingLoading(false);
    }
  };

  const builtinDecks = allDecks.filter((d) => d.source === 'builtin');
  const uploadedDecks = allDecks.filter((d) => d.source === 'upload');
  const canPrint = builtSections.length > 0;
  const isUploadedDeck = currentDeck?.source === 'upload';
  const missingCloze =
    isUploadedDeck && currentDeck.words.some((w) => !w.cloze || !w.english);
  const missingImage =
    isUploadedDeck && currentDeck.words.some((w) => !w.image);
  const hasImageCandidates =
    isUploadedDeck &&
    currentDeck.words.some((w) => Boolean(w.english?.trim()) && !w.image);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Tạo phiếu bài tập A4
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Tuỳ chỉnh dạng bài, xem trước bản in A4 và xuất PDF kèm trang đáp án.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSeed(randomSeed())}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500"
          >
            <span>🎲 Trộn đề</span>
          </button>

          {canPrint ? (
            <Link
              href={printHref}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <span>🖨️ In / Lưu PDF</span>
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-2xl bg-slate-300 px-5 py-2.5 text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-500"
            >
              <span>🖨️ In / Lưu PDF</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Left: Controls */}
        <div className="space-y-5">
          {/* Deck & Word Picker */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. Chọn bộ từ &amp; tiêu đề phiếu
            </h2>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSourceTab('deck')}
                className={`rounded-2xl border px-3 py-2 text-xs font-bold transition ${
                  sourceTab === 'deck'
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Chọn bộ từ có sẵn / đã tải lên
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('ai')}
                className={`rounded-2xl border px-3 py-2 text-xs font-bold transition ${
                  sourceTab === 'ai'
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                ✨ AI sinh bộ từ mới (chưa học)
              </button>
            </div>

            {sourceTab === 'ai' ? (
              <div className="mt-3">
                <AiDeckGenerator
                  compact
                  onDeckCreated={(deck, reading) => {
                    setAllDecks((prev) => [...prev, deck]);
                    setSelectedDeckId(deck.id);
                    setCustomWordIds(null);
                    setTitle(`Phiếu bài tập Tiếng Hàn – ${deck.name}`);
                    if (reading) {
                      setCachedReading(reading);
                    }
                    setSections(
                      allPrintableSectionsForAiDeck(
                        deck.words,
                        Boolean(reading),
                      ),
                    );
                    setSourceTab('deck');
                  }}
                />
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="worksheet-deck"
                    className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                  >
                    Bộ từ vựng
                  </label>
                  <select
                    id="worksheet-deck"
                    value={currentDeck?.id ?? ''}
                    onChange={(e) => handleDeckChange(e.target.value)}
                    className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <optgroup label="Lộ trình có sẵn">
                      {builtinDecks.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.words.length} từ)
                        </option>
                      ))}
                    </optgroup>
                    {uploadedDecks.length > 0 && (
                      <optgroup label="Bộ từ đã tải lên">
                        {uploadedDecks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.words.length} từ)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>

                  {isUploadedDeck && (missingCloze || missingImage) && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex flex-wrap gap-2">
                        {missingCloze && (
                          <button
                            type="button"
                            disabled={enrichLoading || Boolean(imageProgress)}
                            onClick={() => {
                              void handleEnrichDeck();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                          >
                            {enrichLoading ? (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent dark:border-indigo-300"
                                />
                                <span>Đang bổ sung...</span>
                              </>
                            ) : (
                              <span>✨ AI bổ sung câu điền từ</span>
                            )}
                          </button>
                        )}
                        {missingImage && (
                          <button
                            type="button"
                            disabled={
                              !hasImageCandidates ||
                              enrichLoading ||
                              Boolean(imageProgress)
                            }
                            title={
                              hasImageCandidates
                                ? undefined
                                : 'Hãy bổ sung gợi ý tranh bằng AI trước khi tạo tranh'
                            }
                            onClick={() => {
                              void handleGenerateImages();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-200"
                          >
                            {imageProgress ? (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-teal-600 border-t-transparent dark:border-teal-300"
                                />
                                <span>
                                  Đang tạo tranh {imageProgress.done}/
                                  {imageProgress.total}...
                                </span>
                              </>
                            ) : (
                              <span>🎨 Tạo tranh cho bộ này</span>
                            )}
                          </button>
                        )}
                      </div>
                      {deckAiError && (
                        <p
                          role="alert"
                          className="text-xs font-semibold text-rose-600 dark:text-rose-400"
                        >
                          {deckAiError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="worksheet-title"
                    className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                  >
                    Tiêu đề trên phiếu
                  </label>
                  <input
                    id="worksheet-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Phiếu bài tập Tiếng Hàn..."
                    className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Đang dùng{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedWords.length}
                    </strong>
                    /{currentDeck?.words.length ?? 0} từ
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowWordPicker((v) => !v)}
                    className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {showWordPicker ? 'Ẩn danh sách từ' : 'Chọn từng từ cụ thể'}
                  </button>
                </div>

                {showWordPicker && currentDeck && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Tích chọn từ muốn đưa vào phiếu
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setCustomWordIds(null)}
                          className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Chọn tất cả
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomWordIds([])}
                          className="text-xs font-bold text-slate-500 hover:underline dark:text-slate-400"
                        >
                          Bỏ chọn
                        </button>
                      </div>
                    </div>

                    <div className="grid max-h-48 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                      {currentDeck.words.map((w) => {
                        const checked =
                          customWordIds === null || customWordIds.includes(w.id);
                        return (
                          <label
                            key={w.id}
                            className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs dark:bg-slate-900"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleWordId(w.id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                            />
                            <span className="font-kr font-bold text-slate-900 dark:text-white">
                              {w.korean}
                            </span>
                            <span className="truncate text-slate-500 dark:text-slate-400">
                              – {w.meaning}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Exercise Picker */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              2. Chọn dạng bài trên phiếu
            </h2>
            <ExercisePicker
              value={sections}
              onChange={setSections}
              words={selectedWords}
              allowedTypes={PRINTABLE_TYPES}
              allowReading
            />

            {hasReadingChecked && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-indigo-900 dark:text-indigo-200">
                      Bài đọc hiểu AI
                    </p>
                    <p className="text-xs text-indigo-700/80 dark:text-indigo-300/80">
                      {cachedReading
                        ? 'Đã có bài đọc sẵn sàng để in trên phiếu.'
                        : 'Bấm nút bên cạnh để tạo đoạn đọc hiểu theo bộ từ này.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={readingLoading || selectedWords.length === 0}
                    onClick={() => {
                      void handleGenerateReading();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {readingLoading ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
                        />
                        <span>Đang tạo bài đọc...</span>
                      </>
                    ) : (
                      <span>
                        {cachedReading
                          ? '📖 Tạo lại bài đọc AI'
                          : '📖 Tạo bài đọc AI cho phiếu'}
                      </span>
                    )}
                  </button>
                </div>
                {readingError && (
                  <p
                    role="alert"
                    className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400"
                  >
                    {readingError}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Direction & Options */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              3. Chiều hỏi & tuỳ chọn in
            </h2>

            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Chiều trắc nghiệm
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {DIRECTION_OPTIONS.map((opt) => {
                    const active = direction === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDirection(opt.value)}
                        className={`rounded-2xl border px-3 py-2 text-xs font-bold transition ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <div>
                  <span className="block text-sm font-bold text-slate-900 dark:text-white">
                    Kèm trang đáp án ở cuối
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Đáp án tự động sang trang A4 riêng để dễ tách khi phát phiếu
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={answerKey}
                  onChange={(e) => setAnswerKey(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mã đề hiện tại: <strong className="font-mono">#{seed}</strong> (bấm
                &ldquo;Trộn đề&rdquo; để tạo thứ tự câu mới).
              </p>
            </div>
          </section>
        </div>

        {/* Right: Live A4 Preview */}
        <section className="rounded-3xl border border-slate-200/90 bg-slate-100/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Xem trước bản in A4
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {builtSections.length} phần
                {answerKey && builtSections.length > 0 ? ' + trang đáp án' : ''}
              </span>
            </div>
            {builtSections.length > 0 && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewTab('all')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    previewTab === 'all'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  📄 Đề + Đáp án
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('answer')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    previewTab === 'answer'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  ✅ Xem Đáp án
                </button>
              </div>
            )}
          </div>

          <div className="max-h-[78vh] overflow-auto rounded-2xl border border-slate-200/80 bg-slate-200/60 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            {previewTab === 'answer' && builtSections.length > 0 ? (
              <article className="mx-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-lg">
                <AnswerKey
                  title={title}
                  sections={builtSections}
                  seed={seed}
                />
              </article>
            ) : (
              <div className="origin-top scale-[0.72] sm:scale-[0.82] xl:scale-[0.74]">
                <WorksheetSheet
                  title={title}
                  deckName={currentDeck?.name}
                  sections={builtSections}
                  seed={seed}
                  answerKey={answerKey}
                />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function WorksheetPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Đang tải trình tạo phiếu...
        </div>
      }
    >
      <WorksheetBuilderContent />
    </Suspense>
  );
}
