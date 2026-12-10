import { db } from './db';
import { addDays, localDate } from './srs';
import type { DayLog } from './types';

export function computeStreak(days: DayLog[], today: string): number {
  const active = new Set(
    days.filter((d) => d.reviews + d.newWords > 0).map((d) => d.date),
  );

  const yesterday = addDays(today, -1);
  let cursor = active.has(today) ? today : active.has(yesterday) ? yesterday : null;
  if (!cursor) {
    return 0;
  }

  let streak = 0;
  while (active.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export async function logActivity(kind: 'review' | 'new', date?: string): Promise<void> {
  const targetDate = date ?? localDate();
  await db.transaction('rw', db.days, async () => {
    const existing = await db.days.get(targetDate);
    const next: DayLog = existing
      ? { ...existing }
      : { date: targetDate, reviews: 0, newWords: 0 };

    if (kind === 'review') {
      next.reviews += 1;
    } else {
      next.newWords += 1;
    }

    await db.days.put(next);
  });
}
