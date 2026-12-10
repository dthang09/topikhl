import * as XLSX from 'xlsx';
import type { Word } from './types';

export type ImportRow = {
  line: number;
  word?: Omit<Word, 'id'>;
  error?: string;
};

type ColumnKey =
  | 'korean'
  | 'meaning'
  | 'romanization'
  | 'example'
  | 'exampleVi'
  | 'english'
  | 'cloze';

const HEADER_ALIASES: Record<string, ColumnKey> = {
  korean: 'korean',
  hangul: 'korean',
  'tiếng hàn': 'korean',
  từ: 'korean',
  한국어: 'korean',
  meaning: 'meaning',
  nghĩa: 'meaning',
  'tiếng việt': 'meaning',
  뜻: 'meaning',
  romanization: 'romanization',
  'phiên âm': 'romanization',
  example: 'example',
  'ví dụ': 'example',
  examplevi: 'exampleVi',
  'dịch ví dụ': 'exampleVi',
  english: 'english',
  'tiếng anh': 'english',
  cloze: 'cloze',
};

const HANGUL_RE = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;

function stripBom(value: string): string {
  return value.replace(/^\uFEFF/, '');
}

function cleanCell(value: string | undefined): string {
  return stripBom(value ?? '').trim();
}

function validateEntry(
  line: number,
  rawKorean: string,
  rawMeaning: string,
  optional: Partial<
    Pick<Word, 'romanization' | 'example' | 'exampleVi' | 'english' | 'cloze'>
  >,
  seen: Map<string, number>,
): ImportRow {
  const korean = rawKorean.trim().normalize('NFC');
  const meaning = rawMeaning.trim();

  if (!korean) {
    return { line, error: 'Thiếu chữ Hàn' };
  }
  if (!meaning) {
    return { line, error: 'Thiếu nghĩa' };
  }
  if (!HANGUL_RE.test(korean)) {
    return { line, error: 'Không có chữ Hàn' };
  }

  const firstLine = seen.get(korean);
  if (firstLine !== undefined) {
    return { line, error: `Trùng với dòng ${firstLine}` };
  }
  seen.set(korean, line);

  const word: Omit<Word, 'id'> = { korean, meaning };
  if (optional.romanization) word.romanization = optional.romanization;
  if (optional.example) word.example = optional.example;
  if (optional.exampleVi) word.exampleVi = optional.exampleVi;
  if (optional.english) word.english = optional.english;
  if (optional.cloze) word.cloze = optional.cloze;

  return { line, word };
}

export function parseRows(rows: string[][]): ImportRow[] {
  if (rows.length === 0) {
    return [
      {
        line: 1,
        error: 'Thiếu cột bắt buộc (korean / tiếng hàn và meaning / nghĩa)',
      },
    ];
  }

  const headerRow = rows[0];
  const colIndex: Partial<Record<ColumnKey, number>> = {};

  headerRow.forEach((cell, idx) => {
    const normalized = cleanCell(cell).toLowerCase();
    const mapped = HEADER_ALIASES[normalized];
    if (mapped && colIndex[mapped] === undefined) {
      colIndex[mapped] = idx;
    }
  });

  if (colIndex.korean === undefined || colIndex.meaning === undefined) {
    return [
      {
        line: 1,
        error: 'Thiếu cột bắt buộc (korean / tiếng hàn và meaning / nghĩa)',
      },
    ];
  }

  const seen = new Map<string, number>();
  const results: ImportRow[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const isCompletelyEmpty = row.every((cell) => cleanCell(cell) === '');
    if (isCompletelyEmpty) {
      continue;
    }

    const line = i + 1;
    const korean = cleanCell(row[colIndex.korean]);
    const meaning = cleanCell(row[colIndex.meaning]);

    const optional: Partial<
      Pick<Word, 'romanization' | 'example' | 'exampleVi' | 'english' | 'cloze'>
    > = {};

    if (colIndex.romanization !== undefined) {
      const val = cleanCell(row[colIndex.romanization]);
      if (val) optional.romanization = val;
    }
    if (colIndex.example !== undefined) {
      const val = cleanCell(row[colIndex.example]);
      if (val) optional.example = val;
    }
    if (colIndex.exampleVi !== undefined) {
      const val = cleanCell(row[colIndex.exampleVi]);
      if (val) optional.exampleVi = val;
    }
    if (colIndex.english !== undefined) {
      const val = cleanCell(row[colIndex.english]);
      if (val) optional.english = val;
    }
    if (colIndex.cloze !== undefined) {
      const val = cleanCell(row[colIndex.cloze]);
      if (val) optional.cloze = val;
    }

    results.push(validateEntry(line, korean, meaning, optional, seen));
  }

  return results;
}

function splitPastedLine(rawLine: string): [string, string] {
  const line = stripBom(rawLine);

  const tabIdx = line.indexOf('\t');
  if (tabIdx !== -1) {
    return [line.slice(0, tabIdx), line.slice(tabIdx + 1)];
  }

  const dashMatch = line.match(/^(.*?)\s[-–]\s(.*)$/);
  if (dashMatch) {
    return [dashMatch[1], dashMatch[2]];
  }

  const commaIdx = line.indexOf(',');
  if (commaIdx !== -1) {
    return [line.slice(0, commaIdx), line.slice(commaIdx + 1)];
  }

  return [line, ''];
}

export function parsePasted(text: string): ImportRow[] {
  const lines = text.split(/\r?\n/);
  const seen = new Map<string, number>();
  const results: ImportRow[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (stripBom(rawLine).trim() === '') {
      continue;
    }

    const line = i + 1;
    const [korean, meaning] = splitPastedLine(rawLine);
    results.push(validateEntry(line, korean, meaning, {}, seen));
  }

  return results;
}

export async function readFile(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array', codepage: 65001 });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return [];
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  return rows.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [],
  );
}
