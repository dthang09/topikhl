import path from 'node:path';
import { BUILTIN_DECKS, UNITS } from '../src/data/roadmap';
import { parseRedoArg, runSeedImages } from '../src/lib/seedImages';
import { generateImage } from '../src/server/cloudflare';

function loadLocalEnv(): void {
  try {
    process.loadEnvFile?.(path.resolve(process.cwd(), '.env.local'));
  } catch {
    // .env.local is optional
  }
}

async function main(): Promise<void> {
  loadLocalEnv();

  const vocabDeckIds = new Set(
    UNITS.filter((unit) => unit.kind === 'vocab').map((unit) => unit.deckId),
  );
  const words = BUILTIN_DECKS.filter((deck) => vocabDeckIds.has(deck.id)).flatMap(
    (deck) => deck.words,
  );

  const result = await runSeedImages({
    words,
    outputDir: path.resolve(process.cwd(), 'public/images'),
    manifestPath: path.resolve(process.cwd(), 'src/data/images.json'),
    redoIds: parseRedoArg(process.argv.slice(2)),
    generateFn: generateImage,
  });

  if (!result.stoppedByQuota) {
    console.log(
      `Hoàn tất: tạo mới ${result.created}, bỏ qua ${result.skipped} (tổng ${result.manifestIds.length} ảnh).`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
