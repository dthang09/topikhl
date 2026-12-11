import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { savePassword, getSavedPassword } from '@/lib/aiClient';
import { buildBackupData, exportBackup, importBackup } from '@/lib/backup';
import { db, DEFAULT_SETTINGS, getSettings, saveSettings } from '@/lib/db';
import type { CardState, DayLog, Deck, UnitProgress } from '@/lib/types';

function makeJsonFile(content: string, name = 'backup.json'): File {
  return new File([content], name, { type: 'application/json' });
}

describe('backup export/import', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('exports uploaded decks, cards, progress, days, and settings, excludes builtin decks, and restores cleanly after clearing DB', async () => {
    const uploadedDeck: Deck = {
      id: 'upload-1',
      name: 'Bộ từ cá nhân',
      source: 'upload',
      createdAt: 1700000000000,
      words: [
        {
          id: 'u1-w1',
          korean: '사과',
          meaning: 'quả táo',
          romanization: 'sagwa',
        },
      ],
    };
    const builtinDeck: Deck = {
      id: 'level-1-unit-1',
      name: 'Bài có sẵn',
      source: 'builtin',
      createdAt: 1700000000001,
      words: [
        {
          id: 'l1-w1',
          korean: '물',
          meaning: 'nước',
        },
      ],
    };
    const card: CardState = {
      wordId: 'u1-w1',
      ease: 2.65,
      interval: 4,
      reps: 2,
      due: '2026-12-14',
      starred: true,
    };
    const progress: UnitProgress = {
      unitId: 'hangul-1',
      learned: true,
      bestScore: 95,
    };
    const day: DayLog = {
      date: '2026-12-10',
      reviews: 12,
      newWords: 5,
    };

    await db.decks.bulkPut([uploadedDeck, builtinDeck]);
    await db.cards.put(card);
    await db.progress.put(progress);
    await db.days.put(day);
    await saveSettings({
      dailyGoal: 20,
      autoDailyGoal: false,
      theme: 'dark',
      fontScale: 1.2,
      showRomanization: false,
      unlockAll: true,
      unlockedLevels: [1],
    });

    const blob = await exportBackup();
    expect(blob.type).toBe('application/json');
    const jsonText = await blob.text();
    const parsed = JSON.parse(jsonText);

    expect(parsed.version).toBe(1);
    expect(typeof parsed.exportedAt).toBe('string');
    expect(parsed.decks).toEqual([uploadedDeck]);
    expect(parsed.cards).toEqual([card]);
    expect(parsed.progress).toEqual([progress]);
    expect(parsed.days).toEqual([day]);
    expect(parsed.settings).toEqual({
      dailyGoal: 20,
      autoDailyGoal: false,
      theme: 'dark',
      fontScale: 1.2,
      showRomanization: false,
      unlockAll: true,
      unlockedLevels: [1],
    });

    // Clear entire database
    await db.delete();
    await db.open();
    expect(await db.decks.count()).toBe(0);
    expect(await db.cards.count()).toBe(0);
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);

    // Import from exported JSON
    await importBackup(makeJsonFile(jsonText));

    expect(await db.decks.toArray()).toEqual([uploadedDeck]);
    expect(await db.cards.toArray()).toEqual([card]);
    expect(await db.progress.toArray()).toEqual([progress]);
    expect(await db.days.toArray()).toEqual([day]);
    expect(await getSettings()).toEqual({
      dailyGoal: 20,
      autoDailyGoal: false,
      theme: 'dark',
      fontScale: 1.2,
      showRomanization: false,
      unlockAll: true,
      unlockedLevels: [1],
    });
  });

  it('rejects invalid version, malformed JSON, or invalid structure with Vietnamese error message', async () => {
    await db.progress.put({ unitId: 'hangul-1', learned: true, bestScore: 100 });

    const invalidVersionFile = makeJsonFile(
      JSON.stringify({
        version: 99,
        exportedAt: new Date().toISOString(),
        decks: [],
        cards: [],
        progress: [],
        days: [],
        settings: DEFAULT_SETTINGS,
      }),
    );
    await expect(importBackup(invalidVersionFile)).rejects.toThrow(
      'File sao lưu không hợp lệ',
    );

    const malformedFile = makeJsonFile('{ not valid json');
    await expect(importBackup(malformedFile)).rejects.toThrow(
      'File sao lưu không hợp lệ',
    );

    const missingArraysFile = makeJsonFile(
      JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        decks: 'not-an-array',
        cards: [],
        progress: [],
        days: [],
        settings: DEFAULT_SETTINGS,
      }),
    );
    await expect(importBackup(missingArraysFile)).rejects.toThrow(
      'File sao lưu không hợp lệ',
    );

    const invalidSettingsFile = makeJsonFile(
      JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        decks: [],
        cards: [],
        progress: [],
        days: [],
        settings: null,
      }),
    );
    await expect(importBackup(invalidSettingsFile)).rejects.toThrow(
      'File sao lưu không hợp lệ',
    );

    // Existing DB data remains untouched
    expect(await db.progress.toArray()).toEqual([
      { unitId: 'hangul-1', learned: true, bestScore: 100 },
    ]);
  });

  it('never exports saved password and preserves existing saved password on import', async () => {
    await savePassword('super-secret-password');
    await saveSettings({ dailyGoal: 30 });

    const payload = await buildBackupData();
    const blob = await exportBackup();
    const jsonText = await blob.text();

    expect(jsonText).not.toContain('password');
    expect(jsonText).not.toContain('super-secret-password');
    expect('password' in payload).toBe(false);

    // Change saved password locally, then import backup
    await savePassword('current-device-password');
    await importBackup(makeJsonFile(jsonText));

    expect(await getSavedPassword()).toBe('current-device-password');
    expect((await getSettings()).dailyGoal).toBe(30);
  });
});
