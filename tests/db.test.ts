import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, getSettings, saveSettings } from '@/lib/db';

describe('TopikDB settings', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('returns default settings when nothing is saved', async () => {
    const settings = await getSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('saves partial settings and preserves other defaults', async () => {
    await saveSettings({ theme: 'dark', dailyGoal: 20 });
    const settings = await getSettings();
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
      dailyGoal: 20,
    });
  });

  it('merges subsequent partial updates with previously saved settings', async () => {
    await saveSettings({ theme: 'dark' });
    await saveSettings({ showRomanization: false });
    const settings = await getSettings();
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
      showRomanization: false,
    });
  });

  it('normalizes missing unlockedLevels and autoDailyGoal from legacy saved settings', async () => {
    await db.kv.put({
      key: 'settings',
      value: { dailyGoal: 15, theme: 'dark', fontScale: 1, showRomanization: true, unlockAll: false },
    });
    const settings = await getSettings();
    expect(settings.unlockedLevels).toEqual([]);
    expect(settings.autoDailyGoal).toBe(true);
  });
});
