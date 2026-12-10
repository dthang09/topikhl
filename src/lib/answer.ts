export function normalizeKo(s: string): string {
  return s.normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function isCorrectKo(input: string, expected: string): boolean {
  return normalizeKo(input) === normalizeKo(expected);
}
