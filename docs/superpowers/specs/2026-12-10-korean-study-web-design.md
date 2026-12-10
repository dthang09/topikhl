# Thiết kế: Web học tiếng Hàn (kiểu ForumFlash)

## 1. Mục đích
Web tự học tiếng Hàn cho **bạn và bạn bè**, có lộ trình bắt đầu từ con số 0 (Hangul) và lên dần các cấp độ TOPIK. Tham khảo ForumFlash: flashcard, lộ trình học, ôn tập ngắt quãng, streak. Điểm khác biệt là có **AI tự tạo bài tập**: tranh màu, bài đọc, câu ví dụ. Bài tập **in ra được thành phiếu PDF** có chỗ để làm.

## 2. Mục tiêu / Không làm / Thất bại nếu
**Mục tiêu**
- Người mới hoàn toàn học được Hangul rồi học tiếp lên các bài từ vựng theo cấp độ.
- Từ bất kỳ bộ từ nào (có sẵn hoặc tự tải lên), tạo được nhiều dạng bài tập để làm trên web hoặc in ra phiếu PDF.
- Bạn bè mở link, nhập mật khẩu chung là dùng được ngay, không cần tài khoản.

**Không làm (bản đầu)**
- Tài khoản, đồng bộ tiến độ giữa các thiết bị qua máy chủ. Thay vào đó có nút xuất/nhập file sao lưu.
- Ứng dụng di động gốc. Bản đầu là web responsive, dùng tốt trên điện thoại.
- Module ngữ pháp đầy đủ, chấm điểm phát âm, linh vật/mascot. Để dành cho bản sau.
- Giao diện đa ngôn ngữ. Chỉ có tiếng Việt.

**Thất bại nếu**
- Chi phí AI tăng mất kiểm soát.
- Phiếu PDF bị lỗi font chữ Hàn hoặc không có chỗ viết.
- Người mới mở web không biết bắt đầu từ đâu.

## 3. Ràng buộc
- **Dùng chung key AI** của chủ web. Key nằm trên máy chủ, không bao giờ gửi xuống trình duyệt.
- **Key Gemini chưa bật thanh toán.** Gói miễn phí của Gemini API không cho tạo ảnh, nhưng người dùng vẫn muốn tranh đẹp. Vì vậy tranh lấy từ **Cloudflare Workers AI (FLUX.1 schnell), gói miễn phí**. Toàn bộ hệ thống chạy miễn phí 0đ.
- Không có tài khoản. Tiến độ, bộ từ và tranh đã tạo lưu trong trình duyệt của từng người (IndexedDB).
- Hosting miễn phí (Vercel free tier).

## 4. Các phương án đã cân nhắc
| Phương án | Đánh đổi | Kết quả |
|---|---|---|
| A. Chỉ chạy trên trình duyệt, mỗi người tự dán key | Không cần máy chủ, nhưng bạn bè phải tự tạo key | Loại, vì người dùng muốn dùng key chung |
| **B. Next.js + API route trên Vercel giữ key chung** | Có máy chủ nhỏ (miễn phí), key được an toàn, bạn bè dùng ngay | **Đã chọn** |

**Nguồn tranh (khi key Gemini chưa bật thanh toán)**

| Phương án | Đánh đổi | Kết quả |
|---|---|---|
| Bật thanh toán Gemini | Tranh đẹp nhất, nhưng tốn tiền và có rủi ro chi phí | Loại, vì người dùng chưa bật thanh toán |
| Chỉ dùng bộ emoji 3D/minh hoạ có sẵn | Miễn phí, đẹp, nhưng chỉ có ~1.500 biểu tượng, không phủ hết từ tải lên | Loại |
| **Cloudflare Workers AI (FLUX) gói miễn phí** | Miễn phí ~230 tranh/ngày, vẽ được mọi từ, hết lượt thì tự dừng | **Đã chọn** |

## 5. Những điều người dùng đã quyết
- Người dùng: bản thân và bạn bè, không cần tài khoản.
- AI: dùng API key chung.
- PDF: trông như **phiếu bài tập**, có chỗ để làm.
- Phải có chế độ cho người mới bắt đầu và lộ trình học theo cấp độ.
- Có tải file từ vựng lên để tạo bài tập.

## 6. Thiết kế

### 6.1 Kiến trúc *(lựa chọn của tôi)*
- **Next.js (App Router) + TypeScript + Tailwind**, triển khai trên Vercel.
- **API route** (`/api/ai/*`) là nơi duy nhất cầm `GEMINI_API_KEY`:
  - `image`: tạo tranh minh hoạ cho một từ bằng **Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell`**, kích thước 512×512, 4 bước (khi viết tài liệu này, mỗi tranh tốn khoảng 43/10.000 neuron miễn phí mỗi ngày, tức ~230 tranh/ngày). Phong cách cố định: "flat, colorful, cute illustration, white background, no text". Cần biến môi trường `CF_ACCOUNT_ID` và `CF_API_TOKEN`.
  - `reading` và `enrich` dùng **Gemini Flash gói miễn phí**. Lưu ý: dữ liệu gửi lên gói miễn phí có thể được Google dùng để cải thiện sản phẩm, và có giới hạn số lần gọi mỗi phút/ngày.
  - `reading`: soạn bài đọc ngắn từ danh sách từ, theo cấp độ, kèm câu hỏi đọc hiểu.
  - `enrich`: bổ sung phiên âm, nghĩa tiếng Việt, câu ví dụ và câu đục lỗ cho các từ còn thiếu thông tin.
- **Bảo vệ chi phí**
  - Mật khẩu chung (`APP_PASSWORD`, đặt trong biến môi trường) **chỉ khoá các tính năng AI**. Các phần không dùng AI ai có link cũng dùng được. Mỗi request gọi AI phải gửi kèm mật khẩu, máy chủ kiểm tra rồi mới gọi Gemini. *(lựa chọn của tôi)*
  - **Bộ nhớ tranh dùng chung** trên Vercel Blob, đặt tên theo hash của (từ + phong cách). Từ nào đã có tranh thì trả luôn, không gọi AI lại. Bạn bè học cùng từ thì dùng chung tranh.
  - **Giới hạn chi phí:** cả hai dịch vụ đều dùng gói miễn phí và **tự chặn khi hết hạn mức**, nên không thể phát sinh chi phí. Không cần bộ đếm Upstash nữa. Khi dịch vụ trả lỗi hết hạn mức (429), web báo "Hết lượt AI hôm nay, mai thử lại". README cảnh báo: **không bật thanh toán** trên hai tài khoản này nếu chưa có giới hạn chi tiêu. *(lựa chọn của tôi)*
- **Nguồn tranh** *(lựa chọn của tôi)*: tranh cho dữ liệu có sẵn được **tạo sẵn một lần bằng script** rồi commit thẳng vào `public/images` (khoảng 300 ảnh WebP nhỏ). Script tự bỏ qua những từ đã có tranh, nên chạy rải ra 1–2 ngày để không vượt hạn mức miễn phí. Người dùng xem lại từng tranh và tạo lại tranh nào không đẹp. Bộ từ tải lên thì tạo tranh **khi mở từ đó hoặc khi in phiếu**, kèm nút "Tạo tranh cho cả bộ" (vẫn tính vào giới hạn ngày). Từ chưa có tranh, hoặc từ trừu tượng, thì hiện thẻ màu ghi nghĩa tiếng Việt. Riêng bài "nhìn tranh → viết" chỉ dùng những từ đã có tranh.
- **Phát âm** *(lựa chọn của tôi)*: nếu máy không có giọng `ko-KR` thì ẩn bài nghe và hiện hướng dẫn cài giọng tiếng Hàn. Bản đầu chưa có TTS dự phòng từ máy chủ.
- Dữ liệu phía người dùng nằm trong IndexedDB (thư viện `idb` hoặc `Dexie`), gồm: bộ từ, tiến độ ôn tập (SRS), streak, cache bài đọc đã tạo.
- Phát âm dùng **Web Speech API (`ko-KR`)** có sẵn trong trình duyệt, miễn phí, không tốn AI.

### 6.2 Lộ trình học
- **Cấp 0 – Hangul:** nguyên âm, phụ âm, ghép âm tiết, patchim (phụ âm cuối). Có bài nghe và chọn chữ, bài ghép chữ, phiếu tập viết (chữ mờ để tô theo; bản đầu chưa hiển thị thứ tự nét).
- **Cấp 1–2 (sơ cấp, TOPIK I)** và **Cấp 3–4 (trung cấp)**: chia thành các chủ đề như chào hỏi, số đếm, gia đình, đồ ăn, thời gian, mua sắm… Mỗi chủ đề có khoảng 10–15 từ.
- Mỗi bài theo trình tự: Học flashcard → Luyện tập (2–3 dạng bài) → Kiểm tra nhanh. Đạt ≥ 80% thì mở khoá bài tiếp theo.
- Bản đồ lộ trình hiển thị trực quan: bài đã xong, bài đang học, bài còn khoá. Có mục tiêu hằng ngày (ví dụ 10 từ hoặc 15 phút) và streak.
- Dữ liệu lộ trình và từ vựng có sẵn là file JSON nằm trong mã nguồn.

### 6.3 Flashcard và ôn tập
- Mặt trước: chữ Hàn + tranh + nút phát âm. Mặt sau: nghĩa, phiên âm, câu ví dụ.
- Ôn tập ngắt quãng theo thuật toán **SM-2 rút gọn** với 4 nút: Quên / Khó / Được / Dễ. Trang "Ôn hôm nay" gom tất cả thẻ đến hạn.
- Có thể đánh dấu sao các từ khó.

### 6.4 Các dạng bài tập (tự sinh từ bất kỳ bộ từ nào)
| Dạng | Trên web | Trên phiếu PDF |
|---|---|---|
| Nhìn tranh → viết từ tiếng Hàn | Ô nhập chữ | Tranh màu + ô kẻ ô vuông (원고지) để viết |
| Nối từ ↔ nghĩa (hoặc ↔ tranh) | Kéo thả / bấm chọn | Hai cột, nối bằng đường kẻ |
| Trắc nghiệm nghĩa | Chọn 1 trong 4 | Khoanh tròn |
| Nghe → viết | Phát âm bằng TTS | Không có (không in được) |
| Điền từ vào câu (câu do AI tạo) | Ô nhập | Dòng trống ____ |
| Sắp xếp âm tiết thành từ | Bấm theo thứ tự | Ô trống |
| Bài đọc + câu hỏi (AI tạo) | Đọc, chạm vào từ để xem nghĩa | Đoạn văn + câu hỏi + dòng kẻ để trả lời |
| Tập viết (Hangul và từ mới) | Không có | Chữ mờ để tô theo + ô trống để viết |

Phương án nhiễu (đáp án sai) trong trắc nghiệm và bài nối lấy ngẫu nhiên từ cùng bộ từ, không cần gọi AI.

**Luyện tập tuỳ chọn** (trên web, và giống như vậy khi tạo phiếu): người dùng tự chọn
- nguồn từ: một bộ (cả bộ hoặc chọn từng từ), từ đánh dấu sao, từ đến hạn ôn, từ hay sai;
- dạng bài và **số câu cho từng dạng** (1–50), có nút chọn nhanh 10 / 20 / 40 câu;
- chiều Hàn→Việt, Việt→Hàn hoặc trộn lẫn; thứ tự theo dạng hoặc trộn.

Web nhớ lựa chọn lần trước. Cuối bài có nút "Luyện lại các câu sai". Bài kiểm tra mở khoá cuối mỗi bài học thì giữ cố định 10 câu.

### 6.5 Tải lên bộ từ vựng
- Nhận file **CSV / XLSX** (dùng thư viện SheetJS), hoặc dán văn bản theo dạng mỗi dòng `한국어 - nghĩa`.
- Cột bắt buộc: `korean`, `meaning`. Cột tuỳ chọn: `romanization`, `example`, `level`. Có file mẫu để tải về.
- Sau khi tải lên, hiện bảng xem trước, kiểm tra dòng lỗi và từ trùng. Có nút "AI bổ sung thông tin còn thiếu".
- Bộ từ tải lên trở thành một "bộ thẻ" riêng: học flashcard, làm bài tập và in phiếu giống hệt bộ có sẵn.

### 6.6 Tạo phiếu bài tập và xuất PDF
- Trình tạo phiếu: chọn bộ từ (hoặc một phần bộ) → chọn dạng bài và số câu → xem trước khổ A4 → **In / Lưu PDF**.
- Cách tạo PDF: trang HTML riêng có CSS in ấn (`@page A4`), rồi dùng lệnh in của trình duyệt. Font Noto Sans KR → chữ Hàn hiển thị chuẩn, không phải nhúng font vào thư viện PDF.
- Phiếu gồm: tiêu đề, dòng Tên / Ngày, hướng dẫn cho từng phần, ô làm bài rộng rãi. **Trang đáp án** in riêng ở cuối (có thể tắt).
- Có thể trộn đề (đổi thứ tự câu) để in nhiều bản khác nhau.

### 6.7 Các tính năng khác
- Thống kê: số từ đã học, streak, lịch các ngày đã học.
- Cài đặt: chế độ sáng/tối, cỡ chữ, bật/tắt phiên âm, mục tiêu mỗi ngày.
- **Xuất/nhập file sao lưu (JSON)** để chuyển tiến độ sang máy khác.

### 6.8 Giao diện
- Tươi sáng, thân thiện, kiểu thẻ bo góc. Ưu tiên dùng tốt trên điện thoại.
- Thanh điều hướng: Trang chủ (lộ trình) · Ôn tập · Bộ từ · Tạo phiếu · Cài đặt.

## 7. Để người xây dựng tự quyết
- Chọn model Gemini cụ thể và câu prompt chi tiết.
- Danh sách chủ đề và số từ cụ thể trong dữ liệu có sẵn. Mục tiêu: Hangul đầy đủ + khoảng 300 từ sơ cấp ở bản đầu.
- Thư viện UI, cấu trúc thư mục.
- Thông số SM-2 cụ thể.

## 8. Thứ tự triển khai đề xuất
1. Khung dự án, cổng mật khẩu, lưu trữ IndexedDB, dữ liệu có sẵn (Hangul + vài chủ đề sơ cấp).
2. Flashcard + SRS + lộ trình + streak.
3. Các dạng bài tập không cần AI: nối từ, trắc nghiệm, sắp xếp, nghe-viết.
4. Tải lên bộ từ.
5. Các tính năng AI: tranh (có Blob cache), câu ví dụ / điền từ, bài đọc.
6. Trình tạo phiếu và in PDF.
7. Thống kê, cài đặt, sao lưu, hướng dẫn triển khai lên Vercel.
