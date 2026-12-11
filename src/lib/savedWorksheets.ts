import { db } from './db';
import type { ReadingResult, Word } from './types';
import { encodeConfig, type WorksheetConfig } from './worksheet';

export const SAVED_WORKSHEETS_KEY = 'savedWorksheets';
export const MAX_SAVED_WORKSHEETS = 50;

export type SavedWorksheet = {
  id: string;
  title: string;
  deckName: string;
  config: WorksheetConfig;
  words: Word[];
  reading?: ReadingResult;
  sectionCount: number;
  questionCount: number;
  createdAt: number;
};

export async function listSavedWorksheets(): Promise<SavedWorksheet[]> {
  const row = await db.kv.get(SAVED_WORKSHEETS_KEY);
  if (!row || !Array.isArray(row.value)) {
    return [];
  }
  return row.value as SavedWorksheet[];
}

export async function saveWorksheet(
  entry: SavedWorksheet,
): Promise<SavedWorksheet[]> {
  const current = await listSavedWorksheets();
  const next = [entry, ...current.filter((item) => item.id !== entry.id)].slice(
    0,
    MAX_SAVED_WORKSHEETS,
  );
  await db.kv.put({ key: SAVED_WORKSHEETS_KEY, value: next });
  return next;
}

export async function deleteSavedWorksheet(
  id: string,
): Promise<SavedWorksheet[]> {
  const current = await listSavedWorksheets();
  const next = current.filter((item) => item.id !== id);
  await db.kv.put({ key: SAVED_WORKSHEETS_KEY, value: next });
  return next;
}

export async function prepareSavedWorksheetForPrint(
  entry: SavedWorksheet,
): Promise<string> {
  const mergedKey = `ws-merged:${entry.id}`;
  const readingKey = entry.reading ? `ws-reading:${entry.id}` : undefined;

  const writes = [db.kv.put({ key: mergedKey, value: entry.words })];
  if (entry.reading && readingKey) {
    writes.push(db.kv.put({ key: readingKey, value: entry.reading }));
  }
  await Promise.all(writes);

  const printConfig: WorksheetConfig = {
    ...entry.config,
    deckId: mergedKey,
    readingKey,
  };
  delete printConfig.wordIds;

  return `/worksheet/print?c=${encodeConfig(printConfig)}`;
}
