import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { parseRedoArg, runSeedImages } from '@/lib/seedImages';
import { AiError } from '@/server/errors';

async function makeSamplePng(rgb = { r: 255, g: 0, b: 0 }): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width: 16, height: 16, channels: 3, background: rgb },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf);
}

describe('parseRedoArg', () => {
  it('parses comma-separated IDs after --redo', () => {
    expect(parseRedoArg(['node', 'script.ts', '--redo', 'w1,w2, w3'])).toEqual(
      new Set(['w1', 'w2', 'w3']),
    );
  });

  it('parses --redo=id1,id2 syntax', () => {
    expect(parseRedoArg(['--redo=a1,b2'])).toEqual(new Set(['a1', 'b2']));
  });

  it('returns empty set when --redo is absent', () => {
    expect(parseRedoArg(['node', 'script.ts'])).toEqual(new Set());
  });
});

describe('runSeedImages', () => {
  let tmpDir: string;
  let outputDir: string;
  let manifestPath: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'seed-images-test-'));
    outputDir = path.join(tmpDir, 'images');
    manifestPath = path.join(tmpDir, 'images.json');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('generates 512x512 WebP files, skips words without english, and writes sorted manifest', async () => {
    const samplePng = await makeSamplePng();
    const generateFn = vi.fn(async () => samplePng);

    const res = await runSeedImages({
      words: [
        { id: 'w2', english: 'water' },
        { id: 'h1' },
        { id: 'h2', english: '   ' },
        { id: 'w1', english: 'apple' },
      ],
      outputDir,
      manifestPath,
      generateFn,
    });

    expect(res).toEqual({
      created: 2,
      skipped: 0,
      totalTargets: 2,
      stoppedByQuota: false,
      manifestIds: ['w1', 'w2'],
    });
    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(generateFn).toHaveBeenNthCalledWith(1, 'water');
    expect(generateFn).toHaveBeenNthCalledWith(2, 'apple');

    const webpBuf = await readFile(path.join(outputDir, 'w1.webp'));
    const meta1 = await sharp(webpBuf).metadata();
    expect(meta1.format).toBe('webp');
    expect(meta1.width).toBe(512);
    expect(meta1.height).toBe(512);

    const manifestRaw = await readFile(manifestPath, 'utf8');
    expect(manifestRaw).toBe(JSON.stringify(['w1', 'w2'], null, 2) + '\n');
  });

  it('skips existing files on re-run', async () => {
    const samplePng = await makeSamplePng();
    const words = [
      { id: 'w1', english: 'apple' },
      { id: 'w2', english: 'water' },
    ];

    await runSeedImages({
      words,
      outputDir,
      manifestPath,
      generateFn: async () => samplePng,
    });

    const secondGen = vi.fn(async () => samplePng);
    const res = await runSeedImages({
      words,
      outputDir,
      manifestPath,
      generateFn: secondGen,
    });

    expect(res).toEqual({
      created: 0,
      skipped: 2,
      totalTargets: 2,
      stoppedByQuota: false,
      manifestIds: ['w1', 'w2'],
    });
    expect(secondGen).not.toHaveBeenCalled();
  });

  it('regenerates only IDs specified in redoIds', async () => {
    const redPng = await makeSamplePng({ r: 255, g: 0, b: 0 });
    const bluePng = await makeSamplePng({ r: 0, g: 0, b: 255 });
    const words = [
      { id: 'w1', english: 'apple' },
      { id: 'w2', english: 'water' },
    ];

    await runSeedImages({
      words,
      outputDir,
      manifestPath,
      generateFn: async () => redPng,
    });

    const redoGen = vi.fn(async () => bluePng);
    const res = await runSeedImages({
      words,
      outputDir,
      manifestPath,
      redoIds: parseRedoArg(['--redo', 'w1']),
      generateFn: redoGen,
    });

    expect(res).toEqual({
      created: 1,
      skipped: 1,
      totalTargets: 2,
      stoppedByQuota: false,
      manifestIds: ['w1', 'w2'],
    });
    expect(redoGen).toHaveBeenCalledTimes(1);
    expect(redoGen).toHaveBeenCalledWith('apple');
  });

  it('stops cleanly on quota error, logs progress, and saves partial manifest', async () => {
    const samplePng = await makeSamplePng();
    const logs: string[] = [];
    let call = 0;

    const res = await runSeedImages({
      words: [
        { id: 'w1', english: 'apple' },
        { id: 'w2', english: 'water' },
      ],
      outputDir,
      manifestPath,
      generateFn: async () => {
        call += 1;
        if (call === 2) {
          throw new AiError(429, 'quota');
        }
        return samplePng;
      },
      log: (msg) => logs.push(msg),
    });

    expect(res).toEqual({
      created: 1,
      skipped: 0,
      totalTargets: 2,
      stoppedByQuota: true,
      manifestIds: ['w1'],
    });
    expect(logs).toContain('Hết hạn mức hôm nay: đã tạo 1/2, chạy lại ngày mai');

    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    expect(manifest).toEqual(['w1']);
  });
});
