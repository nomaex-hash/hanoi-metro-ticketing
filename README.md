# Hanoi Metro – đặt vé tàu điện (demo, Nhóm 8, Công nghệ phần mềm)

## Chạy
- Mở `index.html` (hoặc `start.bat`) bằng trình duyệt. Không cần build, không cần server.
- Kiểm thử: `node --test test/core.test.js test/features.test.js` (Node 20+).
- CSDL tham chiếu: `db/schema.sql`, `db/seed.sql`, `db/demo.sql` (SQLite). Ứng dụng web hiện lưu dữ liệu trong `localStorage`; schema SQL mô tả mô hình tương ứng khi có backend.

## Tài khoản demo (chỉ để xem thử)
- Hành khách: `hanhkhach@demo.vn` / `demo123`
- Quản trị: `admin@demo.vn` / `admin123`

## Cấu trúc
- `src/core.js` – nghiệp vụ & kiểm tra (giá, ngày, đặt vé, hủy/hoàn, quyền admin). Dùng chung cho giao diện và kiểm thử.
- `src/data.js` – mã ga, địa chỉ, FAQ. `src/ui/` – kit, router, thành phần, các trang. `css/app.css` – design system.

## Giới hạn
Thanh toán, hoàn tiền, quên mật khẩu (không gửi email), QR và cổng soát vé đều là mô phỏng. Không có backend: kiểm tra "phía máy chủ" nằm ở lớp dịch vụ chạy trong trình duyệt, nên chưa phải bảo mật thật. Băm mật khẩu là hàm demo yếu.
