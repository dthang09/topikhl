import { getUnit, UNITS } from '@/data/roadmap';
import { db } from './db';
import type { Deck, Unit, UnitProgress } from './types';

export const UNLOCK_THRESHOLD = 0.8;

export function orderedUnits(units: Unit[] = UNITS): Unit[] {
  return [...units].sort((a, b) => a.level - b.level || a.order - b.order);
}

export function getCurrentLevel(
  progress: Record<string, UnitProgress>,
  unlockedLevels: number[] = [],
  units: Unit[] = UNITS,
): number {
  let highest = 0;

  for (const level of unlockedLevels) {
    if (Number.isFinite(level) && level > highest) {
      highest = level;
    }
  }

  const sorted = orderedUnits(units);
  for (let i = 0; i < sorted.length; i++) {
    const unit = sorted[i];
    if ((progress[unit.id]?.bestScore ?? 0) >= UNLOCK_THRESHOLD) {
      if (unit.level > highest) {
        highest = unit.level;
      }
      const next = sorted[i + 1];
      if (next && next.level > highest) {
        highest = next.level;
      }
    }
  }

  return highest;
}

export function recommendedDailyGoal(level: number): number {
  const clamped = Math.min(6, Math.max(0, Math.floor(Number.isFinite(level) ? level : 0)));
  return 10 + clamped * 5;
}

export function isUnlocked(
  unit: Unit,
  progress: Record<string, UnitProgress>,
  unlockAll: boolean,
  units: Unit[] = UNITS,
  unlockedLevels: number[] = [],
): boolean {
  if (unlockAll) return true;

  const maxSkippedLevel =
    unlockedLevels.length > 0 ? Math.max(...unlockedLevels) : -1;
  if (unit.level < maxSkippedLevel) return true;

  const sorted = orderedUnits(units);
  const index = sorted.findIndex((u) => u.id === unit.id);
  if (index <= 0) return index === 0;

  if (unlockedLevels.includes(unit.level)) {
    const firstInLevel = sorted.find((u) => u.level === unit.level);
    if (firstInLevel?.id === unit.id) return true;
  }

  const prev = sorted[index - 1];
  const prevProgress = progress[prev.id];
  return (prevProgress?.bestScore ?? 0) >= UNLOCK_THRESHOLD;
}

export function isDeckUnlocked(
  deck: Deck,
  progress: Record<string, UnitProgress>,
  unlockAll: boolean,
  unlockedLevels: number[] = [],
): boolean {
  if (deck.source === 'upload') return true;
  if (unlockAll) return true;
  const unit = getUnit(deck.id);
  const maxSkippedLevel =
    unlockedLevels.length > 0 ? Math.max(...unlockedLevels) : -1;
  if (unit && unit.level < maxSkippedLevel) return true;
  return (progress[deck.id]?.bestScore ?? 0) >= UNLOCK_THRESHOLD;
}

export async function saveQuizScore(
  unitId: string,
  score: number,
): Promise<UnitProgress> {
  const existing = await db.progress.get(unitId);
  const next: UnitProgress = {
    unitId,
    learned: Boolean(existing?.learned) || score >= UNLOCK_THRESHOLD,
    bestScore: Math.max(existing?.bestScore ?? 0, score),
  };
  await db.progress.put(next);
  return next;
}

export async function markUnitLearned(unitId: string): Promise<UnitProgress> {
  const existing = await db.progress.get(unitId);
  const next: UnitProgress = {
    unitId,
    learned: true,
    bestScore: existing?.bestScore ?? 0,
  };
  await db.progress.put(next);
  return next;
}
