import { describe, expect, it } from 'vitest';
import { parsePasted, parseRows, readFile } from '@/lib/importVocab';

describe('parseRows', () => {
  it('handles BOM, Vietnamese headers, empty rows, missing meaning, duplicates, and non-Hangul', () => {
    const result = parseRows([
      ['\uFEFFTiếng Hàn', 'Nghĩa'],
      ['사과', 'quả táo'],
      ['', ''],
      ['우유', ''],
      ['사과', 'táo'],
      ['apple', 'táo'],
    ]);

    expect(result).toEqual([
      {
        line: 2,
        word: { korean: '사과', meaning: 'quả táo' },
      },
      {
        line: 4,
        error: 'Thiếu nghĩa',
      },
      {
        line: 5,
        error: 'Trùng với dòng 2',
      },
      {
        line: 6,
        error: 'Không có chữ Hàn',
      },
    ]);
  });

  it('returns header error when required columns are missing or input is empty', () => {
    expect(parseRows([['word', 'translation'], ['사과', 'táo']])).toEqual([
      {
        line: 1,
        error: 'Thiếu cột bắt buộc (korean / tiếng hàn và meaning / nghĩa)',
      },
    ]);

    expect(parseRows([])).toEqual([
      {
        line: 1,
        error: 'Thiếu cột bắt buộc (korean / tiếng hàn và meaning / nghĩa)',
      },
    ]);
  });

  it('reports missing korean when meaning is present', () => {
    const result = parseRows([
      ['korean', 'meaning'],
      ['', 'quả táo'],
    ]);

    expect(result).toEqual([{ line: 2, error: 'Thiếu chữ Hàn' }]);
  });

  it('parses optional columns (romanization, example, exampleVi, english, cloze)', () => {
    const result = parseRows([
      [
        'Korean',
        'Meaning',
        'Romanization',
        'Example',
        'Dịch ví dụ',
        'English',
        'Cloze',
      ],
      [
        '사과',
        'quả táo',
        'sagwa',
        '사과가 맛있어요.',
        'Quả táo ngon.',
        'apple',
        '___가 맛있어요.',
      ],
      ['우유', 'sữa', '', '', '', '', ''],
    ]);

    expect(result).toEqual([
      {
        line: 2,
        word: {
          korean: '사과',
          meaning: 'quả táo',
          romanization: 'sagwa',
          example: '사과가 맛있어요.',
          exampleVi: 'Quả táo ngon.',
          english: 'apple',
          cloze: '___가 맛있어요.',
        },
      },
      {
        line: 3,
        word: {
          korean: '우유',
          meaning: 'sữa',
        },
      },
    ]);
  });

  it('detects duplicates across NFC and NFD Hangul forms', () => {
    const nfdSagwa = '사과'.normalize('NFD');
    const result = parseRows([
      ['한국어', '뜻'],
      ['사과', 'quả táo'],
      [`  ${nfdSagwa}  `, 'táo'],
    ]);

    expect(result).toEqual([
      { line: 2, word: { korean: '사과', meaning: 'quả táo' } },
      { line: 3, error: 'Trùng với dòng 2' },
    ]);
  });
});

describe('parsePasted', () => {
  it('parses dash and tab separated lines', () => {
    const result = parsePasted('사과 - quả táo\n우유\tsữa');

    expect(result).toEqual([
      { line: 1, word: { korean: '사과', meaning: 'quả táo' } },
      { line: 2, word: { korean: '우유', meaning: 'sữa' } },
    ]);
  });

  it('supports en-dash, comma, blank lines, and validation errors', () => {
    const input = [
      '물 – nước',
      '',
      '빵, bánh mì',
      '물 - nước lọc',
      'coffee - cà phê',
      '밥 - ',
    ].join('\r\n');

    const result = parsePasted(input);

    expect(result).toEqual([
      { line: 1, word: { korean: '물', meaning: 'nước' } },
      { line: 3, word: { korean: '빵', meaning: 'bánh mì' } },
      { line: 4, error: 'Trùng với dòng 1' },
      { line: 5, error: 'Không có chữ Hàn' },
      { line: 6, error: 'Thiếu nghĩa' },
    ]);
  });
});

describe('readFile', () => {
  it('decodes BOM-less UTF-8 CSV with Korean and Vietnamese characters cleanly', async () => {
    const csv = 'Tiếng Hàn,Nghĩa\n사과,quả táo\n학교,trường học\n';
    const bytes = new TextEncoder().encode(csv);
    const file = new File([bytes], 'tu-vung.csv', { type: 'text/csv' });

    const rows = await readFile(file);
    expect(rows).toEqual([
      ['Tiếng Hàn', 'Nghĩa'],
      ['사과', 'quả táo'],
      ['학교', 'trường học'],
    ]);

    expect(parseRows(rows)).toEqual([
      { line: 2, word: { korean: '사과', meaning: 'quả táo' } },
      { line: 3, word: { korean: '학교', meaning: 'trường học' } },
    ]);
  });
});
