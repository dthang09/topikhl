'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ChangeEvent, useMemo, useState } from 'react';
import { AiClientError, aiScanVocab } from '@/lib/aiClient';
import { db } from '@/lib/db';
import {
  type ImportRow,
  parsePasted,
  parseRows,
  readFile,
} from '@/lib/importVocab';
import type { Deck, Word } from '@/lib/types';

type Tab = 'file' | 'scan' | 'paste';

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim();
}

export default function ImportDeckPage() {
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('file');
  const [deckName, setDeckName] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileRows, setFileRows] = useState<ImportRow[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [readingFile, setReadingFile] = useState(false);

  const [scanFileName, setScanFileName] = useState('');
  const [scanRows, setScanRows] = useState<ImportRow[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [pastedText, setPastedText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const pastedRows = useMemo(() => parsePasted(pastedText), [pastedText]);
  const previewRows =
    tab === 'file' ? fileRows : tab === 'scan' ? scanRows : pastedRows;

  const validWords = useMemo(
    () =>
      previewRows
        .map((r) => r.word)
        .filter((w): w is Omit<Word, 'id'> => w !== undefined),
    [previewRows],
  );
  const errorCount = previewRows.length - validWords.length;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setReadingFile(true);
    setFileError(null);
    setSaveError(null);
    setFileName(file.name);

    try {
      const rawRows = await readFile(file);
      const parsed = parseRows(rawRows);
      setFileRows(parsed);
      if (!deckName.trim()) {
        setDeckName(stripExtension(file.name));
      }
    } catch {
      setFileRows([]);
      setFileError(
        'Không thể đọc file này. Vui lòng kiểm tra định dạng .csv, .xlsx hoặc .xls.',
      );
    } finally {
      input.value = '';
      setReadingFile(false);
    }
  };

  const handleScanFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setScanError(null);
    setSaveError(null);
    setScanFileName(file.name);

    if (file.size > 10 * 1024 * 1024) {
      setScanRows([]);
      setScanError('File quá lớn (tối đa 10MB). Vui lòng chọn ảnh hoặc PDF nhỏ hơn.');
      input.value = '';
      return;
    }

    setScanning(true);
    try {
      const words = await aiScanVocab(file);
      setScanRows(words.map((word, i) => ({ line: i + 1, word })));
      if (!deckName.trim()) {
        setDeckName(stripExtension(file.name));
      }
    } catch (err) {
      setScanRows([]);
      if (err instanceof AiClientError) {
        if (err.code !== 'cancelled') {
          setScanError(err.message);
        }
      } else {
        setScanError('Không thể quét từ vựng từ file này. Vui lòng thử lại.');
      }
    } finally {
      input.value = '';
      setScanning(false);
    }
  };

  const handleSave = async () => {
    const trimmedName = deckName.trim();
    if (!trimmedName || validWords.length === 0 || saving) return;

    setSaving(true);
    setSaveError(null);

    try {
      const deckId = crypto.randomUUID();
      const deck: Deck = {
        id: deckId,
        name: trimmedName,
        source: 'upload',
        createdAt: Date.now(),
        words: validWords.map((word, index) => ({
          ...word,
          id: `${deckId}-${index}`,
        })),
      };

      await db.decks.put(deck);
      router.push(`/decks/${encodeURIComponent(deckId)}`);
    } catch {
      setSaveError('Lưu bộ từ thất bại. Vui lòng thử lại.');
      setSaving(false);
    }
  };

  const canSave = validWords.length > 0 && deckName.trim().length > 0 && !saving;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/decks"
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          ← Quay về bộ từ
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Tải lên bộ từ mới
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Nhập từ vựng từ file CSV, Excel, quét ảnh / PDF bằng AI hoặc dán văn
          bản. Các dòng lỗi sẽ được đánh dấu rõ để bạn kiểm tra trước khi lưu.
        </p>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Cách nhập từ vựng"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'file'}
          onClick={() => setTab('file')}
          className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            tab === 'file'
              ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Tải file CSV / Excel
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'scan'}
          onClick={() => setTab('scan')}
          className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            tab === 'scan'
              ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          📷 Quét ảnh / PDF (AI)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'paste'}
          onClick={() => setTab('paste')}
          className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            tab === 'paste'
              ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Dán văn bản
        </button>
      </div>

      {/* Input panel */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {tab === 'file' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Chọn file <code className="font-mono text-xs">.csv</code>,{' '}
                <code className="font-mono text-xs">.xlsx</code> hoặc{' '}
                <code className="font-mono text-xs">.xls</code>
              </p>
              <a
                href="/mau-tu-vung.csv"
                download="mau-tu-vung.csv"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              >
                ⬇ Tải file mẫu (.csv)
              </a>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-indigo-500/60">
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {readingFile
                  ? 'Đang đọc file...'
                  : fileName
                    ? `Đã chọn: ${fileName}`
                    : 'Nhấn để chọn file từ máy tính'}
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cột bắt buộc: Tiếng Hàn (korean) và Nghĩa (meaning). Hỗ trợ thêm
                phiên âm, ví dụ, dịch ví dụ, tiếng Anh.
              </span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => {
                  void handleFileChange(e);
                }}
                className="sr-only"
              />
            </label>

            {fileError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {fileError}
              </div>
            )}
          </div>
        ) : tab === 'scan' ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Tải lên ảnh chụp trang sách, bảng từ vựng hoặc file{' '}
              <code className="font-mono text-xs">.pdf</code> (tối đa 10MB) để
              AI tự động trích xuất từ vựng, nghĩa Việt, phiên âm &amp; câu ví dụ
            </p>

            <label
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition dark:border-slate-700 dark:bg-slate-800/40 ${
                scanning
                  ? 'cursor-wait opacity-75'
                  : 'cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:border-indigo-500/60'
              }`}
            >
              {scanning ? (
                <span className="inline-flex items-center gap-2 text-sm font-bold text-indigo-700 dark:text-indigo-300">
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent dark:border-indigo-300"
                  />
                  <span>✨ AI đang quét từ vựng từ file...</span>
                </span>
              ) : (
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {scanFileName
                    ? `Đã chọn: ${scanFileName}`
                    : 'Nhấn để chọn ảnh (PNG, JPG, WEBP) hoặc PDF'}
                </span>
              )}
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Hỗ trợ tối đa 40 từ mỗi lần quét. Các trường ví dụ, điền từ và
                gợi ý tranh sẽ được AI điền sẵn.
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                disabled={scanning}
                onChange={(e) => {
                  void handleScanFileChange(e);
                }}
                className="sr-only"
              />
            </label>

            {scanError && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                {scanError}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <label
              htmlFor="paste-vocab"
              className="block text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Dán danh sách từ vựng (mỗi dòng một từ)
            </label>
            <textarea
              id="paste-vocab"
              rows={7}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={'사과 - quả táo\n우유\tsữa\n물, nước'}
              className="font-kr w-full rounded-2xl border border-slate-300 bg-slate-50/70 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-white dark:focus:border-indigo-400 dark:focus:bg-slate-800"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ngăn cách tiếng Hàn và nghĩa bằng phím Tab, dấu gạch ngang{' '}
              <code> - </code> hoặc dấu phẩy <code>,</code>.
            </p>
          </div>
        )}
      </div>

      {/* Deck name + Save */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="deck-name"
              className="block text-sm font-bold text-slate-800 dark:text-slate-100"
            >
              Tên bộ từ
            </label>
            <input
              id="deck-name"
              type="text"
              value={deckName}
              onChange={(e) => setDeckName(e.target.value)}
              placeholder="Ví dụ: Từ vựng ẩm thực tuần 1"
              className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-indigo-400"
            />
          </div>

          <button
            type="button"
            disabled={!canSave}
            onClick={() => {
              void handleSave();
            }}
            className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {saving
              ? 'Đang lưu...'
              : `Lưu bộ từ${validWords.length > 0 ? ` (${validWords.length} từ)` : ''}`}
          </button>
        </div>

        {saveError && (
          <p className="mt-3 text-sm font-medium text-rose-600 dark:text-rose-400">
            {saveError}
          </p>
        )}
      </div>

      {/* Live preview table */}
      {previewRows.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Xem trước dữ liệu
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                Hợp lệ: {validWords.length} từ
              </span>
              {errorCount > 0 && (
                <span className="rounded-full bg-rose-50 px-3 py-1 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  Lỗi: {errorCount} dòng (sẽ bỏ qua khi lưu)
                </span>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                    <th className="px-4 py-3">Dòng</th>
                    <th className="px-4 py-3">Tiếng Hàn</th>
                    <th className="px-4 py-3">Nghĩa</th>
                    <th className="px-4 py-3">Phiên âm</th>
                    <th className="px-4 py-3">Ví dụ</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {previewRows.map((row) => {
                    const isValid = Boolean(row.word);
                    return (
                      <tr
                        key={`${row.line}-${row.word?.korean ?? row.error ?? ''}`}
                        className={
                          isValid
                            ? 'bg-emerald-50/50 dark:bg-emerald-500/5'
                            : 'bg-rose-50/80 dark:bg-rose-500/10'
                        }
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {row.line}
                        </td>
                        <td className="font-kr px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                          {row.word?.korean ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                          {row.word?.meaning ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                          {row.word?.romanization ?? '—'}
                        </td>
                        <td className="font-kr max-w-xs truncate px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {row.word?.example ?? '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          {isValid ? (
                            <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              Hợp lệ
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
                              {row.error}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
