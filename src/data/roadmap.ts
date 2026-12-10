import { db } from '@/lib/db';
import type { Deck, Unit, Word } from '@/lib/types';
import hangulData from './hangul.json';
import imagesList from './images.json';
import level1Data from './levels/level-1.json';
import level2Data from './levels/level-2.json';
import level3Data from './levels/level-3.json';
import level4Data from './levels/level-4.json';
import level5Data from './levels/level-5.json';
import level6Data from './levels/level-6.json';

type RawUnitFile = {
  level: number;
  kind: 'hangul' | 'vocab';
  units: {
    id: string;
    title: string;
    words: Word[];
  }[];
};

const imageIds = new Set<string>(imagesList as string[]);
const sources: RawUnitFile[] = [
  hangulData as RawUnitFile,
  level1Data as RawUnitFile,
  level2Data as RawUnitFile,
  level3Data as RawUnitFile,
  level4Data as RawUnitFile,
  level5Data as RawUnitFile,
  level6Data as RawUnitFile,
];

const units: Unit[] = [];
const builtinDecks: Deck[] = [];

for (const source of sources) {
  source.units.forEach((rawUnit, index) => {
    const words: Word[] = rawUnit.words.map((word) =>
      imageIds.has(word.id)
        ? { ...word, image: `/images/${word.id}.webp` }
        : { ...word },
    );

    units.push({
      id: rawUnit.id,
      level: source.level,
      order: index + 1,
      title: rawUnit.title,
      kind: source.kind,
      deckId: rawUnit.id,
    });

    builtinDecks.push({
      id: rawUnit.id,
      name: rawUnit.title,
      source: 'builtin',
      words,
      createdAt: 0,
    });
  });
}

export const UNITS: Unit[] = units;
export const BUILTIN_DECKS: Deck[] = builtinDecks;

const unitMap = new Map<string, Unit>(UNITS.map((u) => [u.id, u]));
const deckMap = new Map<string, Deck>(BUILTIN_DECKS.map((d) => [d.id, d]));

export function getUnit(id: string): Unit | undefined {
  return unitMap.get(id);
}

export function getDeck(id: string): Deck | undefined {
  return deckMap.get(id);
}

export async function getDeckAsync(id: string): Promise<Deck | undefined> {
  return deckMap.get(id) ?? (await db.decks.get(id));
}
