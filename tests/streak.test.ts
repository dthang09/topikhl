import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { localDate } from '@/lib/srs';
import { computeStreak, logActivity } from '@/lib/streak';
import type { DayLog } from '@/lib/types';

describe('computeStreak', () => {
  it('returns 0 for empty logs', () => {
    expect(computeStreak([], '2026-12-10')).toBe(0);
  });

  it('counts consecutive days up to yesterday when today is not yet studied', () => {
    const days: DayLog[] = [
      { date: '2026-12-08', reviews: 3, newWords: 0 },
      { date: '2026-12-09', reviews: 0, newWords: 5 },
    ];
    expect(computeStreak(days, '2026-12-10')).toBe(2);
  });

  it('returns 0 when there is a gap of 2 days before today', () => {
    const days: DayLog[] = [
      { date: '2026-12-07', reviews: 2, newWords: 1 },
      { date: '2026-12-08', reviews: 4, newWords: 0 },
    ];
    expect(computeStreak(days, '2026-12-10')).toBe(0);
  });

  it('includes today when today has activity', () => {
    const days: DayLog[] = [
      { date: '2026-12-08', reviews: 1, newWords: 0 },
      { date: '2026-12-09', reviews: 2, newWords: 0 },
      { date: '2026-12-10', reviews: 0, newWords: 1 },
    ];
    expect(computeStreak(days, '2026-12-10')).toBe(3);
  });

  it('ignores days with zero reviews and zero newWords', () => {
    const days: DayLog[] = [
      { date: '2026-12-07', reviews: 5, newWords: 0 },
      { date: '2026-12-08', reviews: 0, newWords: 0 },
      { date: '2026-12-09', reviews: 2, newWords: 0 },
      { date: '2026-12-10', reviews: 0, newWords: 0 },
    ];
    expect(computeStreak(days, '2026-12-10')).toBe(1);
  });
});

describe('logActivity', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('writes and increments reviews and newWords in db.days', async () => {
    await logActivity('review', '2026-12-10');
    await logActivity('review', '2026-12-10');
    await logActivity('new', '2026-12-10');

    const row = await db.days.get('2026-12-10');
    expect(row).toEqual({
      date: '2026-12-10',
      reviews: 2,
      newWords: 1,
    });
  });

  it('defaults to today in local time when date is omitted', async () => {
    const today = localDate();
    await logActivity('new');

    const row = await db.days.get(today);
    expect(row).toEqual({
      date: today,
      reviews: 0,
      newWords: 1,
    });
  });
});
