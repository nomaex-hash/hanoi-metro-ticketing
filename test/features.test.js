const test = require("node:test"); const assert = require("node:assert/strict");
const C = require("../src/core.js");
const NOW = new Date(2026, 11, 15, 10, 0);
const D = (n) => new Date(2026, 11, 15 + n, 9, 0);
const thrown = (fn, code) => assert.throws(fn, (e) => e instanceof C.MetroError && e.code === code);
const base = { lineId: "2A", from: "Cát Linh", to: "Hà Đông", type: "SINGLE" };
function setup() {
  const s = new C.MetroService(null, () => Math.random());
  C.seedDemoAccounts(s); s.login("hanhkhach@demo.vn", "demo123"); return s;
}
test.afterEach(() => C.applyFares(C.DEFAULT_FARES));

test("Hành khách nhiều tuổi: giá tính theo từng người ở phía dịch vụ", () => {
  const s = setup();
  const r = s.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }, { name: "B", age: 4 }, { name: "C", age: 10 }] }, NOW);
  assert.equal(r.total, 15000 + 0 + 15000); // 8 trạm → 15.000; dưới 6 tuổi miễn phí
  assert.deepEqual(r.tickets.map(t => t.price), [15000, 0, 15000]);
  assert.equal(C.quote({ ...base, passengers: [{ name: "A", age: 30 }] }).stops, 8);
  thrown(() => s.purchase({ ...base, travelDate: D(0), passengers: [{ name: "", age: 30 }] }, NOW), "BAD_NAME");
  thrown(() => s.purchase({ ...base, travelDate: D(0), passengers: [] }, NOW), "BAD_QTY");
});
test("Chống giao dịch trùng bằng idempotencyKey", () => {
  const s = setup(); const o = { ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }], idempotencyKey: "k1" };
  const a = s.purchase(o, NOW), b = s.purchase(o, NOW);
  assert.equal(b.duplicate, true); assert.equal(a.orderId, b.orderId);
  assert.equal(s.s.tickets.length, 1); assert.equal(s.s.orders.length, 1);
});
test("Thanh toán lỗi ghi giao dịch FAILED, không phát hành vé, thử lại được", () => {
  const s = setup(); const o = { ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] };
  thrown(() => s.purchase(o, NOW, { ok: false, method: "CARD" }), "PAYMENT_FAILED");
  assert.equal(s.s.tickets.length, 0); assert.equal(s.myTransactions()[0].status, "FAILED");
  const r = s.purchase(o, NOW, { ok: true, method: "CARD" }); assert.equal(r.tickets.length, 1);
  thrown(() => s.purchase(o, NOW, { ok: true, method: "BITCOIN" }), "BAD_METHOD");
});
test("Hủy vé tạo giao dịch hoàn tiền mô phỏng và trạng thái thanh toán tách biệt", () => {
  const s = setup(); const r = s.purchase({ ...base, travelDate: D(1), passengers: [{ name: "A", age: 30 }, { name: "B", age: 30 }] }, NOW);
  s.cancel(r.tickets[0].code, NOW);
  assert.equal(s.myOrders()[0].paymentStatus, "PARTIALLY_REFUNDED"); assert.equal(s.myOrders()[0].bookingStatus, "CONFIRMED");
  s.cancel(r.tickets[1].code, NOW);
  assert.equal(s.myOrders()[0].paymentStatus, "REFUNDED"); assert.equal(s.myOrders()[0].bookingStatus, "CANCELLED");
  assert.equal(s.myTransactions().filter(t => t.status === "REFUNDED").length, 2);
});
test("Ga/tuyến tạm đóng bị chặn khi đặt vé", () => {
  const a = new C.MetroService(); C.seedDemoAccounts(a); a.login("admin@demo.vn", "admin123");
  a.adminSetStationOpen("2A", "Hà Đông", false);
  a.logout(); a.login("hanhkhach@demo.vn", "demo123");
  thrown(() => a.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW), "STATION_CLOSED");
  a.logout(); a.login("admin@demo.vn", "admin123"); a.adminSetStationOpen("2A", "Hà Đông", true); a.adminSetLineOpen("2A", false);
  a.logout(); a.login("hanhkhach@demo.vn", "demo123");
  thrown(() => a.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW), "LINE_CLOSED");
});
test("Quyền quản trị: hành khách thường bị từ chối mọi hàm admin", () => {
  const s = setup();
  for (const f of ["adminUsers", "adminTickets", "adminTransactions", "adminOverview"]) thrown(() => s[f](), "FORBIDDEN");
  thrown(() => s.adminSetFares(C.DEFAULT_FARES), "FORBIDDEN"); thrown(() => s.adminSetLineOpen("2A", false), "FORBIDDEN");
  thrown(() => new C.MetroService().adminUsers(), "NOT_LOGGED_IN");
});
test("Admin: thống kê, khóa tài khoản, không lộ mật khẩu", () => {
  const s = setup(); s.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW);
  s.logout(); s.login("admin@demo.vn", "admin123");
  const o = s.adminOverview(NOW); assert.equal(o.gross, 15000); assert.equal(o.net, 15000); assert.equal(o.users, 1);
  assert.ok(s.adminUsers().every(u => !("pw" in u)));
  const pax = s.adminUsers().find(u => u.email === "hanhkhach@demo.vn");
  s.adminSetUserDisabled(pax.id, true); s.logout();
  thrown(() => s.login("hanhkhach@demo.vn", "demo123"), "ACCOUNT_DISABLED");
  s.login("admin@demo.vn", "admin123"); thrown(() => s.adminSetUserDisabled(1, true), "SELF_LOCK");
});
test("Biểu giá do admin chỉnh được kiểm tra và áp dụng cho việc tính giá", () => {
  const s = new C.MetroService(); C.seedDemoAccounts(s); s.login("admin@demo.vn", "admin123");
  s.adminSetFares({ bands: [{ min: 1, max: 2, price: 5000 }, { min: 3, max: null, price: 12000 }], dayPass: 25000 });
  assert.equal(C.singleFare(2), 5000); assert.equal(C.singleFare(3), 12000); assert.equal(C.DAY_PASS, 25000);
  const copy = new C.MetroService(JSON.parse(JSON.stringify(s.s))); assert.equal(C.singleFare(1), 5000); // khôi phục từ lưu trữ
  thrown(() => s.adminSetFares({ bands: [{ min: 1, max: 2, price: 5 }, { min: 4, max: null, price: 9 }], dayPass: 1 }), "BAD_FARES");
  thrown(() => s.adminSetFares({ bands: [{ min: 1, max: null, price: -1 }], dayPass: 1 }), "BAD_FARES");
  s.adminResetFares(); assert.equal(C.singleFare(1), 8000);
});
test("Hồ sơ, đổi mật khẩu, quên/đặt lại mật khẩu", () => {
  const s = setup();
  assert.equal(s.updateProfile({ name: "Tên mới", phone: "0912 345 678" }).name, "Tên mới");
  thrown(() => s.updateProfile({ name: "x", phone: "123" }), "BAD_PHONE");
  thrown(() => s.changePassword("sai123", "newpass1"), "BAD_LOGIN"); thrown(() => s.changePassword("demo123", "abc"), "BAD_PASSWORD");
  s.changePassword("demo123", "newpass1"); s.logout(); s.login("hanhkhach@demo.vn", "newpass1");
  s.logout(); assert.equal(s.requestReset("khong@co.vn"), null);
  const tok = s.requestReset("hanhkhach@demo.vn");
  thrown(() => s.resetPassword(tok, "x", NOW), "BAD_PASSWORD");
  thrown(() => s.resetPassword(tok, "reset123", new Date(Date.now() + 16 * 60000)), "BAD_TOKEN");
  s.resetPassword(tok, "reset123"); s.login("hanhkhach@demo.vn", "reset123");
  thrown(() => s.resetPassword(tok, "again123"), "BAD_TOKEN");
});
test("myTicket chỉ trả vé của chính chủ", () => {
  const s = setup(); const { tickets } = s.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW);
  assert.equal(s.myTicket(tickets[0].code, NOW).status, "ACTIVE");
  s.logout(); s.login("admin@demo.vn", "admin123"); thrown(() => s.myTicket(tickets[0].code), "FORBIDDEN");
});
