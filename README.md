# MetroGo Hà Nội – đặt vé tàu điện

Ứng dụng web đặt vé tàu điện: giao diện HTML/CSS/JS thuần (không build) + backend Node.js tùy chọn lưu dữ liệu vào SQLite.

## Chạy
- **Có backend (dữ liệu dùng chung, phiên đăng nhập phía máy chủ):** `npm start` hoặc `start-server.bat` (Node 22.13+, không cần cài thư viện) rồi mở http://localhost:3000. Dữ liệu lưu ở `data/metro.db` (SQLite, đã nằm trong `.gitignore`).
- **Không backend (chế độ demo cũ):** mở `index.html` (hoặc `start.bat`). Giao diện tự dò `/api/health`; không thấy máy chủ thì dữ liệu nằm trong `localStorage` như trước (đây là chế độ đang chạy trên Vercel).
- Kiểm thử: `node --test test/core.test.js test/features.test.js test/flow.test.js` (Node 22.13+; riêng `server.test.js` cần SQLite tích hợp, 3 file còn lại chạy được trên Node 20). Hoặc `npm test`.
- CSDL tham chiếu: `db/schema.sql`, `db/seed.sql`, `db/demo.sql` (SQLite). Ứng dụng web lưu dữ liệu trong `localStorage`; schema SQL mô tả mô hình tương ứng khi có backend.

## Tài khoản ban đầu
- Quản trị: `admin@hanoimetro.vn` / `admin123` (hãy đổi mật khẩu sau lần đăng nhập đầu).
- Hành khách: tự đăng ký tại `#/register`.

## Luồng chính
Đăng ký → xác minh OTP → đăng nhập → tìm chuyến → chọn giờ dự kiến → nhập hành khách → xem lại và đồng ý điều khoản → chọn phương thức thanh toán → thanh toán mô phỏng → nhận vé điện tử có mã QR.
Vé chỉ chuyển sang `ACTIVE` (và chỉ khi đó mới có mã QR) sau khi giao dịch thanh toán được xác nhận thành công.

## OTP và hộp thư dev
OTP **không bao giờ** hiển thị trên trang công khai, không nằm trong HTML/JS/console, và chỉ được lưu dưới dạng băm (muối + SHA-256). Việc "gửi" OTP đi qua `svc.mailer`:
- Ở bản demo (không backend luôn bật; có backend thì theo `DEV_OUTBOX`), cả email lẫn SMS đều hiện "tin nhắn" chứa mã ngay trên trang xác minh, đồng thời mã được ghi vào **hộp thư dev** tại `#/dev/outbox` (khóa `metro-dev-outbox`).
- Ở môi trường thật, `svc.mailer` là điểm cần thay bằng dịch vụ email/SMS; trang `#/dev/outbox` tự tắt.
OTP gồm 6 số, hiệu lực 5 phút, tối đa 5 lần nhập sai, gửi lại cách nhau 30 giây, tối đa 5 lần/giờ cho mỗi người nhận.

## Thanh toán mô phỏng (sandbox)
Bộ mô phỏng nằm riêng ở `src/payments.js`; nghiệp vụ đặt vé (`src/core.js`) chỉ gọi `Pay.process(...)` và nhận kết quả, nên có thể thay bằng cổng sandbox thật mà không đụng đến luật đặt vé. Không dùng tài khoản/thẻ/mật khẩu/OTP thật; CVV không bao giờ được lưu hay gửi.
- Phương thức: QR chuyển khoản, thẻ ATM nội địa (NAPAS), thẻ quốc tế (3-D Secure), Internet Banking, MoMo, ZaloPay, VNPAY-QR, Thanh toán sau. Quản trị viên bật/tắt từng phương thức, đặt thời hạn thanh toán, hạn giữ chỗ và tài khoản nhận tiền thử nghiệm.
- Kịch bản tất định (công cụ kiểm thử ở trang chọn phương thức): thành công, thất bại, chờ xử lý, hết hạn, hủy, lỗi xác thực.
- Thẻ thử nghiệm: NAPAS `9704 0000 0000 0018` (OK), `…0026` (không đủ số dư), `…0034` (bị khóa); Visa `4111 1111 1111 1111` (OK), `4000 0000 0000 0002` (từ chối); Mastercard `5555 5555 5555 4444`; JCB `3530 1113 3330 0000`; Amex `3782 822463 10005`. OTP sandbox: `123456`.
- Máy trạng thái đặt chỗ: `DRAFT → PENDING_PAYMENT → CONFIRMED | EXPIRED | CANCELLED`, `CONFIRMED → REFUND_PENDING → REFUNDED`. Thanh toán: `CREATED/PENDING/PROCESSING → SUCCESS | FAILED | EXPIRED | CANCELLED`, `REFUNDED`. Chuyển trạng thái được kiểm tra ở `MetroService.transition`; kết quả thanh toán chỉ được áp qua `applyPaymentResult` (idempotent theo mã callback, kiểm tra số tiền và trạng thái đơn).

## Cấu trúc
- `src/crypto.js` – SHA-256, băm mật khẩu có muối, số ngẫu nhiên an toàn. `src/qr.js` – bộ sinh mã QR thật. `src/payments.js` – bộ mô phỏng cổng thanh toán.
- `src/core.js` – nghiệp vụ & kiểm tra (giá, đặt chỗ, thanh toán, hoàn tiền, xác thực, quyền admin). Dùng chung cho giao diện và kiểm thử.
- `src/data.js` – mã ga, địa chỉ, FAQ. `src/ui/` – kit, router, các trang (`pages-auth`, `pages-booking`, `pages-pay`, `pages-account`, `pages-admin`). `css/app.css` – design system.

## Backend (`server/`)
- `server/index.js` chạy nguyên `src/core.js` ở máy chủ và phục vụ luôn các file tĩnh (chỉ `index.html`, `css/`, `src/`). Giao diện gọi `POST /api/rpc` với `{ method, args }`; `src/api-client.js` biến `svc.tenHam(...)` thành lời gọi đó nên các trang không phải sửa. Chỉ các hàm trong danh sách cho phép (`PUBLIC` + `admin*`) mới gọi được; `register`, `purchase`, `applyPaymentResult`... không lộ ra ngoài.
- **Quyền và phiên do máy chủ quyết định:** đăng nhập trả về token ngẫu nhiên 256 bit (lưu băm SHA-256, hạn 1 ngày hoặc 30 ngày nếu chọn "ghi nhớ"), gửi qua header `Authorization: Bearer`. Khóa tài khoản bị khóa/xóa phiên ngay. Tham số thời gian `now` từ máy khách bị bỏ qua, máy chủ dùng đồng hồ của mình; khóa bí mật mã QR không bao giờ gửi về trình duyệt. Có giới hạn tần suất theo IP (600 lời gọi/phút, riêng đăng nhập/OTP 30/phút).
- **Lưu trữ:** `server/store.js` ghi từng tập dữ liệu (users, orders, tickets, transactions...) dạng JSON vào SQLite, chỉ ghi phần thay đổi. Lần chạy đầu tạo tài khoản admin và dữ liệu mẫu.
- **OTP, SMS/email, thanh toán vẫn mô phỏng:** `core.mailer` thu mã OTP và (khi `DEV_OUTBOX` bật) trả về cho đúng trình duyệt đã yêu cầu để hiện ở hộp thư dev; cổng thanh toán vẫn là sandbox trong `src/payments.js`. Để dùng thật, thay `core.mailer` trong `rpc()` bằng dịch vụ gửi và đặt `DEV_OUTBOX=0`.
- Biến môi trường (đặt trong file `.env`, mẫu ở `.env.example`): `PORT` (3000), `HOST` (127.0.0.1; tự là 0.0.0.0 khi có `PORT`), `DB_FILE` (`data/metro.db`), `SEED_DEMO=0` (không tạo dữ liệu mẫu), `ADMIN_PASSWORD` (mật khẩu admin ở lần chạy đầu), `DEV_OUTBOX=0`, `CORS_ORIGIN` (khi giao diện host ở nơi khác; trỏ giao diện tới backend bằng `?api=https://...` hoặc `window.METRO_API_BASE`), `TRUST_PROXY=1` (sau reverse proxy).
- **Triển khai:** Render: Dashboard → New → Blueprint → chọn repo (dùng `render.yaml`). cần nơi có ổ đĩa bền vững (VPS, Render/Railway/Fly kèm volume). Vercel serverless không giữ được file SQLite nên chỉ phù hợp để host phần giao diện tĩnh.
- Mật khẩu vẫn băm bằng SHA-256 lặp 3000 vòng (dùng chung `src/crypto.js`); bản vận hành thật nên chuyển sang scrypt/argon2 ở máy chủ.

## Giới hạn (cần tích hợp nhà cung cấp thật)
Ở chế độ không backend, ứng dụng chạy hoàn toàn ở trình duyệt nên "kiểm tra phía máy chủ" nằm ở lớp dịch vụ chạy cùng trang: **không thể bảo mật thật** (người dùng thành thạo có thể sửa dữ liệu trong `localStorage`). Khi đưa vào vận hành cần: backend thật cho xác thực/phiên, dịch vụ gửi email/SMS, cổng thanh toán sandbox/production chính thức (webhook có chữ ký), và xác minh QR vé bằng khóa bí mật phía máy chủ.
