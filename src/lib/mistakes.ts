import { db } from './db';
import { addDays, localDate } from './srs';

export type MistakeEntry = {
  wordId: string;
  date: string;
};

const MISTAKES_KEY = 'mistakes';
const RETENTION_DAYS = 14;

function parseEntries(raw: unknown): MistakeEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is MistakeEntry =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as MistakeEntry).wordId === 'string' &&
      typeof (item as MistakeEntry).date === 'string',
  );
}

function pruneOld(entries: MistakeEntry[], today: string): MistakeEntry[] {
  const cutoff = addDays(today, -RETENTION_DAYS);
  return entries.filter((entry) => entry.date >= cutoff);
}

export async function recordMistake(
  wordId: string,
  date?: string,
): Promise<void> {
  const targetDate = date ?? localDate();
  await db.transaction('rw', db.kv, async () => {
    const row = await db.kv.get(MISTAKES_KEY);
    const existing = pruneOld(parseEntries(row?.value), targetDate);
    const filtered = existing.filter((entry) => entry.wordId !== wordId);
    filtered.push({ wordId, date: targetDate });
    await db.kv.put({ key: MISTAKES_KEY, value: filtered });
  });
}

export async function getRecentMistakeIds(today?: string): Promise<string[]> {
  const targetDate = today ?? localDate();
  const row = await db.kv.get(MISTAKES_KEY);
  const recent = pruneOld(parseEntries(row?.value), targetDate);
  return Array.from(new Set(recent.map((entry) => entry.wordId)));
}
