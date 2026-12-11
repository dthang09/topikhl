import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BUILTIN_DECKS, UNITS } from '@/data/roadmap';
import { db } from '@/lib/db';
import {
  getCurrentLevel,
  isDeckUnlocked,
  isUnlocked,
  markUnitLearned,
  orderedUnits,
  recommendedDailyGoal,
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

  it('unlocks all skipped-over levels and Level 2 unit 1 when unlockedLevels includes 2', () => {
    const level0Units = sorted.filter((u) => u.level === 0);
    const level1Units = sorted.filter((u) => u.level === 1);
    const level2Units = sorted.filter((u) => u.level === 2);
    const l2u1 = level2Units[0];
    const l2u2 = level2Units[1];

    for (const unit of [...level0Units, ...level1Units]) {
      expect(isUnlocked(unit, {}, false, UNITS, [2])).toBe(true);
    }
    expect(isUnlocked(l2u1, {}, false, UNITS, [2])).toBe(true);
    expect(isUnlocked(l2u2, {}, false, UNITS, [2])).toBe(false);
  });
});

describe('recommendedDailyGoal', () => {
  it('scales daily goal by level from 10 at level 0 to 40 at level 6', () => {
    expect(recommendedDailyGoal(0)).toBe(10);
    expect(recommendedDailyGoal(1)).toBe(15);
    expect(recommendedDailyGoal(2)).toBe(20);
    expect(recommendedDailyGoal(3)).toBe(25);
    expect(recommendedDailyGoal(4)).toBe(30);
    expect(recommendedDailyGoal(5)).toBe(35);
    expect(recommendedDailyGoal(6)).toBe(40);
    expect(recommendedDailyGoal(-1)).toBe(10);
    expect(recommendedDailyGoal(9)).toBe(40);
  });
});

describe('getCurrentLevel', () => {
  const sorted = orderedUnits(UNITS);
  const level0Units = sorted.filter((u) => u.level === 0);

  it('returns 0 initially with empty progress and no skipped levels', () => {
    expect(getCurrentLevel({}, [])).toBe(0);
  });

  it('returns 3 when unlockedLevels is [3]', () => {
    expect(getCurrentLevel({}, [3])).toBe(3);
  });

  it('returns 1 when all Level 0 units are passed', () => {
    const progress: Record<string, UnitProgress> = {};
    for (const unit of level0Units) {
      progress[unit.id] = { unitId: unit.id, learned: true, bestScore: 0.9 };
    }
    expect(getCurrentLevel(progress, [])).toBe(1);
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

  it('unlocks all decks in skipped-over levels while keeping target-level decks locked until passed', () => {
    const level0UnitIds = new Set(UNITS.filter((u) => u.level === 0).map((u) => u.id));
    const level1UnitIds = new Set(UNITS.filter((u) => u.level === 1).map((u) => u.id));
    const level2UnitIds = new Set(UNITS.filter((u) => u.level === 2).map((u) => u.id));

    const level0Decks = BUILTIN_DECKS.filter((d) => level0UnitIds.has(d.id));
    const level1Decks = BUILTIN_DECKS.filter((d) => level1UnitIds.has(d.id));
    const level2Decks = BUILTIN_DECKS.filter((d) => level2UnitIds.has(d.id));

    for (const deck of [...level0Decks, ...level1Decks]) {
      expect(isDeckUnlocked(deck, {}, false, [2])).toBe(true);
    }
    for (const deck of level2Decks) {
      expect(isDeckUnlocked(deck, {}, false, [2])).toBe(false);
      expect(isDeckUnlocked(deck, {}, false, [3])).toBe(true);
    }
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
