# Hanoi Metro – đặt vé tàu điện

Ứng dụng web đặt vé tàu điện (HTML/CSS/JS thuần, không build, không backend).

## Chạy
- Mở `index.html` (hoặc `start.bat`) bằng trình duyệt.
- Kiểm thử: `node --test test/core.test.js test/features.test.js test/flow.test.js` (Node 20+).
- CSDL tham chiếu: `db/schema.sql`, `db/seed.sql`, `db/demo.sql` (SQLite). Ứng dụng web lưu dữ liệu trong `localStorage`; schema SQL mô tả mô hình tương ứng khi có backend.

## Tài khoản ban đầu
- Quản trị: `admin@hanoimetro.vn` / `admin123` (hãy đổi mật khẩu sau lần đăng nhập đầu).
- Hành khách: tự đăng ký tại `#/register`.

## Luồng chính
Đăng ký → xác minh OTP → đăng nhập → tìm chuyến → chọn giờ dự kiến → nhập hành khách → xem lại và đồng ý điều khoản → chọn phương thức thanh toán → thanh toán mô phỏng → nhận vé điện tử có mã QR.
Vé chỉ chuyển sang `ACTIVE` (và chỉ khi đó mới có mã QR) sau khi giao dịch thanh toán được xác nhận thành công.

## OTP và hộp thư dev
OTP **không bao giờ** hiển thị trên trang công khai, không nằm trong HTML/JS/console, và chỉ được lưu dưới dạng băm (muối + SHA-256). Việc "gửi" OTP đi qua `svc.mailer`:
- Ở chế độ phát triển (mở từ `file://`, chạy trên `localhost`, hoặc thêm `?dev=1`), mã được ghi vào **hộp thư dev** tại `#/dev/outbox` (khóa `metro-dev-outbox`).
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

## Giới hạn (cần tích hợp nhà cung cấp thật)
Đây là ứng dụng chạy hoàn toàn ở trình duyệt nên "kiểm tra phía máy chủ" nằm ở lớp dịch vụ chạy cùng trang: **không thể bảo mật thật** (người dùng thành thạo có thể sửa dữ liệu trong `localStorage`). Khi đưa vào vận hành cần: backend thật cho xác thực/phiên, dịch vụ gửi email/SMS, cổng thanh toán sandbox/production chính thức (webhook có chữ ký), và xác minh QR vé bằng khóa bí mật phía máy chủ.
