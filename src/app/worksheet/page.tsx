'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ExercisePicker } from '@/components/ExercisePicker';
import { AnswerKey } from '@/components/worksheet/AnswerKey';
import { WorksheetSheet } from '@/components/worksheet/WorksheetSection';
import { BUILTIN_DECKS, getUnit } from '@/data/roadmap';
import {
  AiClientError,
  aiGenerateVocab,
  aiReading,
  enrichDeck,
  generateDeckImages,
} from '@/lib/aiClient';
import { db } from '@/lib/db';
import type { Direction, Section } from '@/lib/exercises';
import { localDate } from '@/lib/srs';
import type { Deck, ReadingResult } from '@/lib/types';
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

const LEVEL_OPTIONS: { value: 1 | 2 | 3 | 4 | 5 | 6; label: string }[] = [
  { value: 1, label: 'TOPIK 1 (Sơ cấp 1)' },
  { value: 2, label: 'TOPIK 2 (Sơ cấp 2)' },
  { value: 3, label: 'TOPIK 3 (Trung cấp 1)' },
  { value: 4, label: 'TOPIK 4 (Trung cấp 2)' },
  { value: 5, label: 'TOPIK 5 (Cao cấp 1)' },
  { value: 6, label: 'TOPIK 6 (Cao cấp 2)' },
];

const COUNT_OPTIONS = [8, 12, 15, 20] as const;

const DEFAULT_PLANNED_SECTIONS: Section[] = [
  { type: 'picture-write', count: 4 },
  { type: 'match', count: 1 },
  { type: 'mcq', count: 6 },
  { type: 'cloze', count: 4 },
];

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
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

  // Step 1: Structure state
  const [sections, setSections] = useState<Section[]>(DEFAULT_PLANNED_SECTIONS);
  const [direction, setDirection] = useState<Direction | 'mixed'>('ko-vi');
  const [answerKey, setAnswerKey] = useState<boolean>(true);
  const [structureLocked, setStructureLocked] = useState<boolean>(false);

  // Step 2: Source & generation state
  const [title, setTitle] = useState<string>(
    `Phiếu bài tập Tiếng Hàn – ${BUILTIN_DECKS[0]?.name ?? 'Từ vựng'}`,
  );
  const [titleCustomized, setTitleCustomized] = useState(false);
  const [sourceTab, setSourceTab] = useState<'ai' | 'deck'>(
    deckIdParam ? 'deck' : 'ai',
  );
  const [aiLevel, setAiLevel] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [aiCount, setAiCount] = useState<number>(12);
  const [aiTopic, setAiTopic] = useState('');
  const [avoidLearned, setAvoidLearned] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [genWarning, setGenWarning] = useState<string | null>(null);

  // Preview & print state
  const [examGenerated, setExamGenerated] = useState(false);
  const [seed, setSeed] = useState<number>(() => 246810);
  const [previewTab, setPreviewTab] = useState<'all' | 'answer'>('all');
  const [cachedReading, setCachedReading] = useState<ReadingResult | null>(
    null,
  );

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
            setSourceTab('deck');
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
  const totalPlanned = useMemo(
    () => sections.reduce((sum, s) => sum + s.count, 0),
    [sections],
  );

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
    if (!examGenerated || selectedWords.length === 0) return [];
    return buildWorksheet(
      currentDeck?.words ?? [],
      config,
      hasReadingChecked ? (cachedReading ?? undefined) : undefined,
    );
  }, [
    examGenerated,
    selectedWords.length,
    currentDeck,
    config,
    hasReadingChecked,
    cachedReading,
  ]);

  const printHref = useMemo(
    () => `/worksheet/print?c=${encodeConfig(config)}`,
    [config],
  );

  const handleLockStructure = () => {
    if (sections.length === 0) return;
    setStructureLocked(true);
    setGenError(null);
    setGenWarning(null);
  };

  const handleUnlockStructure = () => {
    if (generating) return;
    setStructureLocked(false);
    setExamGenerated(false);
    setGenError(null);
    setGenWarning(null);
  };

  const handleDeckChange = (nextId: string) => {
    setSelectedDeckId(nextId);
    setCustomWordIds(null);
    setExamGenerated(false);
    setGenError(null);
    setGenWarning(null);
    const nextDeck = allDecks.find((d) => d.id === nextId);
    if (nextDeck && !titleCustomized) {
      setTitle(`Phiếu bài tập Tiếng Hàn – ${nextDeck.name}`);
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

  const handleAiGenerateExam = async () => {
    if (generating || !structureLocked) return;
    setGenerating(true);
    setGenError(null);
    setGenWarning(null);
    setStatusText('Đang tạo bộ từ mới...');

    try {
      let exclude: string[] | undefined;
      if (avoidLearned) {
        const [cards, uploadedDecks] = await Promise.all([
          db.cards.toArray(),
          db.decks.toArray(),
        ]);
        const learnedIds = new Set(cards.map((c) => c.wordId));
        if (learnedIds.size > 0) {
          const learnedKorean = new Set<string>();
          for (const deck of [...BUILTIN_DECKS, ...uploadedDecks]) {
            for (const word of deck.words) {
              if (learnedIds.has(word.id) && word.korean.trim()) {
                learnedKorean.add(word.korean.trim());
                if (learnedKorean.size >= 150) break;
              }
            }
            if (learnedKorean.size >= 150) break;
          }
          if (learnedKorean.size > 0) {
            exclude = Array.from(learnedKorean);
          }
        }
      }

      const trimmedTopic = aiTopic.trim();
      const generated = await aiGenerateVocab({
        level: aiLevel,
        count: aiCount,
        ...(trimmedTopic ? { topic: trimmedTopic } : {}),
        ...(exclude ? { exclude } : {}),
      });

      const deckId = crypto.randomUUID();
      const deck: Deck = {
        id: deckId,
        name: `TOPIK ${aiLevel}${trimmedTopic ? ` · ${trimmedTopic}` : ' · Ngẫu nhiên'} (${localDate()})`,
        source: 'upload',
        createdAt: Date.now(),
        words: generated.map((w, i) => ({
          ...w,
          id: `${deckId}-${i}`,
        })),
      };

      await db.decks.put(deck);

      let finalDeck: Deck = deck;
      let reading: ReadingResult | null = null;
      const warnings: string[] = [];

      const pictureSection = sections.find((s) => s.type === 'picture-write');
      if (pictureSection) {
        setStatusText(`Đang vẽ tranh 0/${pictureSection.count}...`);
        try {
          const imgRes = await generateDeckImages(
            deckId,
            (done, total) => {
              setStatusText(`Đang vẽ tranh ${done}/${total}...`);
            },
            pictureSection.count,
          );
          if (imgRes.stoppedByQuota) {
            warnings.push(
              'Hết lượt tạo tranh hôm nay, một số câu tranh có thể bị thiếu.',
            );
          }
        } catch (imgErr) {
          if (
            !(imgErr instanceof AiClientError && imgErr.code === 'cancelled')
          ) {
            warnings.push('Không tạo được đầy đủ tranh minh hoạ.');
          }
        }
        finalDeck = (await db.decks.get(deckId)) ?? deck;
      }

      if (hasReadingChecked) {
        setStatusText('Đang soạn bài đọc hiểu...');
        try {
          reading = await aiReading(
            finalDeck.words.slice(0, 20).map((w) => w.korean),
            aiLevel,
          );
          await Promise.all([
            db.kv.put({ key: `reading:${deckId}`, value: reading }),
            db.kv.put({ key: `ws-reading:${deckId}`, value: reading }),
          ]);
        } catch (readErr) {
          if (
            !(readErr instanceof AiClientError && readErr.code === 'cancelled')
          ) {
            warnings.push(
              readErr instanceof AiClientError
                ? `Chưa soạn được bài đọc hiểu (${readErr.message}).`
                : 'Chưa soạn được bài đọc hiểu.',
            );
          }
        }
      }

      setAllDecks((prev) => [...prev, finalDeck]);
      setSelectedDeckId(finalDeck.id);
      setCustomWordIds(null);
      if (!titleCustomized) {
        setTitle(`Phiếu bài tập Tiếng Hàn – ${finalDeck.name}`);
      }
      setCachedReading(reading);
      setSeed(randomSeed());
      setPreviewTab('all');
      if (warnings.length > 0) {
        setGenWarning(warnings.join(' '));
      }
      setExamGenerated(true);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setGenError(err.message);
        }
      } else {
        setGenError('Hệ thống đang bận, thử lại sau');
      }
    } finally {
      setGenerating(false);
      setStatusText('');
    }
  };

  const handleExistingDeckGenerate = async () => {
    if (
      generating ||
      !structureLocked ||
      !currentDeck ||
      selectedWords.length === 0
    ) {
      return;
    }
    setGenerating(true);
    setGenError(null);
    setGenWarning(null);

    try {
      let workingDeck: Deck = currentDeck;
      const warnings: string[] = [];

      const needsCloze = sections.some((s) => s.type === 'cloze');
      const pictureSection = sections.find((s) => s.type === 'picture-write');

      if (workingDeck.source === 'upload') {
        const missingNeededCloze =
          needsCloze && workingDeck.words.some((w) => !w.cloze);
        const missingNeededEnglish =
          Boolean(pictureSection) && workingDeck.words.some((w) => !w.english);

        if (missingNeededCloze || missingNeededEnglish) {
          setStatusText('Đang bổ sung câu điền từ & gợi ý tranh...');
          const enriched = await enrichDeck(workingDeck.id);
          if (enriched) {
            workingDeck = enriched;
            setAllDecks((prev) =>
              prev.map((d) => (d.id === enriched.id ? enriched : d)),
            );
          }
        }

        if (pictureSection) {
          const existingImageCount = workingDeck.words.filter((w) =>
            Boolean(w.image),
          ).length;
          if (existingImageCount < pictureSection.count) {
            const needed = pictureSection.count - existingImageCount;
            setStatusText(`Đang vẽ tranh 0/${needed}...`);
            try {
              const imgRes = await generateDeckImages(
                workingDeck.id,
                (done, total) => {
                  setStatusText(`Đang vẽ tranh ${done}/${total}...`);
                },
                pictureSection.count,
              );
              const refreshed = await db.decks.get(workingDeck.id);
              if (refreshed) {
                workingDeck = refreshed;
                setAllDecks((prev) =>
                  prev.map((d) => (d.id === refreshed.id ? refreshed : d)),
                );
              }
              if (imgRes.stoppedByQuota) {
                warnings.push(
                  'Hết lượt tạo tranh hôm nay, một số câu tranh có thể bị thiếu.',
                );
              }
            } catch (imgErr) {
              if (
                !(
                  imgErr instanceof AiClientError &&
                  imgErr.code === 'cancelled'
                )
              ) {
                warnings.push('Không tạo được đầy đủ tranh minh hoạ.');
              }
            }
          }
        }
      }

      if (hasReadingChecked) {
        let reading = cachedReading;
        if (!reading) {
          const [wsRow, sharedRow] = await Promise.all([
            db.kv.get(`ws-reading:${workingDeck.id}`),
            db.kv.get(`reading:${workingDeck.id}`),
          ]);
          if (wsRow && isReadingResult(wsRow.value)) {
            reading = wsRow.value;
          } else if (sharedRow && isReadingResult(sharedRow.value)) {
            reading = sharedRow.value;
            await db.kv.put({
              key: `ws-reading:${workingDeck.id}`,
              value: reading,
            });
          }
        }

        if (!reading) {
          setStatusText('Đang soạn bài đọc hiểu...');
          try {
            const unit = getUnit(workingDeck.id);
            const rawLevel = unit?.level ?? 1;
            const level = Math.min(6, Math.max(1, rawLevel)) as
              | 1
              | 2
              | 3
              | 4
              | 5
              | 6;
            const allowedIds = customWordIds ? new Set(customWordIds) : null;
            const activeWords = allowedIds
              ? workingDeck.words.filter((w) => allowedIds.has(w.id))
              : workingDeck.words;
            reading = await aiReading(
              activeWords.slice(0, 12).map((w) => w.korean),
              level,
            );
            await Promise.all([
              db.kv.put({ key: `reading:${workingDeck.id}`, value: reading }),
              db.kv.put({
                key: `ws-reading:${workingDeck.id}`,
                value: reading,
              }),
            ]);
          } catch (readErr) {
            if (
              !(
                readErr instanceof AiClientError &&
                readErr.code === 'cancelled'
              )
            ) {
              warnings.push(
                readErr instanceof AiClientError
                  ? `Chưa soạn được bài đọc hiểu (${readErr.message}).`
                  : 'Chưa soạn được bài đọc hiểu.',
              );
            }
          }
        }

        if (reading) {
          setCachedReading(reading);
        }
      }

      setPreviewTab('all');
      if (warnings.length > 0) {
        setGenWarning(warnings.join(' '));
      }
      setExamGenerated(true);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setGenError(err.message);
        }
      } else {
        setGenError('Hệ thống đang bận, thử lại sau');
      }
    } finally {
      setGenerating(false);
      setStatusText('');
    }
  };

  const builtinDecks = allDecks.filter((d) => d.source === 'builtin');
  const uploadedDecks = allDecks.filter((d) => d.source === 'upload');
  const canPrint = examGenerated && builtSections.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Tạo phiếu bài tập A4
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Chọn &amp; khoá cấu trúc đề trước, sau đó hệ thống tự tạo từ và tự động vẽ
            tranh / bài đọc đúng theo cấu trúc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canPrint}
            onClick={() => setSeed(randomSeed())}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500"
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
          {/* Step 1: Structure & Lock */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              1. Chọn cấu trúc đề (Dạng bài, số câu, chiều hỏi)
            </h2>

            <ExercisePicker
              value={sections}
              onChange={setSections}
              words={selectedWords}
              allowedTypes={PRINTABLE_TYPES}
              allowReading
              allowAllPlanned={true}
              locked={structureLocked}
            />

            <div className="mt-5 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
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
                        disabled={structureLocked}
                        onClick={() => setDirection(opt.value)}
                        className={`rounded-2xl border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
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

              <label
                className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800 ${
                  structureLocked
                    ? 'cursor-not-allowed opacity-70'
                    : 'cursor-pointer'
                }`}
              >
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
                  disabled={structureLocked}
                  onChange={(e) => setAnswerKey(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed"
                />
              </label>

              <div className="pt-1">
                {!structureLocked ? (
                  <button
                    type="button"
                    disabled={sections.length === 0}
                    onClick={handleLockStructure}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    <span>🔒 Khoá cấu trúc đề</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                      🔒 Đã khoá cấu trúc ({sections.length} dạng ·{' '}
                      {totalPlanned} câu)
                    </span>
                    <button
                      type="button"
                      disabled={generating}
                      onClick={handleUnlockStructure}
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300"
                    >
                      🔓 Mở khoá để sửa
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Step 2: Source & Generate */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Chọn nguồn từ &amp; Sinh đề
            </h2>

            {!structureLocked ? (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-400">
                Chọn dạng bài và số câu ở Bước 1, sau đó bấm &lsquo;🔒 Khoá cấu
                trúc đề&rsquo; để mở bước sinh đề.
              </div>
            ) : (
              <div className="mt-3 space-y-4">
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
                    disabled={generating}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setTitleCustomized(true);
                    }}
                    placeholder="Phiếu bài tập Tiếng Hàn..."
                    className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      setSourceTab('ai');
                      setGenError(null);
                      setGenWarning(null);
                    }}
                    className={`rounded-2xl border px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                      sourceTab === 'ai'
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    ✨ Tự động sinh bộ từ mới (chưa học)
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      setSourceTab('deck');
                      setGenError(null);
                      setGenWarning(null);
                    }}
                    className={`rounded-2xl border px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                      sourceTab === 'deck'
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    📂 Bộ từ có sẵn / đã tải lên
                  </button>
                </div>

                {sourceTab === 'ai' ? (
                  <div className="space-y-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="ws-ai-level"
                          className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Cấp độ
                        </label>
                        <select
                          id="ws-ai-level"
                          value={aiLevel}
                          disabled={generating}
                          onChange={(e) =>
                            setAiLevel(
                              Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6,
                            )
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          {LEVEL_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Số từ
                        </span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {COUNT_OPTIONS.map((n) => (
                            <button
                              key={n}
                              type="button"
                              disabled={generating}
                              onClick={() => setAiCount(n)}
                              className={`rounded-xl border py-2 text-xs font-bold transition disabled:opacity-60 ${
                                aiCount === n
                                  ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {n} từ
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="ws-ai-topic"
                        className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Chủ đề (tuỳ chọn)
                      </label>
                      <input
                        id="ws-ai-topic"
                        type="text"
                        maxLength={60}
                        disabled={generating}
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                        placeholder="Để trống để chọn ngẫu nhiên (vd: Quán cà phê, Du lịch...)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={avoidLearned}
                        disabled={generating}
                        onChange={(e) => setAvoidLearned(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Tránh các từ đã học</span>
                    </label>

                    {genWarning && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                        {genWarning}
                      </p>
                    )}

                    {genError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                      >
                        {genError}
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => {
                        void handleAiGenerateExam();
                      }}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                    >
                      {generating ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                          />
                          <span>{statusText || 'Đang sinh đề...'}</span>
                        </>
                      ) : (
                        <span>✨ Tạo đề tự động theo cấu trúc đã khoá</span>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="worksheet-deck"
                        className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                      >
                        Bộ từ vựng
                      </label>
                      <select
                        id="worksheet-deck"
                        disabled={generating}
                        value={currentDeck?.id ?? ''}
                        onChange={(e) => handleDeckChange(e.target.value)}
                        className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                        disabled={generating}
                        onClick={() => setShowWordPicker((v) => !v)}
                        className="text-xs font-bold text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400"
                      >
                        {showWordPicker
                          ? 'Ẩn danh sách từ'
                          : 'Chọn từng từ cụ thể'}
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
                              disabled={generating}
                              onClick={() => setCustomWordIds(null)}
                              className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              Chọn tất cả
                            </button>
                            <button
                              type="button"
                              disabled={generating}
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
                              customWordIds === null ||
                              customWordIds.includes(w.id);
                            return (
                              <label
                                key={w.id}
                                className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs dark:bg-slate-900"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={generating}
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

                    {genWarning && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                        {genWarning}
                      </p>
                    )}

                    {genError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                      >
                        {genError}
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={generating || selectedWords.length === 0}
                      onClick={() => {
                        void handleExistingDeckGenerate();
                      }}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                    >
                      {generating ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                          />
                          <span>{statusText || 'Đang tạo đề...'}</span>
                        </>
                      ) : (
                        <span>✨ Tạo đề từ bộ từ này</span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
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
                {examGenerated && builtSections.length > 0 ? (
                  <>
                    {builtSections.length} phần
                    {answerKey ? ' + trang đáp án' : ''} · Mã đề{' '}
                    <strong className="font-mono">#{seed}</strong>
                  </>
                ) : (
                  'Chưa sinh đề'
                )}
              </span>
            </div>
            {examGenerated && builtSections.length > 0 && (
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

          {!examGenerated ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-2xl dark:bg-indigo-500/15">
                📄
              </div>
              <p className="max-w-sm text-sm font-semibold text-slate-700 dark:text-slate-200">
                Sau khi khoá cấu trúc (Bước 1) và bấm Sinh đề (Bước 2), bản xem
                trước phiếu A4 kèm đáp án sẽ hiện tại đây.
              </p>
            </div>
          ) : (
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
          )}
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
