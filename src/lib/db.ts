import Dexie, { type Table } from 'dexie';
import type { CardState, DayLog, Deck, Settings, UnitProgress } from './types';

export type KVEntry = {
  key: string;
  value: unknown;
};

class TopikDB extends Dexie {
  decks!: Table<Deck, string>;
  cards!: Table<CardState, string>;
  progress!: Table<UnitProgress, string>;
  days!: Table<DayLog, string>;
  kv!: Table<KVEntry, string>;

  constructor() {
    super('topik');
    this.version(1).stores({
      decks: 'id',
      cards: 'wordId, due',
      progress: 'unitId',
      days: 'date',
      kv: 'key',
    });
  }
}

export const db = new TopikDB();

export const DEFAULT_SETTINGS: Settings = {
  dailyGoal: 10,
  autoDailyGoal: true,
  theme: 'light',
  fontScale: 1,
  showRomanization: true,
  unlockAll: false,
  unlockedLevels: [],
};

const SETTINGS_KEY = 'settings';

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get(SETTINGS_KEY);
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { ...DEFAULT_SETTINGS, unlockedLevels: [] };
  }
  const saved = row.value as Partial<Settings>;
  const autoDailyGoal =
    typeof saved.autoDailyGoal === 'boolean' ? saved.autoDailyGoal : true;
  const unlockedLevels = Array.isArray(saved.unlockedLevels)
    ? saved.unlockedLevels.filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      )
    : [];
  return { ...DEFAULT_SETTINGS, ...saved, autoDailyGoal, unlockedLevels };
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  const current = await getSettings();
  await db.kv.put({ key: SETTINGS_KEY, value: { ...current, ...s } });
}
