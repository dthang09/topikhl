import { access, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { AiError } from '@/server/errors';

export type SeedOptions = {
  words: { id: string; english?: string }[];
  outputDir: string;
  manifestPath: string;
  redoIds?: Set<string>;
  generateFn: (english: string) => Promise<Uint8Array>;
  log?: (msg: string) => void;
};

export type SeedResult = {
  created: number;
  skipped: number;
  totalTargets: number;
  stoppedByQuota: boolean;
  manifestIds: string[];
};

export function parseRedoArg(argv: string[]): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    let raw: string | undefined;
    if (arg === '--redo') {
      raw = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--redo=')) {
      raw = arg.slice('--redo='.length);
    }
    if (!raw) continue;
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (trimmed) ids.add(trimmed);
    }
  }
  return ids;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function runSeedImages(opts: SeedOptions): Promise<SeedResult> {
  const targets = opts.words.filter(
    (w): w is { id: string; english: string } => Boolean(w.english?.trim()),
  );
  const totalTargets = targets.length;
  const log = opts.log ?? console.log;

  await mkdir(opts.outputDir, { recursive: true });

  let created = 0;
  let skipped = 0;
  let stoppedByQuota = false;

  for (const word of targets) {
    const targetFile = path.join(opts.outputDir, `${word.id}.webp`);
    if (!opts.redoIds?.has(word.id) && (await fileExists(targetFile))) {
      skipped += 1;
      continue;
    }

    try {
      const bytes = await opts.generateFn(word.english);
      await sharp(bytes)
        .resize(512, 512, { fit: 'cover' })
        .webp({ quality: 80 })
        .toFile(targetFile);
      created += 1;
    } catch (err) {
      if (err instanceof AiError && err.code === 'quota') {
        log(`Hết hạn mức hôm nay: đã tạo ${created}/${totalTargets}, chạy lại ngày mai`);
        stoppedByQuota = true;
        break;
      }
      throw err;
    }
  }

  const wordIdSet = new Set(targets.map((w) => w.id));
  const entries = await readdir(opts.outputDir);
  const manifestIds = entries
    .filter((file) => file.endsWith('.webp'))
    .map((file) => file.slice(0, -'.webp'.length))
    .filter((id) => wordIdSet.has(id))
    .sort();

  await mkdir(path.dirname(opts.manifestPath), { recursive: true });
  await writeFile(opts.manifestPath, JSON.stringify(manifestIds, null, 2) + '\n', 'utf8');

  return {
    created,
    skipped,
    totalTargets,
    stoppedByQuota,
    manifestIds,
  };
}
