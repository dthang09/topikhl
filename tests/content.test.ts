import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import type { Deck } from '@/lib/types';
import {
  BUILTIN_DECKS,
  getDeck,
  getDeckAsync,
  getUnit,
  UNITS,
} from '@/data/roadmap';

describe('built-in curriculum content', () => {
  it('resolves every unit and its deckId via getUnit and getDeck', () => {
    expect(UNITS.length).toBeGreaterThan(0);
    for (const unit of UNITS) {
      expect(getUnit(unit.id)).toEqual(unit);
      const deck = getDeck(unit.deckId);
      expect(deck).toBeDefined();
      expect(deck?.id).toBe(unit.deckId);
      expect(deck?.source).toBe('builtin');
    }
  });

  it('includes the 4 Hangul units in level 0 with expected counts', () => {
    const level0 = UNITS.filter((u) => u.level === 0);
    expect(level0.map((u) => u.id)).toEqual([
      'u0-vowels-basic',
      'u0-consonants-basic',
      'u0-compound',
      'u0-patchim',
    ]);
    expect(getDeck(level0[0].deckId)?.words.length).toBe(10);
    expect(getDeck(level0[1].deckId)?.words.length).toBe(14);
    expect(getDeck(level0[2].deckId)?.words.length).toBe(16);
    expect(getDeck(level0[3].deckId)?.words.length).toBe(12);
  });

  it('ensures every word has required fields and globally unique ids', () => {
    const seen = new Set<string>();
    for (const deck of BUILTIN_DECKS) {
      for (const word of deck.words) {
        expect(word.id.trim().length).toBeGreaterThan(0);
        expect(word.korean.trim().length).toBeGreaterThan(0);
        expect(word.meaning.trim().length).toBeGreaterThan(0);
        expect(word.romanization?.trim().length).toBeGreaterThan(0);
        expect(seen.has(word.id), `Duplicate word id: ${word.id}`).toBe(false);
        seen.add(word.id);
      }
    }
  });

  it('has 10-15 words per vocab unit and >= 300 words each in levels 1 through 6', () => {
    const vocabUnits = UNITS.filter((u) => u.kind === 'vocab');
    expect(vocabUnits.length).toBeGreaterThan(0);

    const levelCounts = new Map<number, number>();
    for (const unit of vocabUnits) {
      const deck = getDeck(unit.deckId)!;
      expect(
        deck.words.length,
        `Unit ${unit.id} has ${deck.words.length} words`,
      ).toBeGreaterThanOrEqual(10);
      expect(
        deck.words.length,
        `Unit ${unit.id} has ${deck.words.length} words`,
      ).toBeLessThanOrEqual(15);

      for (const word of deck.words) {
        expect(word.english?.trim().length, `Missing english on ${word.id}`).toBeGreaterThan(0);
        expect(word.example?.trim().length, `Missing example on ${word.id}`).toBeGreaterThan(0);
        expect(word.exampleVi?.trim().length, `Missing exampleVi on ${word.id}`).toBeGreaterThan(0);
      }

      levelCounts.set(
        unit.level,
        (levelCounts.get(unit.level) ?? 0) + deck.words.length,
      );
    }

    for (const level of [1, 2, 3, 4, 5, 6]) {
      expect(
        levelCounts.get(level) ?? 0,
        `Level ${level} word count`,
      ).toBeGreaterThanOrEqual(300);
    }
  });

  describe('getDeckAsync', () => {
    beforeEach(async () => {
      await db.delete();
      await db.open();
    });

    it('returns builtin decks and falls back to IndexedDB for uploaded decks', async () => {
      const builtin = await getDeckAsync(UNITS[0].deckId);
      expect(builtin).toBeDefined();
      expect(builtin?.source).toBe('builtin');

      const uploaded: Deck = {
        id: 'custom-deck-1',
        name: 'Bộ từ cá nhân',
        source: 'upload',
        words: [{ id: 'c1', korean: '별', meaning: 'ngôi sao', romanization: 'byeol' }],
        createdAt: 1700000000000,
      };
      await db.decks.put(uploaded);

      const found = await getDeckAsync('custom-deck-1');
      expect(found).toEqual(uploaded);

      const missing = await getDeckAsync('does-not-exist');
      expect(missing).toBeUndefined();
    });
  });
});
