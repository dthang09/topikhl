'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { WorksheetSheet } from '@/components/worksheet/WorksheetSection';
import { getDeckAsync } from '@/data/roadmap';
import { db } from '@/lib/db';
import type { Deck, ReadingResult, Word } from '@/lib/types';
import { hydrateWords } from '@/lib/wordMedia';
import { buildWorksheet, decodeConfig } from '@/lib/worksheet';

function isReadingResult(val: unknown): val is ReadingResult {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.passage === 'string' && Array.isArray(obj.questions);
}

function waitForImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();

  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          const finish = () => {
            if (typeof img.decode === 'function') {
              void img.decode().catch(() => undefined).finally(resolve);
            } else {
              resolve();
            }
          };

          if (img.complete) {
            finish();
            return;
          }

          const onDone = () => {
            img.removeEventListener('load', onDone);
            img.removeEventListener('error', onDone);
            finish();
          };
          img.addEventListener('load', onDone);
          img.addEventListener('error', onDone);
        }),
    ),
  ).then(() => undefined);
}

function WorksheetPrintContent() {
  const searchParams = useSearchParams();
  const encoded = searchParams.get('c') ?? '';
  const isPreviewOnly = searchParams.get('preview') === '1';

  const config = useMemo(() => decodeConfig(encoded), [encoded]);

  const [deck, setDeck] = useState<Deck | null>(null);
  const [reading, setReading] = useState<ReadingResult | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [fitToScreen, setFitToScreen] = useState(true);
  const [scale, setScale] = useState(1);
  const [innerHeight, setInnerHeight] = useState<number | null>(null);

  const outerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const printedRef = useRef(false);

  useEffect(() => {
    let active = true;
    printedRef.current = false;

    if (!config) {
      setLoading(false);
      return;
    }

    async function load() {
      if (!config) return;
      setLoading(true);
      setNotFound(false);

      try {
        let loadedDeck: Deck | undefined;
        if (config.deckId.startsWith('ws-merged:')) {
          const row = await db.kv.get(config.deckId);
          if (row && Array.isArray(row.value)) {
            const words = await hydrateWords(row.value as Word[]);
            loadedDeck = {
              id: config.deckId,
              name: config.title,
              source: 'upload',
              words,
              createdAt: 0,
            };
          }
        } else {
          const rawDeck = await getDeckAsync(config.deckId);
          if (rawDeck) {
            const hydratedWords = await hydrateWords(rawDeck.words);
            loadedDeck = { ...rawDeck, words: hydratedWords };
          }
        }
        if (!active) return;

        if (!loadedDeck) {
          setDeck(null);
          setNotFound(true);
          return;
        }

        let loadedReading: ReadingResult | undefined;
        if (config.readingKey) {
          const row = await db.kv.get(config.readingKey);
          if (row && isReadingResult(row.value)) {
            loadedReading = row.value;
          }
        }

        if (!active) return;
        setDeck(loadedDeck);
        setReading(loadedReading);
      } catch {
        if (active) {
          setDeck(null);
          setNotFound(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [config]);

  const builtSections = useMemo(() => {
    if (!config || !deck) return [];
    return buildWorksheet(deck.words, config, reading);
  }, [config, deck, reading]);

  // Fit 210mm (794px) A4 sheet cleanly inside narrow mobile screens without horizontal clipping.
  useEffect(() => {
    const outer = outerRef.current;
    const inner = sheetRef.current;
    if (!outer || !inner) return;

    const A4_PX = 794;
    const update = () => {
      const avail = Math.max(0, outer.clientWidth - 16);
      if (avail > 0) {
        setScale(Math.min(1, avail / A4_PX));
      }
      setInnerHeight(inner.scrollHeight);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [loading, builtSections, fitToScreen]);

  // Wait for all images to finish loading & decoding, then invoke window.print() once.
  useEffect(() => {
    if (
      isPreviewOnly ||
      loading ||
      !config ||
      !deck ||
      builtSections.length === 0 ||
      printedRef.current
    ) {
      return;
    }
    const container = sheetRef.current;
    if (!container) return;

    let cancelled = false;
    void waitForImages(container).then(() => {
      if (cancelled || printedRef.current) return;
      printedRef.current = true;
      window.print();
    });

    return () => {
      cancelled = true;
    };
  }, [isPreviewOnly, loading, config, deck, builtSections]);

  if (!config) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 text-center text-slate-900">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-extrabold">
            Liên kết phiếu bài tập không hợp lệ
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Cấu hình phiếu bị thiếu hoặc đã hỏng. Vui lòng quay lại trình tạo phiếu để tạo lại.
          </p>
          <Link
            href="/worksheet"
            className="mt-5 inline-flex items-center rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
          >
            ← Quay lại trình tạo phiếu
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm font-medium text-slate-600">
        Đang chuẩn bị phiếu A4 để in...
      </div>
    );
  }

  if (notFound || !deck) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 text-center text-slate-900">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-extrabold">Không tìm thấy bộ từ</h1>
          <p className="mt-2 text-sm text-slate-600">
            Bộ từ dùng để tạo phiếu này không còn trên thiết bị.
          </p>
          <Link
            href="/worksheet"
            className="mt-5 inline-flex items-center rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
          >
            ← Quay lại chỉnh sửa
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-10 text-slate-900 print:min-h-0 print:bg-white print:pb-0">
      {/* Top toolbar — hidden when printing */}
      <div className="sticky top-0 z-20 mb-4 border-b border-slate-200 bg-white/95 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shadow-xs backdrop-blur-md print:hidden sm:mb-6 sm:px-4 sm:py-3">
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
          <Link
            href={
              config.deckId.startsWith('ws-merged:')
                ? '/worksheet'
                : `/worksheet?deckId=${encodeURIComponent(config.deckId)}`
            }
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:px-4 sm:text-sm"
          >
            ← Quay lại
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {scale < 0.98 && (
              <button
                type="button"
                onClick={() => setFitToScreen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                {fitToScreen ? '🔍 Phóng to 100%' : '📐 Vừa màn hình'}
              </button>
            )}
            <span className="hidden text-xs text-slate-500 md:inline">
              Chọn &ldquo;Lưu dưới dạng PDF&rdquo; và khổ giấy A4 trong hộp thoại in
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 sm:px-4 sm:text-sm"
            >
              🖨️ In / Lưu PDF
            </button>
          </div>
        </div>
      </div>

      {/* Printable A4 sheet */}
      <div
        ref={outerRef}
        className={`w-full px-2 print:overflow-visible print:px-0 ${
          fitToScreen ? 'overflow-hidden' : 'overflow-x-auto'
        }`}
      >
        <div
          className="print-reset-scale mx-auto overflow-hidden"
          style={
            fitToScreen && scale < 1
              ? {
                  width: Math.round(794 * scale),
                  height: innerHeight ? Math.ceil(innerHeight * scale) : undefined,
                }
              : undefined
          }
        >
          <div
            ref={sheetRef}
            className="print-reset-scale"
            style={
              fitToScreen && scale < 1
                ? {
                    width: 794,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                  }
                : undefined
            }
          >
            <WorksheetSheet
              title={config.title}
              deckName={deck.name}
              sections={builtSections}
              seed={config.seed}
              answerKey={config.answerKey}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WorksheetPrintPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">
          Đang tải trang in...
        </div>
      }
    >
      <WorksheetPrintContent />
    </Suspense>
  );
}
