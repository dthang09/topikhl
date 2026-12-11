import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '@/data/roadmap';
import { db } from '@/lib/db';
import {
  isDeckUnlocked,
  isUnlocked,
  markUnitLearned,
  orderedUnits,
  saveQuizScore,
} from '@/lib/progress';
import type { Deck, Unit, UnitProgress } from '@/lib/types';

describe('orderedUnits', () => {
  it('sorts units by level ascending, then order ascending', () => {
    const sample: Unit[] = [
      { id: 'b', level: 1, order: 2, title: 'B', kind: 'vocab', deckId: 'b' },
      { id: 'c', level: 0, order: 2, title: 'C', kind: 'hangul', deckId: 'c' },
      { id: 'a', level: 1, order: 1, title: 'A', kind: 'vocab', deckId: 'a' },
      { id: 'd', level: 0, order: 1, title: 'D', kind: 'hangul', deckId: 'd' },
    ];

    expect(orderedUnits(sample).map((u) => u.id)).toEqual(['d', 'c', 'a', 'b']);
  });
});

describe('isUnlocked', () => {
  const sorted = orderedUnits(UNITS);
  const firstUnit = sorted[0];
  const secondUnit = sorted[1];
  const level0Units = sorted.filter((u) => u.level === 0);
  const lastLevel0Unit = level0Units[level0Units.length - 1];
  const firstLevel1Unit = sorted.find((u) => u.level === 1)!;

  it('unlocks the first unit (level 0, order 1) with empty progress', () => {
    expect(firstUnit.level).toBe(0);
    expect(firstUnit.order).toBe(1);
    expect(isUnlocked(firstUnit, {}, false, UNITS)).toBe(true);
  });

  it('keeps second unit locked when first unit has bestScore 0.7 and unlocks at 0.8', () => {
    const below: Record<string, UnitProgress> = {
      [firstUnit.id]: { unitId: firstUnit.id, learned: false, bestScore: 0.7 },
    };
    expect(isUnlocked(secondUnit, below, false, UNITS)).toBe(false);

    const passed: Record<string, UnitProgress> = {
      [firstUnit.id]: { unitId: firstUnit.id, learned: true, bestScore: 0.8 },
    };
    expect(isUnlocked(secondUnit, passed, false, UNITS)).toBe(true);
  });

  it('unlocks the first unit of level 1 when the last unit of level 0 has bestScore 0.8', () => {
    expect(isUnlocked(firstLevel1Unit, {}, false, UNITS)).toBe(false);

    const progress: Record<string, UnitProgress> = {
      [lastLevel0Unit.id]: {
        unitId: lastLevel0Unit.id,
        learned: true,
        bestScore: 0.8,
      },
    };
    expect(isUnlocked(firstLevel1Unit, progress, false, UNITS)).toBe(true);
  });

  it('unlocks all units when unlockAll is true regardless of progress', () => {
    for (const unit of sorted) {
      expect(isUnlocked(unit, {}, true, UNITS)).toBe(true);
    }
  });

  it('unlocks Level 1 unit 1 when unlockedLevels includes 1, while keeping Level 1 unit 2 locked until unit 1 reaches 0.8', () => {
    const level1Units = sorted.filter((u) => u.level === 1);
    const l1u1 = level1Units[0];
    const l1u2 = level1Units[1];

    expect(isUnlocked(l1u1, {}, false, UNITS, [1])).toBe(true);
    expect(isUnlocked(l1u2, {}, false, UNITS, [1])).toBe(false);

    const below: Record<string, UnitProgress> = {
      [l1u1.id]: { unitId: l1u1.id, learned: false, bestScore: 0.75 },
    };
    expect(isUnlocked(l1u2, below, false, UNITS, [1])).toBe(false);

    const passed: Record<string, UnitProgress> = {
      [l1u1.id]: { unitId: l1u1.id, learned: true, bestScore: 0.8 },
    };
    expect(isUnlocked(l1u2, passed, false, UNITS, [1])).toBe(true);
  });

  it('unlocks Level 2 unit 1 when unlockedLevels includes 2 without requiring Level 0 or Level 1 completion', () => {
    const level2Units = sorted.filter((u) => u.level === 2);
    const l2u1 = level2Units[0];
    const l2u2 = level2Units[1];

    expect(isUnlocked(l2u1, {}, false, UNITS, [2])).toBe(true);
    expect(isUnlocked(l2u2, {}, false, UNITS, [2])).toBe(false);
    expect(isUnlocked(firstLevel1Unit, {}, false, UNITS, [2])).toBe(false);
  });
});

describe('isDeckUnlocked', () => {
  const uploadDeck: Deck = {
    id: 'upload-1',
    name: 'My Uploaded Deck',
    source: 'upload',
    words: [],
    createdAt: 1,
  };

  const builtinDeck: Deck = {
    id: 'u1-greetings',
    name: 'Chào hỏi',
    source: 'builtin',
    words: [],
    createdAt: 0,
  };

  it('always unlocks uploaded decks regardless of progress or unlockAll', () => {
    expect(isDeckUnlocked(uploadDeck, {}, false)).toBe(true);
  });

  it('keeps builtin decks locked when unpassed or below 0.8', () => {
    expect(isDeckUnlocked(builtinDeck, {}, false)).toBe(false);
    expect(
      isDeckUnlocked(
        builtinDeck,
        {
          [builtinDeck.id]: {
            unitId: builtinDeck.id,
            learned: true,
            bestScore: 0.7,
          },
        },
        false,
      ),
    ).toBe(false);
  });

  it('unlocks builtin decks when bestScore reaches 0.8 or higher', () => {
    expect(
      isDeckUnlocked(
        builtinDeck,
        {
          [builtinDeck.id]: {
            unitId: builtinDeck.id,
            learned: true,
            bestScore: 0.8,
          },
        },
        false,
      ),
    ).toBe(true);
  });

  it('unlocks builtin decks when unlockAll is true', () => {
    expect(isDeckUnlocked(builtinDeck, {}, true)).toBe(true);
  });
});

describe('saveQuizScore and markUnitLearned', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('keeps the highest bestScore across multiple quiz attempts', async () => {
    const first = await saveQuizScore('u0-vowels-basic', 0.9);
    expect(first).toEqual({
      unitId: 'u0-vowels-basic',
      learned: true,
      bestScore: 0.9,
    });

    const second = await saveQuizScore('u0-vowels-basic', 0.6);
    expect(second).toEqual({
      unitId: 'u0-vowels-basic',
      learned: true,
      bestScore: 0.9,
    });

    const stored = await db.progress.get('u0-vowels-basic');
    expect(stored).toEqual(second);
  });

  it('marks a unit as learned while preserving existing bestScore', async () => {
    const fresh = await markUnitLearned('u0-vowels-basic');
    expect(fresh).toEqual({
      unitId: 'u0-vowels-basic',
      learned: true,
      bestScore: 0,
    });

    await saveQuizScore('u0-consonants-basic', 0.85);
    const updated = await markUnitLearned('u0-consonants-basic');
    expect(updated).toEqual({
      unitId: 'u0-consonants-basic',
      learned: true,
      bestScore: 0.85,
    });
  });
});
