import type { CardState } from './types';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

const EASE_DEFAULT = 2.5;
const EASE_MIN = 1.3;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function roundEase(ease: number): number {
  return Math.max(EASE_MIN, Math.round(ease * 100) / 100);
}

export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function addDays(date: string, n: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + n));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

export function newCard(wordId: string, today: string): CardState {
  return {
    wordId,
    ease: EASE_DEFAULT,
    interval: 0,
    reps: 0,
    due: today,
  };
}

export function review(card: CardState, grade: Grade, today: string): CardState {
  let ease = card.ease;
  let interval: number;
  let reps: number;

  if (grade === 'again') {
    reps = 0;
    interval = 0;
    ease = roundEase(card.ease - 0.2);
  } else if (grade === 'hard') {
    reps = card.reps + 1;
    interval = Math.max(1, Math.round(card.interval * 1.2));
    ease = roundEase(card.ease - 0.15);
  } else {
    const base =
      card.reps === 0
        ? 1
        : card.reps === 1
          ? 3
          : Math.round(card.interval * card.ease);

    reps = card.reps + 1;
    if (grade === 'good') {
      interval = base;
      ease = roundEase(card.ease);
    } else {
      interval = Math.max(1, Math.round(base * 1.3));
      ease = roundEase(card.ease + 0.15);
    }
  }

  return {
    ...card,
    ease,
    interval,
    reps,
    due: addDays(today, interval),
  };
}
