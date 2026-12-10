# Học Tiếng Hàn — Lộ trình TOPIK I

Ứng dụng web học tiếng Hàn miễn phí dành cho người Việt, không cần đăng ký tài khoản. Toàn bộ tiến độ học, bộ từ riêng và cài đặt được lưu trực tiếp trên trình duyệt (IndexedDB) và có thể sao lưu/khôi phục bằng file `.json` để chuyển giữa các máy.

## 1. Tính năng chính

- **Lộ trình học theo chặng (Roadmap):** Bắt đầu từ bảng chữ cái **Hangul** (nguyên âm, phụ âm, ghép chữ, bảng chữ cái đầy đủ) đến **300 từ vựng TOPIK Cấp 1–2** chia theo chủ đề. Mở khoá bài tiếp theo bằng bài kiểm tra ngắn (hoặc bật *Mở khoá tất cả bài* trong Cài đặt nếu bạn đã biết cơ bản).
- **Flashcard thông minh (SM-2) & Phát âm:** Lật thẻ học từ kèm ví dụ, tranh minh hoạ, phát âm tiếng Hàn (Web Speech API) và lịch ôn tập ngắt quãng (Spaced Repetition) tại trang **Ôn tập**.
- **7 dạng bài tập luyện tập:** Trắc nghiệm nghĩa, Nghe & gõ lại, Nhìn tranh gõ từ, Điền từ vào chỗ trống, Nối cặp từ, Sắp xếp chữ/câu, và **Đọc hiểu AI** theo cấp độ TOPIK 1–4.
- **Nhập bộ từ riêng (CSV / Excel):** Tải lên file `.csv` / `.xlsx` hoặc dán danh sách từ vựng cá nhân, tự động làm giàu ví dụ/phiên âm bằng Gemini AI và tạo tranh minh hoạ bằng Cloudflare Workers AI.
- **Tạo phiếu bài tập in A4 (PDF):** Chọn bộ từ và dạng bài (ô luyện viết Genko, nối từ, trắc nghiệm, điền từ, đáp án tách trang), xuất in A4 chuẩn từ trình duyệt.
- **Thống kê, chuỗi ngày học & Sao lưu:** Theo dõi chuỗi ngày học (streak), lịch hoạt động 12 tuần (84 ngày), tuỳ chỉnh sáng/tối, cỡ chữ 90%–130%, phiên âm và sao lưu/khôi phục file JSON (không bao giờ xuất mật khẩu AI).

---

## 2. Chạy ứng dụng trên máy cá nhân

### Yêu cầu
- Node.js 20 trở lên (khuyến nghị Node.js 20 LTS hoặc 22 LTS)
- `npm`

### Các bước cài đặt

```bash
# 1. Cài đặt thư viện
npm install

# 2. Tạo file biến môi trường cục bộ .env.local (xem mục 3 bên dưới)
# (Nếu chỉ học Hangul, 300 từ có sẵn, Flashcard, luyện tập cơ bản và in phiếu,
#  bạn vẫn có thể chạy app mà chưa cần cấu hình AI.)

# 3. Chạy môi trường phát triển
npm run dev
```

Mở trình duyệt tại [http://localhost:3000](http://localhost:3000).

### Các lệnh kiểm tra chất lượng

```bash
# Chạy toàn bộ unit test (Vitest)
npm test

# Kiểm tra lint (ESLint)
npm run lint

# Build bản production để kiểm tra lỗi biên dịch
npm run build
```

---

## 3. Hướng dẫn lấy 5 biến môi trường miễn phí (0đ)

Tạo file `.env.local` ở thư mục gốc của dự án với nội dung:

```env
GEMINI_API_KEY=...
CF_ACCOUNT_ID=...
CF_API_TOKEN=...
BLOB_READ_WRITE_TOKEN=...
APP_PASSWORD=...
```

> **Lưu ý:** Không commit file `.env.local` lên GitHub (file này đã được `.gitignore` bỏ qua).

### 3.1. `GEMINI_API_KEY` (Google AI Studio — dùng cho làm giàu từ vựng & tạo bài đọc hiểu)
1. Truy cập [Google AI Studio](https://aistudio.google.com/) và đăng nhập bằng tài khoản Google.
2. Chọn **Get API key** → **Create API key** → chọn dự án (hoặc tạo dự án mới).
3. Sao chép khoá API dán vào `GEMINI_API_KEY`.
4. **Không** bật thanh toán (Billing) để dùng gói miễn phí 0đ.

### 3.2. `CF_ACCOUNT_ID` và `CF_API_TOKEN` (Cloudflare Workers AI — dùng để vẽ tranh minh hoạ)
1. Đăng ký / đăng nhập tài khoản miễn phí tại [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. **Lấy `CF_ACCOUNT_ID`:** Trên thanh địa chỉ trình duyệt khi ở trang chủ Dashboard (`https://dash.cloudflare.com/<ACCOUNT_ID>/...`) hoặc ở mục **Account Home → Account ID** (cột bên phải), sao chép chuỗi Account ID.
3. **Lấy `CF_API_TOKEN`:**
   - Vào **My Profile → API Tokens** (hoặc **Manage Account → Account API Tokens**) → **Create Token**.
   - Chọn **Create Custom Token**.
   - Ở mục **Permissions**, thêm quyền: `Account` → `Workers AI` → `Edit` (hoặc cấp cả `Read` và `Edit`).
   - Nhấn **Continue to summary** → **Create Token**, sau đó sao chép token (chỉ hiển thị một lần) dán vào `CF_API_TOKEN`.

### 3.3. `BLOB_READ_WRITE_TOKEN` (Vercel Blob — dùng để lưu cache ảnh AI cho bộ từ người dùng tải lên)
1. Đăng nhập [Vercel Dashboard](https://vercel.com/) và chọn dự án của bạn (sau khi import repo ở mục 4).
2. Vào tab **Storage** → **Create Database** → chọn **Blob** (gói Hobby miễn phí).
3. Đặt tên store (ví dụ `topik-images`) và kết nối vào dự án.
4. Vào mục **Quickstart / .env.local** trong Blob Store để sao chép `BLOB_READ_WRITE_TOKEN` (khi deploy trên Vercel, biến này sẽ tự động được gắn vào dự án).

### 3.4. `APP_PASSWORD` (Mật khẩu chung cho tính năng AI)
- Tự đặt một mật khẩu bất kỳ (ví dụ một chuỗi dễ nhớ để chia sẻ cho bạn bè/người học cùng dùng).
- Khi người dùng bấm các nút AI trên web, ứng dụng sẽ hỏi mật khẩu này một lần và lưu cục bộ trong trình duyệt. Có thể xoá bất cứ lúc nào tại trang **Cài đặt → Mật khẩu AI → Quên mật khẩu đã lưu**.

---

## 4. Hướng dẫn triển khai (Deploy) lên Vercel

1. Đẩy mã nguồn lên GitHub repository: `https://github.com/dthang09/topikhl.git`
2. Truy cập [Vercel Dashboard](https://vercel.com/) → **Add New… → Project**.
3. Chọn **Import** kho lưu trữ `dthang09/topikhl`.
4. Ở bước **Configure Project**, mở mục **Environment Variables** và khai báo đủ 5 biến:
   - `GEMINI_API_KEY`
   - `CF_ACCOUNT_ID`
   - `CF_API_TOKEN`
   - `BLOB_READ_WRITE_TOKEN` *(có thể tạo Vercel Blob Store ngay sau lần deploy đầu rồi Redeploy)*
   - `APP_PASSWORD`
5. Nhấn **Deploy**. Sau khi build xong, bạn có thể chia sẻ đường link `.vercel.app` cho mọi người vào học ngay.

---

## 5. Tạo sẵn tranh minh hoạ cho 300 từ vựng có sẵn

Để 300 từ vựng Cấp 1–2 hiển thị tranh tức thì mà không tốn lượt AI của người dùng khi học, bạn chạy script tạo ảnh một lần trên máy rồi commit ảnh vào repo:

1. Đảm bảo file `.env.local` đã có `CF_ACCOUNT_ID` và `CF_API_TOKEN`.
2. Chạy lệnh:

```bash
npm run seed:images
```

- Ảnh sẽ được nén WebP và lưu vào `public/images/<id>.webp`, đồng thời cập nhật danh sách tại `src/data/images.json`.
- Script tự động **bỏ qua** các từ đã có ảnh. Nếu chạm giới hạn miễn phí trong ngày của Cloudflare, script sẽ dừng an toàn — hôm sau chạy lại `npm run seed:images` sẽ tiếp tục từ chỗ dở.
- Nếu muốn vẽ lại một vài từ chưa ưng ý, truyền tham số `--redo`:

```bash
npm run seed:images -- --redo w001,w015
```

3. Sau khi hoàn tất, commit thư mục `public/images` và `src/data/images.json` lên GitHub để Vercel tự động cập nhật:

```bash
git add public/images src/data/images.json
git commit -m "chore: add seeded vocabulary illustrations"
git push
```

---

## 6. ⚠️ Cảnh báo chi phí & Quyền riêng tư

- **KHÔNG bật thanh toán (Billing)** trên **Google AI Studio** và **Cloudflare** nếu bạn chưa thiết lập giới hạn chi tiêu cứng. Khi giữ nguyên gói miễn phí (không gắn thẻ thanh toán), nhà cung cấp sẽ tự động chặn khi hết hạn mức miễn phí trong ngày/tháng, đảm bảo chi phí luôn là **0đ**.
- **Quyền riêng tư dữ liệu Gemini gói miễn phí:** Theo chính sách của Google AI Studio ở gói miễn phí, nội dung gửi lên Gemini API (danh sách từ vựng cần làm giàu ví dụ hoặc từ để tạo bài đọc hiểu) có thể được Google sử dụng để cải thiện sản phẩm. **Không nhập thông tin cá nhân nhạy cảm** vào các bộ từ gửi lên AI.
- **Bảo mật mật khẩu AI:** Mật khẩu AI chỉ dùng để hạn chế người lạ tiêu tốn hạn mức miễn phí của bạn, được lưu cục bộ trong trình duyệt và **không bao giờ** được xuất ra file sao lưu `.json`.
