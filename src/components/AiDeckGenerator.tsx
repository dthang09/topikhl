'use client';

import { useState } from 'react';
import { BUILTIN_DECKS } from '@/data/roadmap';
import {
  AiClientError,
  aiGenerateVocab,
  aiReading,
  generateDeckImages,
} from '@/lib/aiClient';
import { db } from '@/lib/db';
import { localDate } from '@/lib/srs';
import type { Deck, ReadingResult } from '@/lib/types';

const LEVEL_OPTIONS: { value: 1 | 2 | 3 | 4 | 5 | 6; label: string }[] = [
  { value: 1, label: 'TOPIK 1 (Sơ cấp 1)' },
  { value: 2, label: 'TOPIK 2 (Sơ cấp 2)' },
  { value: 3, label: 'TOPIK 3 (Trung cấp 1)' },
  { value: 4, label: 'TOPIK 4 (Trung cấp 2)' },
  { value: 5, label: 'TOPIK 5 (Cao cấp 1)' },
  { value: 6, label: 'TOPIK 6 (Cao cấp 2)' },
];

const COUNT_OPTIONS = [8, 12, 15, 20] as const;

export function AiDeckGenerator({
  onDeckCreated,
  compact = false,
}: {
  onDeckCreated: (deck: Deck, reading?: ReadingResult | null) => void;
  compact?: boolean;
}) {
  const [level, setLevel] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [count, setCount] = useState<number>(12);
  const [topic, setTopic] = useState('');
  const [avoidLearned, setAvoidLearned] = useState(true);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setWarning(null);
    setStatusText('Đang sinh bộ từ mới bằng AI...');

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

      const trimmedTopic = topic.trim();
      const generated = await aiGenerateVocab({
        level,
        count,
        ...(trimmedTopic ? { topic: trimmedTopic } : {}),
        ...(exclude ? { exclude } : {}),
      });

      const deckId = crypto.randomUUID();
      const deck: Deck = {
        id: deckId,
        name: `AI · TOPIK ${level}${trimmedTopic ? ` · ${trimmedTopic}` : ' · Ngẫu nhiên'} (${localDate()})`,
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

      if (includeMedia) {
        setStatusText(`Đang vẽ tranh 0/${deck.words.length}...`);
        try {
          const imgRes = await generateDeckImages(deckId, (done, total) => {
            setStatusText(`Đang vẽ tranh ${done}/${total}...`);
          });
          if (imgRes.stoppedByQuota) {
            warnings.push('Hết lượt AI vẽ tranh hôm nay, một số từ chưa có hình.');
          }
        } catch (imgErr) {
          if (!(imgErr instanceof AiClientError && imgErr.code === 'cancelled')) {
            warnings.push('Không tạo được đầy đủ tranh minh hoạ.');
          }
        }
        finalDeck = (await db.decks.get(deckId)) ?? deck;

        setStatusText('Đang soạn bài đọc AI...');
        try {
          reading = await aiReading(
            finalDeck.words.slice(0, 20).map((w) => w.korean),
            level,
          );
          await Promise.all([
            db.kv.put({ key: `reading:${deckId}`, value: reading }),
            db.kv.put({ key: `ws-reading:${deckId}`, value: reading }),
          ]);
        } catch (readErr) {
          if (!(readErr instanceof AiClientError && readErr.code === 'cancelled')) {
            warnings.push(
              readErr instanceof AiClientError
                ? `Chưa soạn được bài đọc AI (${readErr.message}).`
                : 'Chưa soạn được bài đọc AI.',
            );
          }
        }
      }

      if (warnings.length > 0) {
        setWarning(warnings.join(' '));
      }
      onDeckCreated(finalDeck, reading);
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setError(err.message);
        }
      } else {
        setError('AI đang lỗi, thử lại sau');
      }
    } finally {
      setLoading(false);
      setStatusText('');
    }
  };

  return (
    <div
      className={`rounded-2xl border border-indigo-200/80 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-500/10 ${
        compact ? 'space-y-3 p-3.5' : 'space-y-4 p-4 sm:p-5'
      }`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="ai-vocab-level"
            className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Cấp độ
          </label>
          <select
            id="ai-vocab-level"
            value={level}
            disabled={loading}
            onChange={(e) =>
              setLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6)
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
            Số lượng từ
          </span>
          <div className="grid grid-cols-4 gap-1.5">
            {COUNT_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={loading}
                onClick={() => setCount(n)}
                className={`rounded-xl border py-2 text-xs font-bold transition disabled:opacity-60 ${
                  count === n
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
          htmlFor="ai-vocab-topic"
          className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Chủ đề (tuỳ chọn)
        </label>
        <input
          id="ai-vocab-topic"
          type="text"
          maxLength={60}
          disabled={loading}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Để trống để AI chọn ngẫu nhiên (vd: Quán cà phê, Công việc...)"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
      </div>

      <div className="space-y-2">
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={avoidLearned}
            disabled={loading}
            onChange={(e) => setAvoidLearned(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Tránh các từ đã học</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={includeMedia}
            disabled={loading}
            onChange={(e) => setIncludeMedia(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Tự động tạo tranh màu &amp; bài đọc để đủ mọi dạng bài</span>
        </label>
      </div>

      {warning && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
          {warning}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={() => {
          void handleGenerate();
        }}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
      >
        {loading ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
            />
            <span>{statusText || 'Đang sinh bộ từ mới bằng AI...'}</span>
          </>
        ) : (
          <span>✨ AI sinh bộ từ mới</span>
        )}
      </button>
    </div>
  );
}
