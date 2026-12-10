import { describe, expect, it } from 'vitest';
import { addDays, localDate, newCard, review } from '@/lib/srs';

describe('date helpers', () => {
  it('formats localDate using local time across midnight without UTC drift', () => {
    expect(localDate(new Date(2026, 11, 10, 23, 30))).toBe('2026-12-10');
    expect(localDate(new Date(2026, 11, 11, 0, 30))).toBe('2026-12-11');
  });

  it('adds and subtracts calendar days cleanly across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
  });
});

describe('SM-2 scheduling', () => {
  it('creates a new card with default SM-2 values', () => {
    expect(newCard('w-1', '2026-12-10')).toEqual({
      wordId: 'w-1',
      ease: 2.5,
      interval: 0,
      reps: 0,
      due: '2026-12-10',
    });
  });

  it('progresses intervals on good grades (0 -> 1 -> 3 -> 8)', () => {
    const c0 = newCard('w-1', '2026-12-10');

    const c1 = review(c0, 'good', '2026-12-10');
    expect(c1).toEqual({
      wordId: 'w-1',
      ease: 2.5,
      interval: 1,
      reps: 1,
      due: '2026-12-11',
    });

    const c2 = review(c1, 'good', '2026-12-11');
    expect(c2).toEqual({
      wordId: 'w-1',
      ease: 2.5,
      interval: 3,
      reps: 2,
      due: '2026-12-14',
    });

    const c3 = review(c2, 'good', '2026-12-14');
    expect(c3).toEqual({
      wordId: 'w-1',
      ease: 2.5,
      interval: 8,
      reps: 3,
      due: '2026-12-22',
    });
  });

  it('resets reps and interval on again and lowers ease without float drift', () => {
    const c = {
      wordId: 'w-1',
      ease: 2.5,
      interval: 8,
      reps: 3,
      due: '2026-12-10',
    };

    const next = review(c, 'again', '2026-12-10');
    expect(next).toEqual({
      wordId: 'w-1',
      ease: 2.3,
      interval: 0,
      reps: 0,
      due: '2026-12-10',
    });
  });

  it('applies hard grade with 1.2x interval (min 1) and enforces 1.3 ease floor', () => {
    const c0 = newCard('w-1', '2026-12-10');
    const c1 = review(c0, 'hard', '2026-12-10');
    expect(c1.reps).toBe(1);
    expect(c1.interval).toBe(1);
    expect(c1.ease).toBe(2.35);
    expect(c1.due).toBe('2026-12-11');

    let floored = { ...c1, interval: 5, ease: 1.4 };
    floored = review(floored, 'hard', '2026-12-11');
    expect(floored.interval).toBe(6);
    expect(floored.ease).toBe(1.3);

    const againFloored = review(floored, 'again', '2026-12-11');
    expect(againFloored.ease).toBe(1.3);
  });

  it('applies easy bonus to interval and increases ease by 0.15', () => {
    const c0 = newCard('w-1', '2026-12-10');
    const c1 = review(c0, 'easy', '2026-12-10');
    expect(c1).toEqual({
      wordId: 'w-1',
      ease: 2.65,
      interval: 1,
      reps: 1,
      due: '2026-12-11',
    });

    const c2 = review(c1, 'easy', '2026-12-11');
    expect(c2).toEqual({
      wordId: 'w-1',
      ease: 2.8,
      interval: 4,
      reps: 2,
      due: '2026-12-15',
    });

    const c3 = review({ wordId: 'w-1', ease: 2.5, interval: 3, reps: 2, due: '2026-12-15' }, 'easy', '2026-12-15');
    expect(c3.interval).toBe(10); // round(round(3 * 2.5) * 1.3) = round(8 * 1.3) = 10
    expect(c3.ease).toBe(2.65);
    expect(c3.due).toBe('2026-12-25');
  });

  it('preserves starred flag across reviews', () => {
    const starredCard = { ...newCard('w-1', '2026-12-10'), starred: true };
    expect(review(starredCard, 'good', '2026-12-10').starred).toBe(true);
    expect(review(starredCard, 'again', '2026-12-10').starred).toBe(true);
  });
});
