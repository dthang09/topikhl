'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useSettings } from '@/components/SettingsProvider';
import { AnswerKey } from '@/components/worksheet/AnswerKey';
import { WorksheetSheet } from '@/components/worksheet/WorksheetSection';
import { BUILTIN_DECKS, getUnit } from '@/data/roadmap';
import {
  AiClientError,
  aiGenerateVocab,
  aiReading,
  generateDeckImages,
  prepareWordsForExam,
} from '@/lib/aiClient';
import { db } from '@/lib/db';
import type { Direction, Section } from '@/lib/exercises';
import { isDeckUnlocked } from '@/lib/progress';
import {
  deleteSavedWorksheet,
  listSavedWorksheets,
  prepareSavedWorksheetForPrint,
  saveWorksheet,
  type SavedWorksheet,
} from '@/lib/savedWorksheets';
import { localDate } from '@/lib/srs';
import type { Deck, ReadingResult, UnitProgress, Word } from '@/lib/types';
import {
  buildWorksheet,
  encodeConfig,
  PRINTABLE_TYPES,
  type BuiltWorksheetSection,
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

type DeckFilterKey =
  | 'all'
  | 'upload'
  | 'hangul'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6';

const DECK_FILTER_OPTIONS: { key: DeckFilterKey; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'upload', label: 'Của bạn' },
  { key: 'hangul', label: 'Hangul' },
  { key: '1', label: 'Cấp 1' },
  { key: '2', label: 'Cấp 2' },
  { key: '3', label: 'Cấp 3' },
  { key: '4', label: 'Cấp 4' },
  { key: '5', label: 'Cấp 5' },
  { key: '6', label: 'Cấp 6' },
];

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
  const merged: Word[] = [];
  for (const deck of decks) {
    for (const w of deck.words) {
      const koKey = w.korean.trim();
      if (seenIds.has(w.id) || (koKey && seenKorean.has(koKey))) continue;
      seenIds.add(w.id);
      if (koKey) seenKorean.add(koKey);
      merged.push(w);
    }
  }
  return merged;
}

function inferDecksLevel(decks: Deck[]): 1 | 2 | 3 | 4 | 5 | 6 {
  let maxLevel = 1;
  for (const d of decks) {
    const unit = getUnit(d.id);
    if (unit && unit.level > maxLevel) {
      maxLevel = unit.level;
    } else {
      const match = d.name.match(/TOPIK\s+([1-6])/i);
      if (match) {
        const lvl = Number(match[1]);
        if (lvl > maxLevel) maxLevel = lvl;
      }
    }
  }
  return Math.min(6, Math.max(1, maxLevel)) as 1 | 2 | 3 | 4 | 5 | 6;
}

function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function formatSavedDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function countBuiltQuestions(built: BuiltWorksheetSection[]): number {
  return built.reduce((sum, sec) => {
    if (sec.type === 'reading' && sec.items[0]?.type === 'reading') {
      return sum + sec.items[0].questions.length;
    }
    return sum + sec.items.length;
  }, 0);
}

function isReadingResult(val: unknown): val is ReadingResult {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.passage === 'string' && Array.isArray(obj.questions);
}

const A4_WIDTH_PX = 794; // 210mm at 96dpi

function ScaledA4Preview({
  title,
  deckName,
  sections,
  seed,
  answerKey,
}: {
  title: string;
  deckName?: string;
  sections: ReturnType<typeof buildWorksheet>;
  seed: number;
  answerKey: boolean;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [innerHeight, setInnerHeight] = useState<number | null>(null);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      const avail = outer.clientWidth;
      if (avail > 0) {
        setScale(Math.min(1, avail / A4_WIDTH_PX));
      }
      setInnerHeight(inner.scrollHeight);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [sections, answerKey, seed, title]);

  return (
    <div ref={outerRef} className="w-full overflow-hidden">
      <div
        className="mx-auto overflow-hidden"
        style={{
          width: Math.round(A4_WIDTH_PX * scale),
          height: innerHeight ? Math.ceil(innerHeight * scale) : undefined,
        }}
      >
        <div
          ref={innerRef}
          style={{
            width: A4_WIDTH_PX,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <WorksheetSheet
            title={title}
            deckName={deckName}
            sections={sections}
            seed={seed}
            answerKey={answerKey}
          />
        </div>
      </div>
    </div>
  );
}

function WorksheetBuilderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings } = useSettings();
  const deckIdParam = searchParams.get('deckId');

  const [pageTab, setPageTab] = useState<'create' | 'saved'>('create');
  const [savedList, setSavedList] = useState<SavedWorksheet[]>([]);

  const [allDecks, setAllDecks] = useState<Deck[]>(BUILTIN_DECKS);
  const [progressMap, setProgressMap] = useState<Record<string, UnitProgress>>(
    {},
  );
  const [decksLoaded, setDecksLoaded] = useState(false);

  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [deckSearch, setDeckSearch] = useState('');
  const [deckFilter, setDeckFilter] = useState<DeckFilterKey>('all');
  const [customWordIds, setCustomWordIds] = useState<string[] | null>(null);
  const [showWordPicker, setShowWordPicker] = useState(false);

  // Step 1: Structure state
  const [sections, setSections] = useState<Section[]>(DEFAULT_PLANNED_SECTIONS);
  const [direction, setDirection] = useState<Direction | 'mixed'>('ko-vi');
  const [answerKey, setAnswerKey] = useState<boolean>(true);
  const [structureLocked, setStructureLocked] = useState<boolean>(false);

  // Step 2: Source & generation state
  const [title, setTitle] = useState<string>('Phiếu bài tập Tiếng Hàn');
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
  const [examDeck, setExamDeck] = useState<Deck | null>(null);
  const [examReadingKey, setExamReadingKey] = useState<string | undefined>(
    undefined,
  );
  const [seed, setSeed] = useState<number>(() => 246810);
  const [previewTab, setPreviewTab] = useState<'all' | 'answer'>('all');
  const [cachedReading, setCachedReading] = useState<ReadingResult | null>(
    null,
  );

  // Load uploaded decks & progress
  useEffect(() => {
    let active = true;
    async function loadDecks() {
      try {
        const [uploaded, progressRows] = await Promise.all([
          db.decks.toArray(),
          db.progress.toArray(),
        ]);
        if (!active) return;

        const merged = [
          ...uploaded.filter((d) => d.source === 'upload'),
          ...BUILTIN_DECKS,
        ];
        const nextProgress: Record<string, UnitProgress> = {};
        for (const row of progressRows) {
          nextProgress[row.unitId] = row;
        }
        setAllDecks(merged);
        setProgressMap(nextProgress);
        setDecksLoaded(true);
      } catch {
        if (active) setDecksLoaded(true);
      }
    }
    void loadDecks();
    return () => {
      active = false;
    };
  }, []);

  // Load saved worksheets history
  useEffect(() => {
    let active = true;
    async function loadSaved() {
      try {
        const list = await listSavedWorksheets();
        if (active) setSavedList(list);
      } catch {
        // ignore storage errors
      }
    }
    void loadSaved();
    return () => {
      active = false;
    };
  }, []);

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

  // Respect ?deckId= when unlocked once data is loaded
  useEffect(() => {
    if (!decksLoaded || !deckIdParam) return;
    const matched = unlockedDecks.find((d) => d.id === deckIdParam);
    if (matched) {
      setSelectedDeckIds([matched.id]);
      setCustomWordIds(null);
      setSourceTab('deck');
      if (!titleCustomized) {
        setTitle(`Phiếu bài tập Tiếng Hàn – ${matched.name}`);
      }
    }
  }, [decksLoaded, deckIdParam, unlockedDecks, titleCustomized]);

  // Keep selectedDeckIds valid against unlockedDecks
  const activeSelectedDecks = useMemo(() => {
    const idSet = new Set(selectedDeckIds);
    return unlockedDecks.filter((d) => idSet.has(d.id));
  }, [unlockedDecks, selectedDeckIds]);

  const singleSelectedDeck =
    activeSelectedDecks.length === 1 ? activeSelectedDecks[0] : null;

  const mergedSelectedWords = useMemo(() => {
    if (singleSelectedDeck) {
      if (!customWordIds) return singleSelectedDeck.words;
      const allowed = new Set(customWordIds);
      return singleSelectedDeck.words.filter((w) => allowed.has(w.id));
    }
    return mergeUniqueWords(activeSelectedDecks);
  }, [singleSelectedDeck, customWordIds, activeSelectedDecks]);

  const filteredUnlockedDecks = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    return unlockedDecks.filter((deck) => {
      if (deckFilter === 'upload' && deck.source !== 'upload') return false;
      if (deckFilter === 'hangul') {
        const unit = getUnit(deck.id);
        if (unit?.kind !== 'hangul') return false;
      } else if (deckFilter !== 'all' && deckFilter !== 'upload') {
        const unit = getUnit(deck.id);
        if (unit?.kind !== 'vocab' || String(unit.level) !== deckFilter) {
          return false;
        }
      }
      if (q && !deck.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [unlockedDecks, deckFilter, deckSearch]);

  const hasReadingChecked = sections.some((s) => s.type === 'reading');
  const totalPlanned = useMemo(
    () => sections.reduce((sum, s) => sum + s.count, 0),
    [sections],
  );

  const config: WorksheetConfig = useMemo(
    () => ({
      deckId: examDeck?.id ?? '',
      title,
      sections,
      direction,
      seed,
      answerKey,
      readingKey: hasReadingChecked && cachedReading ? examReadingKey : undefined,
    }),
    [
      examDeck,
      title,
      sections,
      direction,
      seed,
      answerKey,
      hasReadingChecked,
      cachedReading,
      examReadingKey,
    ],
  );

  const builtSections = useMemo(() => {
    if (!examGenerated || !examDeck || examDeck.words.length === 0) return [];
    return buildWorksheet(
      examDeck.words,
      config,
      hasReadingChecked ? (cachedReading ?? undefined) : undefined,
    );
  }, [examGenerated, examDeck, config, hasReadingChecked, cachedReading]);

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
    setExamDeck(null);
    setGenError(null);
    setGenWarning(null);
  };

  const updateTitleForSelection = (nextDecks: Deck[]) => {
    if (titleCustomized) return;
    if (nextDecks.length === 1) {
      setTitle(`Phiếu bài tập Tiếng Hàn – ${nextDecks[0].name}`);
    } else if (nextDecks.length > 1) {
      setTitle(`Phiếu bài tập tích hợp (${nextDecks.length} bộ từ)`);
    } else {
      setTitle('Phiếu bài tập Tiếng Hàn');
    }
  };

  const handleToggleDeckId = (deckId: string) => {
    setSelectedDeckIds((prev) => {
      const next = prev.includes(deckId)
        ? prev.filter((id) => id !== deckId)
        : [...prev, deckId];
      const nextSet = new Set(next);
      updateTitleForSelection(unlockedDecks.filter((d) => nextSet.has(d.id)));
      return next;
    });
    setCustomWordIds(null);
    setShowWordPicker(false);
    setExamGenerated(false);
    setGenError(null);
    setGenWarning(null);
  };

  const handleSelectAllUnlocked = () => {
    const nextIds = unlockedDecks.map((d) => d.id);
    setSelectedDeckIds(nextIds);
    updateTitleForSelection(unlockedDecks);
    setCustomWordIds(null);
    setShowWordPicker(false);
    setExamGenerated(false);
    setGenError(null);
    setGenWarning(null);
  };

  const handleClearSelection = () => {
    setSelectedDeckIds([]);
    updateTitleForSelection([]);
    setCustomWordIds(null);
    setShowWordPicker(false);
    setExamGenerated(false);
    setGenError(null);
    setGenWarning(null);
  };

  const toggleWordId = (wordId: string) => {
    if (!singleSelectedDeck) return;
    const allIds = singleSelectedDeck.words.map((w) => w.id);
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

      const nextSeed = randomSeed();
      const nextTitle = titleCustomized
        ? title
        : `Phiếu bài tập Tiếng Hàn – ${finalDeck.name}`;
      const nextReading = hasReadingChecked && reading ? reading : undefined;
      const nextReadingKey = nextReading ? `ws-reading:${deckId}` : undefined;
      const nextConfig: WorksheetConfig = {
        deckId: finalDeck.id,
        title: nextTitle,
        sections,
        direction,
        seed: nextSeed,
        answerKey,
        readingKey: nextReadingKey,
      };
      const built = buildWorksheet(finalDeck.words, nextConfig, nextReading);

      setAllDecks((prev) => [finalDeck, ...prev]);
      setSelectedDeckIds([finalDeck.id]);
      setCustomWordIds(null);
      if (!titleCustomized) {
        setTitle(nextTitle);
      }
      setExamDeck(finalDeck);
      setExamReadingKey(nextReadingKey);
      setCachedReading(reading);
      setSeed(nextSeed);
      setPreviewTab('all');
      if (warnings.length > 0) {
        setGenWarning(warnings.join(' '));
      }
      setExamGenerated(true);

      try {
        const updated = await saveWorksheet({
          id: crypto.randomUUID(),
          title: nextTitle,
          deckName: finalDeck.name,
          config: nextConfig,
          words: finalDeck.words,
          ...(nextReading ? { reading: nextReading } : {}),
          sectionCount: built.length,
          questionCount: countBuiltQuestions(built),
          createdAt: Date.now(),
        });
        setSavedList(updated);
      } catch {
        // ignore history save errors
      }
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
      activeSelectedDecks.length === 0 ||
      mergedSelectedWords.length === 0
    ) {
      return;
    }
    setGenerating(true);
    setGenError(null);
    setGenWarning(null);

    try {
      const warnings: string[] = [];
      const hasCloze = sections.some((s) => s.type === 'cloze');
      const pictureSection = sections.find((s) => s.type === 'picture-write');

      let preparedWords = mergedSelectedWords;
      try {
        const prep = await prepareWordsForExam(mergedSelectedWords, {
          needCloze: hasCloze,
          maxImages: pictureSection?.count,
          onProgress: (text) => setStatusText(text),
        });
        preparedWords = prep.words;
        if (prep.stoppedByQuota) {
          warnings.push(
            'Hết lượt tạo tranh hôm nay, một số câu tranh có thể bị thiếu.',
          );
        }
      } catch (prepErr) {
        if (
          !(prepErr instanceof AiClientError && prepErr.code === 'cancelled')
        ) {
          warnings.push(
            prepErr instanceof AiClientError
              ? `Chưa bổ sung đủ dữ liệu (${prepErr.message}).`
              : 'Chưa bổ sung đủ câu điền từ / tranh minh hoạ.',
          );
        }
      }

      const mergedId = crypto.randomUUID();
      const mergedKey = `ws-merged:${mergedId}`;
      await db.kv.put({ key: mergedKey, value: preparedWords });

      let reading: ReadingResult | null = null;
      let readingKeyForExam: string | undefined;

      if (hasReadingChecked) {
        const singleId =
          activeSelectedDecks.length === 1 ? activeSelectedDecks[0].id : null;
        const wsKey = singleId
          ? `ws-reading:${singleId}`
          : `ws-reading:${mergedId}`;

        if (singleId) {
          const [wsRow, sharedRow] = await Promise.all([
            db.kv.get(wsKey),
            db.kv.get(`reading:${singleId}`),
          ]);
          if (wsRow && isReadingResult(wsRow.value)) {
            reading = wsRow.value;
          } else if (sharedRow && isReadingResult(sharedRow.value)) {
            reading = sharedRow.value;
            await db.kv.put({ key: wsKey, value: reading });
          }
        }

        if (!reading) {
          setStatusText('Đang soạn bài đọc hiểu...');
          try {
            const level = inferDecksLevel(activeSelectedDecks);
            reading = await aiReading(
              preparedWords.slice(0, 16).map((w) => w.korean),
              level,
            );
            await db.kv.put({ key: wsKey, value: reading });
            if (singleId) {
              await db.kv.put({ key: `reading:${singleId}`, value: reading });
            }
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
          readingKeyForExam = wsKey;
        }
      }

      const deckDisplayName =
        activeSelectedDecks.length === 1
          ? activeSelectedDecks[0].name
          : `Tích hợp ${activeSelectedDecks.length} bộ từ`;

      const snapshotDeck: Deck = {
        id: mergedKey,
        name: deckDisplayName,
        source: 'upload',
        words: preparedWords,
        createdAt: Date.now(),
      };

      // Refresh uploaded decks in state so newly enriched/imaged fields are reflected
      try {
        const uploaded = await db.decks.toArray();
        setAllDecks([
          ...uploaded.filter((d) => d.source === 'upload'),
          ...BUILTIN_DECKS,
        ]);
      } catch {
        // ignore refresh failure
      }

      const nextSeed = randomSeed();
      const nextReading = hasReadingChecked && reading ? reading : undefined;
      const nextConfig: WorksheetConfig = {
        deckId: snapshotDeck.id,
        title,
        sections,
        direction,
        seed: nextSeed,
        answerKey,
        readingKey: nextReading ? readingKeyForExam : undefined,
      };
      const built = buildWorksheet(preparedWords, nextConfig, nextReading);

      setExamDeck(snapshotDeck);
      setExamReadingKey(readingKeyForExam);
      setCachedReading(reading);
      setSeed(nextSeed);
      setPreviewTab('all');
      if (warnings.length > 0) {
        setGenWarning(warnings.join(' '));
      }
      setExamGenerated(true);

      try {
        const updated = await saveWorksheet({
          id: crypto.randomUUID(),
          title,
          deckName: deckDisplayName,
          config: nextConfig,
          words: preparedWords,
          ...(nextReading ? { reading: nextReading } : {}),
          sectionCount: built.length,
          questionCount: countBuiltQuestions(built),
          createdAt: Date.now(),
        });
        setSavedList(updated);
      } catch {
        // ignore history save errors
      }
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

  const handleOpenSavedPreview = (entry: SavedWorksheet) => {
    const mergedKey = `ws-merged:${entry.id}`;
    const readingKey = entry.reading ? `ws-reading:${entry.id}` : undefined;
    void prepareSavedWorksheetForPrint(entry).catch(() => undefined);

    setTitle(entry.title);
    setTitleCustomized(true);
    setSections(entry.config.sections);
    setDirection(entry.config.direction);
    setSeed(entry.config.seed);
    setAnswerKey(entry.config.answerKey);
    setExamDeck({
      id: mergedKey,
      name: entry.deckName,
      source: 'upload',
      words: entry.words,
      createdAt: entry.createdAt,
    });
    setExamReadingKey(readingKey);
    setCachedReading(entry.reading ?? null);
    setStructureLocked(true);
    setExamGenerated(true);
    setPreviewTab('all');
    setGenError(null);
    setGenWarning(null);
    setPageTab('create');
  };

  const handleOpenSavedFull = async (entry: SavedWorksheet) => {
    const url = await prepareSavedWorksheetForPrint(entry);
    router.push(`${url}&preview=1`);
  };

  const handlePrintSaved = async (entry: SavedWorksheet) => {
    const url = await prepareSavedWorksheetForPrint(entry);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      router.push(url);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    const next = await deleteSavedWorksheet(id);
    setSavedList(next);
  };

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

        {pageTab === 'create' && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              disabled={!canPrint}
              onClick={() => setSeed(randomSeed())}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500 sm:w-auto"
            >
              <span>🎲 Trộn đề</span>
            </button>

            {canPrint ? (
              <Link
                href={printHref}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:w-auto"
              >
                <span>🖨️ In / Lưu PDF</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-2xl bg-slate-300 px-5 py-2.5 text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-500 sm:w-auto"
              >
                <span>🖨️ In / Lưu PDF</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2-tab switcher */}
      <div className="inline-flex w-full rounded-2xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:w-auto">
        <button
          type="button"
          onClick={() => setPageTab('create')}
          className={`flex-1 rounded-xl px-4 py-2 text-sm font-bold transition sm:flex-initial ${
            pageTab === 'create'
              ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          ✨ Tạo đề mới
        </button>
        <button
          type="button"
          onClick={() => setPageTab('saved')}
          className={`flex-1 rounded-xl px-4 py-2 text-sm font-bold transition sm:flex-initial ${
            pageTab === 'saved'
              ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          📚 Đề đã tạo ({savedList.length})
        </button>
      </div>

      {pageTab === 'saved' ? (
        savedList.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-3xl dark:bg-indigo-500/15">
              📚
            </div>
            <p className="max-w-md text-sm font-semibold text-slate-700 dark:text-slate-200">
              Chưa có đề nào được lưu. Khi bạn tạo đề mới, hệ thống sẽ tự động lưu lại tại đây.
            </p>
            <button
              type="button"
              onClick={() => setPageTab('create')}
              className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <span>✨ Tạo đề đầu tiên</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {savedList.map((entry) => (
              <article
                key={entry.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40"
              >
                <div className="space-y-2.5">
                  <h2 className="break-words text-base font-extrabold leading-snug text-slate-900 dark:text-white">
                    {entry.title}
                  </h2>
                  <p className="break-words text-xs font-medium text-slate-500 dark:text-slate-400">
                    {entry.deckName} · {formatSavedDate(entry.createdAt)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {entry.sectionCount} phần
                    </span>
                    <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {entry.questionCount} câu
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Mã đề #{entry.config.seed}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleOpenSavedPreview(entry)}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                  >
                    👁️ Mở xem trước
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleOpenSavedFull(entry);
                    }}
                    className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-200"
                  >
                    🔍 Xem full đề
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handlePrintSaved(entry);
                    }}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    🖨️ In / Lưu PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDeleteSaved(entry.id);
                    }}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    🗑️ Xoá
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Left: Controls */}
        <div className="min-w-0 space-y-5">
          {/* Step 1: Structure & Lock */}
          <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              1. Chọn cấu trúc đề (Dạng bài, số câu, chiều hỏi)
            </h2>

            <ExercisePicker
              value={sections}
              onChange={setSections}
              words={mergedSelectedWords}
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
                    📂 Chọn bộ từ đã mở khoá (Tạo đề tích hợp)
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
                    {unlockedDecks.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                          Bạn chưa có bộ từ nào được mở khoá
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Vượt qua bài kiểm tra ≥ 80% trên lộ trình học, tải lên bộ
                          từ riêng hoặc dùng tab tự động sinh bộ từ mới.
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
                            onClick={() => setSourceTab('ai')}
                            className="rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300"
                          >
                            ✨ Tự động sinh bộ từ mới
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Search + quick actions */}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="search"
                              value={deckSearch}
                              disabled={generating}
                              onChange={(e) => setDeckSearch(e.target.value)}
                              placeholder="Tìm kiếm bộ từ đã mở khoá..."
                              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={generating}
                              onClick={handleSelectAllUnlocked}
                              className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                            >
                              Chọn tất cả đã mở khoá
                            </button>
                            <button
                              type="button"
                              disabled={generating || selectedDeckIds.length === 0}
                              onClick={handleClearSelection}
                              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              Bỏ chọn
                            </button>
                          </div>

                          {/* Level filter pills */}
                          <div className="flex gap-1 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                            {DECK_FILTER_OPTIONS.map((f) => {
                              const active = deckFilter === f.key;
                              return (
                                <button
                                  key={f.key}
                                  type="button"
                                  disabled={generating}
                                  onClick={() => setDeckFilter(f.key)}
                                  className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                                    active
                                      ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {f.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Multi-deck checklist */}
                        <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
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
                                      disabled={generating}
                                      onChange={() =>
                                        handleToggleDeckId(deck.id)
                                      }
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

                        {/* Live summary + optional word picker when 1 deck selected */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Đã chọn{' '}
                            <strong className="text-indigo-700 dark:text-indigo-300">
                              {activeSelectedDecks.length} bộ từ
                            </strong>{' '}
                            ·{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {mergedSelectedWords.length} từ vựng
                            </strong>
                          </span>
                          {singleSelectedDeck && (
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
                          )}
                        </div>

                        {showWordPicker && singleSelectedDeck && (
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
                              {singleSelectedDeck.words.map((w) => {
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
                          disabled={
                            generating ||
                            activeSelectedDecks.length === 0 ||
                            mergedSelectedWords.length === 0
                          }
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
                            <span>✨ Tạo đề từ các bộ từ đã chọn</span>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right: Live A4 Preview */}
        <section className="min-w-0 overflow-hidden rounded-3xl border border-slate-200/90 bg-slate-100/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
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
              <div className="flex w-full flex-wrap items-center justify-between gap-2 pt-1">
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

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSeed(randomSeed())}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    🎲 Trộn đề
                  </button>
                  <Link
                    href={`${printHref}&preview=1`}
                    className="rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-200"
                  >
                    🔍 Xem full đề
                  </Link>
                  <Link
                    href={printHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    🖨️ In / Lưu PDF
                  </Link>
                </div>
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
            <div className="w-full max-h-[78vh] overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-200/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/60 sm:p-3">
              {previewTab === 'answer' && builtSections.length > 0 ? (
                <article className="mx-auto rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-lg sm:p-6">
                  <AnswerKey
                    title={title}
                    sections={builtSections}
                    seed={seed}
                  />
                </article>
              ) : (
                <ScaledA4Preview
                  title={title}
                  deckName={examDeck?.name}
                  sections={builtSections}
                  seed={seed}
                  answerKey={answerKey}
                />
              )}
            </div>
          )}
        </section>
      </div>
      )}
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
