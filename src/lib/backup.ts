import { db, DEFAULT_SETTINGS, getSettings } from './db';
import type { CardState, DayLog, Deck, Settings, UnitProgress } from './types';

export type BackupPayload = {
  version: 1;
  exportedAt: string;
  decks: Deck[];
  cards: CardState[];
  progress: UnitProgress[];
  days: DayLog[];
  settings: Settings;
};

const INVALID_BACKUP_MSG = 'File sao lưu không hợp lệ';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeSettings(raw: Record<string, unknown>): Settings {
  const dailyGoal =
    typeof raw.dailyGoal === 'number' && Number.isFinite(raw.dailyGoal) && raw.dailyGoal > 0
      ? Math.round(raw.dailyGoal)
      : DEFAULT_SETTINGS.dailyGoal;
  const autoDailyGoal =
    typeof raw.autoDailyGoal === 'boolean'
      ? raw.autoDailyGoal
      : (DEFAULT_SETTINGS.autoDailyGoal ?? true);
  const theme = raw.theme === 'dark' || raw.theme === 'light' ? raw.theme : DEFAULT_SETTINGS.theme;
  const fontScale =
    typeof raw.fontScale === 'number' && Number.isFinite(raw.fontScale)
      ? Math.min(1.3, Math.max(0.9, Math.round(raw.fontScale * 100) / 100))
      : DEFAULT_SETTINGS.fontScale;
  const showRomanization =
    typeof raw.showRomanization === 'boolean'
      ? raw.showRomanization
      : DEFAULT_SETTINGS.showRomanization;
  const unlockAll =
    typeof raw.unlockAll === 'boolean' ? raw.unlockAll : DEFAULT_SETTINGS.unlockAll;
  const unlockedLevels = Array.isArray(raw.unlockedLevels)
    ? Array.from(
        new Set(
          raw.unlockedLevels.filter(
            (v): v is number => typeof v === 'number' && Number.isFinite(v),
          ),
        ),
      )
    : [...DEFAULT_SETTINGS.unlockedLevels];

  return {
    dailyGoal,
    autoDailyGoal,
    theme,
    fontScale,
    showRomanization,
    unlockAll,
    unlockedLevels,
  };
}

export async function buildBackupData(): Promise<BackupPayload> {
  const [allDecks, cards, progress, days, settings] = await Promise.all([
    db.decks.toArray(),
    db.cards.toArray(),
    db.progress.toArray(),
    db.days.toArray(),
    getSettings(),
  ]);

  const decks = allDecks.filter((d) => d.source === 'upload');

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    decks,
    cards,
    progress,
    days,
    settings: sanitizeSettings(settings),
  };
}

export async function exportBackup(): Promise<Blob> {
  const payload = await buildBackupData();
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
}

export async function importBackup(file: File): Promise<void> {
  let parsed: unknown;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    throw new Error(INVALID_BACKUP_MSG);
  }

  if (
    !isPlainObject(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.decks) ||
    !Array.isArray(parsed.cards) ||
    !Array.isArray(parsed.progress) ||
    !Array.isArray(parsed.days) ||
    !isPlainObject(parsed.settings)
  ) {
    throw new Error(INVALID_BACKUP_MSG);
  }

  const decks = (parsed.decks as Deck[]).filter((d) => d && d.source === 'upload');
  const cards = parsed.cards as CardState[];
  const progress = parsed.progress as UnitProgress[];
  const days = parsed.days as DayLog[];
  const settings = sanitizeSettings(parsed.settings);

  await db.transaction(
    'rw',
    [db.decks, db.cards, db.progress, db.days, db.kv],
    async () => {
      await db.decks.clear();
      await db.cards.clear();
      await db.progress.clear();
      await db.days.clear();

      if (decks.length > 0) {
        await db.decks.bulkPut(decks);
      }
      if (cards.length > 0) {
        await db.cards.bulkPut(cards);
      }
      if (progress.length > 0) {
        await db.progress.bulkPut(progress);
      }
      if (days.length > 0) {
        await db.days.bulkPut(days);
      }

      // Only overwrite 'settings'; never touch 'password' or other kv keys.
      await db.kv.put({ key: 'settings', value: settings });
    },
  );
}
