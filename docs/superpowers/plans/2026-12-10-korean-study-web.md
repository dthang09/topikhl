# Web học tiếng Hàn – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây web tự học tiếng Hàn (Hangul → sơ/trung cấp). Có flashcard + ôn tập ngắt quãng, lộ trình theo cấp độ, bài tập tự sinh (tranh AI, nối từ, bài đọc…), tải bộ từ lên và in phiếu bài tập PDF.

**Architecture:** Next.js App Router triển khai trên Vercel. Toàn bộ dữ liệu người dùng nằm trong IndexedDB (Dexie), không có tài khoản. Ba API route `/api/ai/*` giữ key chung và bị khoá bằng mật khẩu chung: tranh do Cloudflare Workers AI (FLUX schnell) tạo và lưu cache trên Vercel Blob; bài đọc và bổ sung từ do Gemini Flash (gói miễn phí) tạo. PDF tạo bằng trang HTML có CSS in ấn rồi `window.print()`.

**Tech Stack:** Next.js 15 + TypeScript + Tailwind CSS v4, Dexie, `@google/genai`, `@vercel/blob`, SheetJS (`xlsx` cài từ cdn.sheetjs.com), Vitest + fake-indexeddb, font Noto Sans KR (`next/font`).

**Spec:** [docs/superpowers/specs/2026-12-10-korean-study-web-design.md](../specs/2026-12-10-korean-study-web-design.md)

## Global Constraints
- Toàn bộ giao diện bằng **tiếng Việt**.
- Không có tài khoản. Dữ liệu người dùng chỉ nằm trong IndexedDB. Dữ liệu có sẵn là file JSON trong `src/data`.
- `GEMINI_API_KEY`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `BLOB_READ_WRITE_TOKEN`, `APP_PASSWORD` chỉ được đọc trong code máy chủ (`src/server/*`, `src/app/api/*`).
- Mật khẩu chung **chỉ khoá các API AI**. Mọi trang khác dùng tự do.
- Chỉ dùng gói miễn phí. Hết hạn mức (429 từ dịch vụ) → API trả `429 {error:"quota"}` → giao diện hiện "Hết lượt AI hôm nay, mai thử lại".
- Phong cách tranh cố định: `"flat, colorful, cute illustration of {english}, white background, no text"`.
- Phát âm dùng Web Speech API `ko-KR`. Không có giọng thì ẩn bài nghe và hiện hướng dẫn cài giọng.
- Phiếu in khổ A4, font Noto Sans KR, có dòng Tên/Ngày, trang đáp án riêng (bật/tắt được).
- Ôn tập: SM-2 rút gọn với 4 nút Quên / Khó / Được / Dễ. Mở khoá bài tiếp theo khi kiểm tra đạt ≥ 80%.
- Dữ liệu có sẵn: Hangul đầy đủ + khoảng 300 từ sơ cấp, chia thành chủ đề 10–15 từ.

## Review Focus
1. **File tải lên "bẩn":** CSV xuất từ Excel có BOM, tiêu đề cột tiếng Việt (`tiếng hàn`, `nghĩa`), dòng trống, từ trùng → vẫn đọc đúng, báo rõ dòng lỗi (test ở Task 7).
2. **Đáp án gõ bằng bộ gõ khác nhau:** macOS/iOS có thể ra chữ Hàn dạng NFD, có thừa khoảng trắng → vẫn chấm đúng (test ở Task 6).
3. **Bộ từ quá nhỏ:** bộ < 4 từ thì trắc nghiệm không đủ 4 lựa chọn, bộ < 2 từ thì không làm được bài nối → giảm số lựa chọn hoặc ẩn dạng bài, không bị lỗi (test ở Task 6).
4. **AI trả về sai định dạng / sai mật khẩu / hết lượt:** JSON hỏng, 401, 429 → báo lỗi tiếng Việt rõ ràng, không làm sập trang (test ở Task 8).
5. **Streak qua nửa đêm:** dùng ngày **theo giờ máy người dùng**, không dùng UTC. Học lúc 23:30 và 00:30 là hai ngày liên tiếp (test ở Task 3).

---

## Cấu trúc thư mục

```
src/
  app/
    layout.tsx, globals.css            # vỏ ứng dụng, thanh điều hướng, font
    page.tsx                           # Trang chủ = bản đồ lộ trình + streak
    learn/[unitId]/page.tsx            # học flashcard → luyện tập → kiểm tra
    review/page.tsx                    # Ôn hôm nay
    decks/page.tsx, decks/[deckId]/page.tsx, decks/import/page.tsx
    worksheet/page.tsx                 # trình tạo phiếu
    worksheet/print/page.tsx           # trang A4 để in
    settings/page.tsx                  # cài đặt + thống kê + sao lưu
    api/ai/image/route.ts, api/ai/reading/route.ts, api/ai/enrich/route.ts
  lib/
    types.ts  db.ts  srs.ts  streak.ts  hangul.ts  rng.ts
    exercises.ts  answer.ts  importVocab.ts  backup.ts  tts.ts  aiClient.ts  progress.ts
  server/
    auth.ts  gemini.ts  cloudflare.ts  imageCache.ts  errors.ts
  components/
    Flashcard.tsx  RoadmapMap.tsx  ExercisePlayer.tsx  exercises/*.tsx
    WordImage.tsx  PasswordDialog.tsx  worksheet/*.tsx
  data/
    hangul.json  levels/level-1.json  levels/level-2.json  roadmap.ts
scripts/seed-images.ts
tests/*.test.ts
```

---

## Mốc 1 – Học được không cần AI (Task 1–6)

### Task 1: Khung dự án, kiểu dữ liệu, IndexedDB

**Files:**
- Create: dự án Next.js (`npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --no-import-alias`), `vitest.config.ts`, `src/lib/types.ts`, `src/lib/db.ts`, `.env.example`, `.gitignore` (thêm `.env*.local`)
- Test: `tests/db.test.ts`

**Interfaces:**
- Produces (`src/lib/types.ts`):
```ts
export type Word = { id: string; korean: string; meaning: string; romanization?: string;
  english?: string; example?: string; exampleVi?: string; cloze?: string; image?: string };
export type Deck = { id: string; name: string; source: 'builtin' | 'upload'; words: Word[]; createdAt: number };
export type Unit = { id: string; level: number; order: number; title: string; kind: 'hangul' | 'vocab'; deckId: string };
export type CardState = { wordId: string; ease: number; interval: number; reps: number; due: string; starred?: boolean };
export type UnitProgress = { unitId: string; learned: boolean; bestScore: number };
export type DayLog = { date: string; reviews: number; newWords: number };
export type Settings = { dailyGoal: number; theme: 'light' | 'dark'; fontScale: number; showRomanization: boolean; unlockAll: boolean };
```
- Produces (`src/lib/db.ts`): `export const db` (Dexie) với các bảng `decks` (khoá `id`), `cards` (`wordId`, chỉ mục `due`), `progress` (`unitId`), `days` (`date`), `kv` (`key`: settings, cache bài đọc, mật khẩu đã nhập). Hàm `getSettings(): Promise<Settings>` và `saveSettings(s: Partial<Settings>): Promise<void>`. Mặc định `{dailyGoal:10, theme:'light', fontScale:1, showRomanization:true, unlockAll:false}`.

- [ ] **Step 1:** `git init`, scaffold Next.js, cài `dexie`, `vitest`, `fake-indexeddb`, `@vitejs/plugin-react`. Thêm script `"test": "vitest run"`.
- [ ] **Step 2: Viết test lỗi** – `tests/db.test.ts` (import `fake-indexeddb/auto`):
```ts
it('trả settings mặc định khi chưa lưu', async () => {
  expect(await getSettings()).toEqual({ dailyGoal: 10, theme: 'light', fontScale: 1, showRomanization: true, unlockAll: false });
});
it('lưu một phần settings', async () => {
  await saveSettings({ dailyGoal: 20 });
  expect((await getSettings()).dailyGoal).toBe(20);
});
```
- [ ] **Step 3:** `npm test` → FAIL (chưa có module).
- [ ] **Step 4:** Viết `types.ts`, `db.ts`. Viết `.env.example` gồm 5 biến môi trường ở Global Constraints.
- [ ] **Step 5:** `npm test` → PASS. `npm run build` → thành công.
- [ ] **Step 6:** Commit `chore: scaffold next app, types, dexie db`.

### Task 2: Hangul + nội dung có sẵn

**Files:**
- Create: `src/lib/hangul.ts`, `src/data/hangul.json`, `src/data/levels/level-1.json`, `src/data/levels/level-2.json`, `src/data/roadmap.ts`
- Test: `tests/hangul.test.ts`, `tests/content.test.ts`

**Interfaces:**
- Produces: `decompose(syllable: string): { initial: string; vowel: string; final: string } | null` (Unicode 0xAC00–0xD7A3), `syllables(word: string): string[]`.
- Produces (`roadmap.ts`): `export const UNITS: Unit[]`, `export const BUILTIN_DECKS: Deck[]`, `getUnit(id: string): Unit | undefined`, `getDeck(id: string): Deck | undefined` (tìm cả bộ có sẵn lẫn bộ trong IndexedDB, hàm async `getDeckAsync`).
- Nội dung: Cấp 0 gồm 4 bài Hangul (nguyên âm cơ bản, phụ âm cơ bản, nguyên âm/phụ âm kép, patchim), mỗi "từ" là một chữ cái/âm tiết kèm phiên âm. Cấp 1–2 có khoảng 300 từ, chủ đề 10–15 từ. Mỗi từ có `korean`, `meaning`, `romanization` (Revised Romanization), `english` (dùng cho prompt tạo tranh), `example`, `exampleVi`. `id` theo dạng `l1-food-03`.

- [ ] **Step 1: Viết test lỗi**
```ts
expect(decompose('한')).toEqual({ initial: 'ㅎ', vowel: 'ㅏ', final: 'ㄴ' });
expect(decompose('a')).toBeNull();
expect(syllables('사과')).toEqual(['사', '과']);
// content.test.ts
it('mọi từ có đủ trường bắt buộc và id duy nhất', ...)   // korean, meaning, romanization; Set(ids).size === tổng số
it('mỗi bài vocab có 10–15 từ', ...)
it('tổng số từ cấp 1–2 ≥ 280', ...)
it('mọi unit.deckId trỏ tới một bộ có thật', ...)
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết `hangul.ts` và soạn dữ liệu JSON. Tự soát lại nghĩa và phiên âm.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: hangul utils and built-in curriculum`.

### Task 3: Ôn tập SM-2 + streak

**Files:**
- Create: `src/lib/srs.ts`, `src/lib/streak.ts`
- Test: `tests/srs.test.ts`, `tests/streak.test.ts`

**Interfaces:**
- Produces: `type Grade = 'again' | 'hard' | 'good' | 'easy'`; `newCard(wordId: string, today: string): CardState`; `review(card: CardState, grade: Grade, today: string): CardState`; `localDate(d?: Date): string` (YYYY-MM-DD theo giờ máy); `addDays(date: string, n: number): string`.
- Produces: `computeStreak(days: DayLog[], today: string): number` (ngày có `reviews + newWords > 0` mới tính; hôm nay chưa học thì vẫn giữ streak tính tới hôm qua); `logActivity(kind: 'review' | 'new'): Promise<void>` (ghi vào `db.days`).
- Thông số SM-2: ease khởi đầu 2.5, tối thiểu 1.3.
  - `again`: reps=0, interval=0 (đến hạn ngay hôm nay), ease −0.2.
  - `hard`: interval = max(1, round(interval×1.2)), ease −0.15.
  - `good`: reps 0→1 ngày, reps 1→3 ngày, sau đó round(interval×ease).
  - `easy`: như `good` rồi ×1.3, ease +0.15.
  - `due = addDays(today, interval)`.

- [ ] **Step 1: Viết test lỗi**
```ts
const c = newCard('w1', '2026-12-10');
expect(review(c, 'good', '2026-12-10')).toMatchObject({ reps: 1, interval: 1, due: '2026-12-11' });
const c2 = review(review(c, 'good', '2026-12-10'), 'good', '2026-12-11');
expect(c2).toMatchObject({ interval: 3, due: '2026-12-14' });
expect(review(c, 'again', '2026-12-10')).toMatchObject({ reps: 0, interval: 0, due: '2026-12-10', ease: 2.3 });
expect(review({ ...c, ease: 1.35 }, 'hard', '2026-12-10').ease).toBe(1.3);
// streak
expect(computeStreak([{date:'2026-12-08',reviews:1,newWords:0},{date:'2026-12-09',reviews:3,newWords:0}], '2026-12-10')).toBe(2);
expect(computeStreak([{date:'2026-12-07',reviews:1,newWords:0}], '2026-12-10')).toBe(0);
expect(localDate(new Date(2026, 11, 10, 23, 30))).toBe('2026-12-10');
expect(localDate(new Date(2026, 11, 11, 0, 30))).toBe('2026-12-11');
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: sm-2 scheduling and streak`.

### Task 4: Vỏ ứng dụng + bản đồ lộ trình

**Files:**
- Create: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/components/RoadmapMap.tsx`, `src/lib/progress.ts`
- Test: `tests/progress.test.ts`

**Interfaces:**
- Consumes: `UNITS`, `db.progress`, `getSettings`, `computeStreak`.
- Produces: `isUnlocked(unit: Unit, progress: Record<string, UnitProgress>, unlockAll: boolean): boolean`. Bài đầu tiên của cấp 0 luôn mở. Các bài khác mở khi bài trước đó (theo `level`, `order`) có `bestScore ≥ 0.8`. Hàm `saveQuizScore(unitId: string, score: number): Promise<void>` giữ điểm cao nhất.
- Giao diện: thanh điều hướng dưới (trên điện thoại) / bên (trên máy tính) gồm Trang chủ · Ôn tập · Bộ từ · Tạo phiếu · Cài đặt. Trang chủ có: streak, tiến độ mục tiêu ngày, số thẻ đến hạn và bản đồ các bài dạng đường zig-zag (xong ✓ / đang học / 🔒). Hỗ trợ chế độ tối và cỡ chữ theo Settings.

- [ ] **Step 1: Viết test lỗi** cho `isUnlocked`: bài đầu mở; bài 2 khoá khi bài 1 đạt 0.7; mở khi đạt 0.8; `unlockAll` mở tất cả; bài đầu cấp 1 mở khi bài cuối cấp 0 đạt 0.8.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết `progress.ts`, layout và trang chủ.
- [ ] **Step 4:** `npm test` → PASS. `npm run dev`, mở `/` và kiểm tra bằng mắt: bản đồ hiện đủ các cấp, chỉ bài đầu tiên được mở.
- [ ] **Step 5:** Commit `feat: app shell and roadmap`.

### Task 5: Học flashcard + Ôn hôm nay + phát âm

**Files:**
- Create: `src/components/Flashcard.tsx`, `src/components/WordImage.tsx`, `src/lib/tts.ts`, `src/app/learn/[unitId]/page.tsx` (giai đoạn "Học"), `src/app/review/page.tsx`

**Interfaces:**
- Consumes: `review`, `newCard`, `logActivity`, `db.cards`.
- Produces: `speak(text: string): void`, `hasKoreanVoice(): Promise<boolean>` (chờ sự kiện `voiceschanged`, quá 1 giây thì trả false).
- Produces: `<WordImage word={Word} size={number} />`. Có `word.image` thì hiện ảnh. Chưa có thì hiện thẻ màu (màu chọn theo hash của `id`) ghi `meaning`. Ở Task 9 component này sẽ được nối thêm phần gọi AI.
- Produces: `<Flashcard word onGrade={(g: Grade) => void} showRomanization />`. Mặt trước: chữ Hàn + tranh + nút 🔊. Bấm để lật. Mặt sau: nghĩa, phiên âm, ví dụ. Có 4 nút chấm và nút ⭐ đánh dấu sao.
- Trang `review`: lấy các thẻ có `due ≤ localDate()`. Thẻ chấm `again` được xếp lại cuối hàng trong phiên. Hết thẻ thì hiện màn hình "Xong!".

- [ ] **Step 1:** Viết các component và trang.
- [ ] **Step 2:** Kiểm tra bằng tay: học bài 1 cấp 0, lật thẻ, chấm điểm, xem `db.cards` trong DevTools có `due` đúng. Mở `/review` thấy thẻ chấm `again`. Tắt giọng Hàn (dùng trình duyệt không có) thì nút 🔊 ẩn và có dòng hướng dẫn.
- [ ] **Step 3:** `npm run build` → thành công.
- [ ] **Step 4:** Commit `feat: flashcards, daily review, tts`.

### Task 6: Bộ sinh bài tập (không AI) + trình làm bài + kiểm tra mở khoá

**Files:**
- Create: `src/lib/rng.ts`, `src/lib/answer.ts`, `src/lib/exercises.ts`, `src/components/ExercisePlayer.tsx`, `src/components/ExercisePicker.tsx`, `src/app/practice/page.tsx`, `src/components/exercises/{Mcq,Match,Scramble,ListenWrite,PictureWrite,Cloze,Reading}.tsx`
- Modify: `src/app/learn/[unitId]/page.tsx` (thêm giai đoạn Luyện tập → Kiểm tra)
- Test: `tests/exercises.test.ts`, `tests/answer.test.ts`

**Interfaces:**
- Produces (`exercises.ts`):
```ts
export type ExerciseType = 'mcq' | 'match' | 'scramble' | 'listen-write' | 'picture-write' | 'cloze' | 'reading' | 'trace';
export type Exercise =
  | { type: 'mcq'; word: Word; direction: Direction; options: string[]; answer: number }
  | { type: 'match'; pairs: Word[] }
  | { type: 'scramble'; word: Word; tiles: string[] }
  | { type: 'listen-write'; word: Word }
  | { type: 'picture-write'; word: Word }
  | { type: 'cloze'; word: Word; sentence: string }
  | { type: 'reading'; passage: string; questions: { q: string; options: string[]; answer: number }[] }
  | { type: 'trace'; text: string };
export type Direction = 'ko-vi' | 'vi-ko';   // Hàn→Việt: đề tiếng Hàn, chọn nghĩa; Việt→Hàn: ngược lại
export type Section = { type: ExerciseType; count: number };
export type PracticeConfig = {
  source: { kind: 'deck'; deckId: string; wordIds?: string[] } | { kind: 'starred' } | { kind: 'due' } | { kind: 'mistakes' };
  sections: Section[];                 // người dùng chọn dạng bài + số câu từng dạng
  direction: Direction | 'mixed';
  order: 'grouped' | 'shuffled';       // theo từng dạng hoặc trộn lẫn
  seed: number;
};
export function availableTypes(words: Word[]): ExerciseType[];
export function generateExercises(words: Word[], sections: Section[], opts: { seed: number; direction?: Direction | 'mixed'; order?: 'grouped' | 'shuffled' }): Exercise[];
```
  - Số câu mỗi dạng từ 1 đến 50. Nếu số câu lớn hơn số từ thì quay vòng lại danh sách từ (đã trộn), không lặp cùng một từ 2 câu liền nhau. Với `match`, `count` là số nhóm nối.
  - `mistakes` = các từ trả lời sai trong 14 ngày qua, lưu ở `db.kv['mistakes']` dưới dạng `{ wordId, date }[]`. `ExercisePlayer` ghi lại mỗi lần sai.
  - `availableTypes`: `mcq` khi ≥ 2 từ; `match` khi ≥ 2 từ; `scramble` cho từ có ≥ 2 âm tiết; `picture-write` chỉ cho từ có `image`; `cloze` chỉ cho từ có `cloze`; `listen-write` và `trace` luôn có. `reading` chỉ được tạo từ kết quả AI (Task 9), không đi qua hàm này.
  - `mcq` lấy tối đa 3 phương án nhiễu từ cùng bộ, nên có `min(4, n)` lựa chọn. `match` mỗi nhóm tối đa 6 cặp. `scramble`: nếu trộn ra trùng thứ tự gốc thì trộn lại.
  - `rng.ts`: `mulberry32(seed)` + `shuffle<T>(arr: T[], rand: () => number): T[]`. Cùng seed → cùng đề (dùng để in nhiều bản khác nhau và in đáp án khớp với đề).
- Produces (`answer.ts`): `normalizeKo(s: string): string` (NFC, trim, gộp khoảng trắng) và `isCorrectKo(input: string, expected: string): boolean`.
- `<ExercisePicker value={Section[]} onChange words={Word[]} allowedTypes? />`: danh sách các dạng bài, mỗi dạng có ô tích và ô nhập số câu (1–50). Dạng không đủ điều kiện thì bị làm mờ và ghi lý do (ví dụ "Cần tạo tranh trước"). Hiện tổng số câu. Có 3 nút chọn nhanh: Nhanh (10 câu), Vừa (20), Đầy đủ (40). Task 11 dùng lại component này.
- Trang `/practice` (Luyện tập tuỳ chọn, mở từ trang chủ, trang bộ từ và trang ôn tập):
  - Nguồn từ: một bộ (chọn cả bộ hoặc tích từng từ) / từ đánh dấu sao / từ đến hạn ôn / từ hay sai.
  - Chọn dạng bài và số câu qua `ExercisePicker`.
  - Chiều Hàn→Việt / Việt→Hàn / trộn lẫn. Thứ tự theo dạng hoặc trộn.
  - Lựa chọn lần trước được nhớ trong `db.kv['lastPractice']`.
  - Cuối bài có nút "Luyện lại các câu sai".
- Bài kiểm tra cuối mỗi bài học **giữ cố định** 10 câu trộn các dạng có sẵn, để tiêu chí mở khoá ≥ 80% công bằng. Chấm xong gọi `saveQuizScore`. Các câu sai được cho thẻ tương ứng về `again`.

- [ ] **Step 1: Viết test lỗi**
```ts
expect(isCorrectKo('  사과 ', '사과')).toBe(true);
expect(isCorrectKo('사과'.normalize('NFD'), '사과')).toBe(true);
expect(isCorrectKo('사가', '사과')).toBe(false);
const words3 = [w('사과'), w('바나나'), w('우유')];
const mcq = generateExercises(words3, [{ type: 'mcq', count: 3 }], { seed: 1 });
expect(mcq.every(e => e.type === 'mcq' && e.options.length === 3)).toBe(true);
expect(availableTypes([w('사과')])).not.toContain('match');
expect(availableTypes(words3)).not.toContain('picture-write');     // chưa có tranh
const s2 = [{ type: 'mcq', count: 3 }] as const;
expect(generateExercises(words3, [...s2], { seed: 42 })).toEqual(generateExercises(words3, [...s2], { seed: 42 })); // cùng seed
// số câu theo từng dạng, kể cả khi nhiều hơn số từ
const mix = generateExercises(words3, [{ type: 'mcq', count: 7 }, { type: 'listen-write', count: 2 }], { seed: 3, order: 'grouped' });
expect(mix.map(e => e.type)).toEqual([...Array(7).fill('mcq'), 'listen-write', 'listen-write']);
expect(mix.slice(0, 7).every((e, i, a) => i === 0 || (e as any).word.id !== (a[i - 1] as any).word.id)).toBe(true);
// chiều Việt→Hàn: các lựa chọn là chữ Hàn
const vk = generateExercises(words3, [{ type: 'mcq', count: 1 }], { seed: 1, direction: 'vi-ko' })[0] as any;
expect(vk.options.every((o: string) => /[가-힣]/.test(o))).toBe(true);
const s = generateExercises([w('바나나')], [{ type: 'scramble', count: 1 }], { seed: 7 })[0] as any;
expect(s.tiles.join('')).not.toBe('바나나');
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết `rng.ts`, `answer.ts`, `exercises.ts`. Viết các component bài tập và `ExercisePlayer`: phản hồi đúng/sai ngay, cuối bài hiện điểm.
- [ ] **Step 4:** `npm test` → PASS. Kiểm tra bằng tay: làm trọn một bài, đạt ≥ 80% thì bài tiếp theo trên bản đồ được mở. Vào `/practice`, chọn 5 câu nối từ + 10 câu trắc nghiệm chiều Việt→Hàn → bài ra đúng số câu và đúng dạng; mở lại trang thì vẫn nhớ lựa chọn cũ.
- [ ] **Step 5:** Commit `feat: exercise engine, player, unit quiz unlock`.

---

## Mốc 2 – Bộ từ riêng (Task 7)

### Task 7: Tải lên bộ từ + quản lý bộ từ

**Files:**
- Create: `src/lib/importVocab.ts`, `src/app/decks/page.tsx`, `src/app/decks/[deckId]/page.tsx`, `src/app/decks/import/page.tsx`, `public/mau-tu-vung.csv`
- Test: `tests/importVocab.test.ts`

**Interfaces:**
- Produces:
```ts
export type ImportRow = { line: number; word?: Omit<Word, 'id'>; error?: string };
export function parseRows(rows: string[][]): ImportRow[];      // hàng 0 = tiêu đề
export function parsePasted(text: string): ImportRow[];        // "한국어 - nghĩa" | "한국어\tnghĩa" | "한국어, nghĩa"
export async function readFile(file: File): Promise<string[][]>; // CSV/XLSX qua SheetJS
```
- Tên cột được chấp nhận (không phân biệt hoa thường, bỏ dấu cách thừa):
  - `korean`: `korean`, `hangul`, `tiếng hàn`, `từ`, `한국어`
  - `meaning`: `meaning`, `nghĩa`, `tiếng việt`, `뜻`
  - Cột tuỳ chọn: `romanization`/`phiên âm`, `example`/`ví dụ`, `english`.
- Kiểm tra từng dòng: dòng trống thì bỏ qua (không tính là lỗi). Thiếu chữ Hàn hoặc nghĩa thì báo `"Thiếu chữ Hàn"` / `"Thiếu nghĩa"`. Từ trùng thì báo `"Trùng với dòng N"`. Cột `korean` không chứa chữ Hàn thì báo `"Không có chữ Hàn"`.
- Trang import: chọn file hoặc dán văn bản → bảng xem trước (dòng lỗi tô đỏ) → đặt tên bộ → Lưu vào `db.decks` với `source:'upload'`, `id` dạng `crypto.randomUUID()`. Trang bộ từ: danh sách bộ có sẵn + bộ tải lên, mỗi bộ có các nút Học flashcard / Luyện tập / Tạo phiếu / Xoá (chỉ với bộ tải lên, có hỏi xác nhận). Nút "AI bổ sung" sẽ thêm ở Task 9.

- [ ] **Step 1: Viết test lỗi**
```ts
const r = parseRows([['\uFEFFTiếng Hàn', 'Nghĩa'], ['사과', 'quả táo'], ['', ''], ['우유', ''], ['사과', 'táo'], ['apple', 'táo']]);
expect(r.filter(x => x.word)).toHaveLength(1);
expect(r.find(x => x.line === 4)?.error).toBe('Thiếu nghĩa');
expect(r.find(x => x.line === 5)?.error).toBe('Trùng với dòng 2');
expect(r.find(x => x.line === 6)?.error).toBe('Không có chữ Hàn');
expect(r.some(x => x.line === 3)).toBe(false);
expect(parsePasted('사과 - quả táo\n우유\tsữa')[1].word).toMatchObject({ korean: '우유', meaning: 'sữa' });
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Cài SheetJS: `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. Viết code và các trang.
- [ ] **Step 4:** `npm test` → PASS. Kiểm tra bằng tay: tải lên file mẫu `.csv` và một file `.xlsx` (xuất từ Excel), học và luyện tập với bộ vừa tải.
- [ ] **Step 5:** Commit `feat: vocab import and deck management`.

---

## Mốc 3 – AI (Task 8–10)

### Task 8: Các API AI phía máy chủ

**Files:**
- Create: `src/server/auth.ts`, `src/server/errors.ts`, `src/server/gemini.ts`, `src/server/cloudflare.ts`, `src/server/imageCache.ts`, `src/app/api/ai/{image,reading,enrich}/route.ts`
- Test: `tests/server.test.ts` (mock `fetch` và SDK)

**Interfaces:**
- `checkPassword(req: Request): boolean`: so sánh header `x-app-password` với `APP_PASSWORD` bằng `timingSafeEqual`.
- `errors.ts`: `class AiError { status: 400 | 401 | 429 | 502; code: 'bad_request' | 'password' | 'quota' | 'upstream' }`, `toResponse(e: unknown): Response`. Lỗi 429 hoặc lỗi quota từ dịch vụ ngoài → `quota`. Lỗi khác → `upstream`. Không bao giờ trả nội dung lỗi gốc (có thể lộ key).
- `cloudflare.ts`: `generateImage(english: string): Promise<Uint8Array>`. Gọi `POST https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell` với body `{ prompt, steps: 4 }`, nhận về `result.image` (base64). **Cần kiểm chứng khi làm:** model có nhận tham số `width`/`height` không. Có thì dùng 512, không thì ghi số tranh/ngày thực tế vào README.
- `imageCache.ts`: `getOrCreateImage(english: string): Promise<string>` (trả URL). Key = `img/${sha256(english.toLowerCase().trim() + STYLE_VERSION)}.jpg`. Dùng `head()` của `@vercel/blob`: đã có thì trả URL, chưa có thì `generateImage` → `put(..., { access: 'public' })`.
- `gemini.ts` (model `gemini-2.5-flash`, `responseMimeType: 'application/json'` + `responseSchema`):
  - `enrichWords(words: {korean: string; meaning: string}[]): Promise<Pick<Word, 'korean' | 'romanization' | 'english' | 'example' | 'exampleVi' | 'cloze'>[]>`, tối đa 30 từ mỗi lần gọi. `cloze` là câu ví dụ có `___` thay cho từ cần điền.
  - `generateReading(words: string[], level: 1 | 2 | 3 | 4): Promise<{ passage: string; translation: string; questions: { q: string; options: string[]; answer: number }[] }>`, gồm 3–5 câu hỏi bằng tiếng Hàn đơn giản.
  - Kiểm tra kết quả trả về (đủ trường, `answer` nằm trong khoảng hợp lệ). Sai thì thử lại 1 lần, vẫn sai thì báo `upstream`.
- Các route (đều `POST`, đều kiểm tra mật khẩu trước, giới hạn kích thước đầu vào):
  - `/api/ai/image`: body `{ english }` (≤ 60 ký tự) → `{ url }`.
  - `/api/ai/enrich`: body `{ words }` (≤ 30) → `{ words }`.
  - `/api/ai/reading`: body `{ words, level }` (≤ 20 từ) → kết quả bài đọc.

- [ ] **Step 1: Viết test lỗi**
```ts
it('401 khi sai mật khẩu', async () => { expect((await POST_image(req({ english: 'apple' }, 'sai'))).status).toBe(401); });
it('429 quota khi Cloudflare trả 429', ...)          // mock fetch → 429, body response === {error:'quota'}
it('không tạo lại tranh đã có trong cache', ...)       // head() trả blob → generateImage không được gọi
it('400 khi english quá 60 ký tự', ...)
it('thử lại 1 lần khi Gemini trả JSON hỏng rồi báo upstream', ...) // mock trả 'not json' 2 lần → 502, gọi đúng 2 lần
it('lỗi upstream không lộ thông báo gốc', ...)          // body không chứa chuỗi lỗi đã mock
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Cài `@google/genai`, `@vercel/blob`. Viết code.
- [ ] **Step 4:** `npm test` → PASS. Gọi thử với key thật: `curl -X POST localhost:3000/api/ai/image -H "x-app-password: ..." -d '{"english":"apple"}'` → nhận URL ảnh xem được.
- [ ] **Step 5:** Commit `feat: password-gated ai routes with image cache`.

### Task 9: Tích hợp AI vào giao diện

**Files:**
- Create: `src/lib/aiClient.ts`, `src/components/PasswordDialog.tsx`
- Modify: `src/components/WordImage.tsx`, `src/app/decks/[deckId]/page.tsx`, `src/app/learn/[unitId]/page.tsx`, `src/components/exercises/Reading.tsx`

**Interfaces:**
- `aiClient.ts`: `aiImage(english: string): Promise<string>`, `aiEnrich(words): Promise<...>`, `aiReading(words: string[], level): Promise<...>`. Mật khẩu lấy từ `db.kv['password']`. Chưa có, hoặc server trả 401, thì mở `PasswordDialog` rồi gọi lại. Lỗi được ném ra là `AiClientError` với thông báo tiếng Việt: password → "Sai mật khẩu", quota → "Hết lượt AI hôm nay, mai thử lại", khác → "AI đang lỗi, thử lại sau".
- `WordImage`: chưa có `word.image` mà có `word.english` thì hiện nút "✨ Tạo tranh". Tạo xong thì lưu `image` vào từ trong `db.decks`. Hàm hỗ trợ `generateDeckImages(deckId: string, onProgress: (done: number, total: number) => void)` tạo lần lượt từng tranh, gặp `quota` thì dừng.
- Trang bộ từ: nút "AI bổ sung thông tin" (chia lô 30 từ, chỉ điền trường còn trống, không ghi đè dữ liệu người dùng đã nhập) và nút "Tạo tranh cho cả bộ" (có thanh tiến độ).
- Giai đoạn luyện tập: thêm "Bài đọc". Bấm vào thì gọi `aiReading(words của bài, level)`, kết quả cache trong `db.kv` với key `reading:${deckId}` (có nút "Tạo bài mới"). Trong bài đọc, chạm vào từ thuộc bộ thì hiện nghĩa. Có nút hiện bản dịch.

- [ ] **Step 1:** Viết code.
- [ ] **Step 2:** Kiểm tra bằng tay với key thật:
  - (a) Lần đầu tạo tranh thì được hỏi mật khẩu, nhập sai thì báo "Sai mật khẩu".
  - (b) Tạo tranh xong, tải lại trang tranh vẫn còn.
  - (c) Bộ tải lên chỉ có `korean` + `meaning`: bấm "AI bổ sung" thì có thêm câu ví dụ, và dạng `cloze` xuất hiện trong luyện tập.
  - (d) Bài đọc hiển thị được, chạm vào từ thấy nghĩa.
  - (e) Đặt tạm `CF_API_TOKEN` sai thì giao diện báo lỗi, không bị trắng trang.
- [ ] **Step 3:** `npm run build` → thành công.
- [ ] **Step 4:** Commit `feat: ai images, enrichment and reading in ui`.

### Task 10: Script tạo sẵn tranh cho nội dung có sẵn

**Files:**
- Create: `scripts/seed-images.ts`, thư mục `public/images/`
- Modify: `src/data/roadmap.ts` (gắn `image: '/images/${id}.webp'` cho từ đã có file), `package.json` (script `"seed:images": "tsx scripts/seed-images.ts"`)

**Interfaces:**
- Consumes: `generateImage` (Task 8), `BUILTIN_DECKS`.
- Script: duyệt các từ có `english` mà chưa có `public/images/${id}.webp` → tạo tranh → dùng `sharp` đổi sang 512×512 WebP chất lượng 80 → ghi file. Có cờ `--redo id1,id2` để tạo lại tranh không đẹp. Gặp quota thì in `"Hết hạn mức hôm nay: đã tạo X/Y, chạy lại ngày mai"` và thoát với mã 0. `roadmap.ts` tự gắn `image` cho từ nào có file trong danh sách sinh lúc build: script ghi thêm `src/data/images.json` (mảng id).
- Các bài Hangul không có tranh.

- [ ] **Step 1:** Cài `tsx`, `sharp` (devDependencies). Viết script.
- [ ] **Step 2:** Chạy `npm run seed:images` → tạo được ảnh và ghi `images.json`. Chạy lại lần nữa → in `đã tạo 0` cho các từ đã có.
- [ ] **Step 3:** Mở web → flashcard cấp 1 hiện tranh. Dạng `picture-write` xuất hiện trong luyện tập.
- [ ] **Step 4:** Commit `feat: seed images for built-in vocabulary` (commit kèm ảnh).

---

## Mốc 4 – Phiếu PDF và hoàn thiện (Task 11–12)

### Task 11: Trình tạo phiếu + trang in A4

**Files:**
- Create: `src/app/worksheet/page.tsx`, `src/app/worksheet/print/page.tsx`, `src/components/worksheet/{WorksheetSection,AnswerKey,GenkoGrid}.tsx`, `src/lib/worksheet.ts`
- Modify: `src/app/globals.css` (thêm `@media print`)
- Test: `tests/worksheet.test.ts`

**Interfaces:**
- Produces:
```ts
export type WorksheetConfig = { deckId: string; wordIds?: string[]; title: string;
  sections: Section[]; direction: Direction | 'mixed'; seed: number; answerKey: boolean };  // không có 'listen-write'
export function encodeConfig(c: WorksheetConfig): string;   // base64url JSON → ?c=
export function decodeConfig(s: string): WorksheetConfig | null;
export function buildWorksheet(words: Word[], c: WorksheetConfig, reading?: ReadingResult): { section: string; instruction: string; items: Exercise[] }[];
```
  - `buildWorksheet` dùng lại `generateExercises` với cùng `seed`. Dạng nào không đủ điều kiện (theo `availableTypes`) thì bỏ phần đó.
- Trang tạo phiếu: chọn bộ từ (có thể chọn một phần) → chọn dạng bài và số câu bằng `ExercisePicker` (`allowedTypes` bỏ `listen-write`) → chiều Hàn→Việt / Việt→Hàn → tiêu đề → nút "Trộn đề" (đổi `seed`) → xem trước → "In / Lưu PDF" (mở `/worksheet/print?c=...`). Nếu có dạng bài đọc thì gọi AI trước rồi đưa kết quả vào `db.kv`, trang in đọc lại từ đó.
- Trang in:
  - `@page { size: A4; margin: 15mm }`. Đầu trang có tiêu đề + "Tên: ______ Ngày: ______".
  - Mỗi phần có tiêu đề kèm hướng dẫn tiếng Việt. Dùng `break-inside: avoid` cho từng câu.
  - Cách trình bày từng dạng:
    - `picture-write`: lưới 3 cột, mỗi ô có tranh 35mm và lưới 원고지 (ô vuông 12mm, số ô = số âm tiết + 1).
    - `match`: hai cột đã trộn, có chấm tròn để nối.
    - `mcq`: khoanh ①②③④.
    - `cloze`: câu kèm dòng trống.
    - `scramble`: các âm tiết đóng khung + lưới viết.
    - `reading`: đoạn văn cỡ chữ lớn + câu hỏi + dòng kẻ.
    - `trace`: chữ màu xám nhạt cỡ 14mm, 1 ô chữ mẫu + 7 ô tô.
  - Trang đáp án nằm sau `break-before: page`.
  - Chờ mọi `<img>` tải xong (`Promise.all` theo `img.decode()`) rồi mới tự gọi `window.print()`. Có nút in thủ công dự phòng.

- [ ] **Step 1: Viết test lỗi**
```ts
expect(decodeConfig(encodeConfig(cfg))).toEqual(cfg);
expect(decodeConfig('rác')).toBeNull();
const ws = buildWorksheet(words3NoImage, { ...cfg, sections: [{ type: 'picture-write', count: 3 }, { type: 'mcq', count: 3 }] });
expect(ws.map(s => s.section)).toEqual(['mcq']);           // bỏ phần tranh khi chưa có ảnh
expect(buildWorksheet(words, cfg)).toEqual(buildWorksheet(words, cfg)); // cùng seed → cùng đề
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** `npm test` → PASS. Kiểm tra bằng tay trên Chrome: in phiếu 4 dạng bài ra PDF.
  - Chữ Hàn hiển thị đúng, tranh màu đầy đủ.
  - Không có câu nào bị cắt ngang giữa hai trang.
  - Trang đáp án nằm riêng và khớp với đề.
  - Bấm "Trộn đề" thì ra đề khác.
- [ ] **Step 5:** Commit `feat: printable a4 worksheets with answer key`.

### Task 12: Cài đặt, thống kê, sao lưu, triển khai

**Files:**
- Create: `src/app/settings/page.tsx`, `src/lib/backup.ts`, `README.md`
- Test: `tests/backup.test.ts`

**Interfaces:**
- Produces: `exportBackup(): Promise<Blob>` (JSON `{ version: 1, exportedAt, decks (chỉ bộ upload), cards, progress, days, settings }`; không xuất mật khẩu) và `importBackup(file: File): Promise<void>` (kiểm tra `version === 1` cùng cấu trúc, sai thì ném lỗi "File sao lưu không hợp lệ"; ghi đè trong một transaction).
- Trang cài đặt:
  - Mục tiêu mỗi ngày, chế độ sáng/tối, cỡ chữ (90–130%), bật/tắt phiên âm, "Mở khoá tất cả bài" (cho người đã biết tiếng Hàn).
  - Thống kê: tổng số từ đã học, streak, lịch 12 tuần dạng ô màu lấy từ `db.days`.
  - Sao lưu: tải file / khôi phục từ file (hỏi xác nhận trước khi ghi đè). Nút "Quên mật khẩu đã lưu".
- README (tiếng Việt):
  - Chạy dự án trên máy.
  - Lấy key Gemini (AI Studio) và tạo token Cloudflare Workers AI (quyền `Workers AI: Read`/`Edit`).
  - Tạo Vercel Blob store, khai báo biến môi trường, deploy lên Vercel, chạy `seed:images`.
  - ⚠️ **Không bật thanh toán** trên Google AI Studio và Cloudflare, để giữ chặn cứng chi phí. Ghi chú: dữ liệu gửi lên Gemini gói miễn phí có thể được Google dùng.

- [ ] **Step 1: Viết test lỗi**
```ts
it('xuất rồi nhập lại giữ nguyên dữ liệu', ...)         // seed db → export → clear → import → so sánh bảng
it('file sai version báo lỗi tiếng Việt', async () => {
  await expect(importBackup(fileOf({ version: 99 }))).rejects.toThrow('File sao lưu không hợp lệ');
});
it('không xuất mật khẩu', ...)                          // JSON không chứa key 'password'
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết code và README.
- [ ] **Step 4:** `npm test` → PASS. `npm run build` → thành công. Deploy lên Vercel, mở bằng điện thoại và học thử một bài.
- [ ] **Step 5:** Commit `feat: settings, stats, backup, deploy docs`.
