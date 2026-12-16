const test = require("node:test"); const assert = require("node:assert/strict");
const C = require("../src/core.js");
const NOW = new Date(2026, 11, 15, 10, 0);
const D = (n) => new Date(2026, 11, 15 + n, 9, 0);
const thrown = (fn, code) => assert.throws(fn, (e) => e instanceof C.MetroError && e.code === code);
const base = { lineId: "2A", from: "Cát Linh", to: "Hà Đông", type: "SINGLE" };
function setup() {
  const s = new C.MetroService(null, () => Math.random());
  C.seedAccounts(s); s.register({ name: "Khách", email: "khach@example.com", password: "Demo12345" }); s.login("khach@example.com", "Demo12345"); return s;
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
test("Ga/tuyến tạm đóng bị chặn khi đặt vé", () => {
  const a = new C.MetroService(); C.seedAccounts(a); a.register({ name: "Khách", email: "khach@example.com", password: "Demo12345" }); a.login("admin@hanoimetro.vn", "admin123");
  a.adminSetStationOpen("2A", "Hà Đông", false);
  a.logout(); a.login("khach@example.com", "Demo12345");
  thrown(() => a.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW), "STATION_CLOSED");
  a.logout(); a.login("admin@hanoimetro.vn", "admin123"); a.adminSetStationOpen("2A", "Hà Đông", true); a.adminSetLineOpen("2A", false);
  a.logout(); a.login("khach@example.com", "Demo12345");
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
  s.logout(); s.login("admin@hanoimetro.vn", "admin123");
  const o = s.adminOverview(NOW); assert.equal(o.gross, 15000); assert.equal(o.net, 15000); assert.equal(o.users, 1);
  assert.ok(s.adminUsers().every(u => !("pw" in u)));
  const pax = s.adminUsers().find(u => u.email === "khach@example.com");
  s.adminSetUserDisabled(pax.id, true, { code: "TERMS" }); s.logout();
  thrown(() => s.login("khach@example.com", "Demo12345"), "ACCOUNT_DISABLED");
  s.login("admin@hanoimetro.vn", "admin123"); thrown(() => s.adminSetUserDisabled(1, true, { code: "TERMS" }), "SELF_LOCK");
});
test("Biểu giá do admin chỉnh được kiểm tra và áp dụng cho việc tính giá", () => {
  const s = new C.MetroService(); C.seedAccounts(s); s.login("admin@hanoimetro.vn", "admin123");
  s.adminSetFares({ bands: [{ min: 1, max: 2, price: 5000 }, { min: 3, max: null, price: 12000 }], dayPass: 25000 });
  assert.equal(C.singleFare(2), 5000); assert.equal(C.singleFare(3), 12000); assert.equal(C.DAY_PASS, 25000);
  const copy = new C.MetroService(JSON.parse(JSON.stringify(s.s))); assert.equal(C.singleFare(1), 5000); // khôi phục từ lưu trữ
  thrown(() => s.adminSetFares({ bands: [{ min: 1, max: 2, price: 5 }, { min: 4, max: null, price: 9 }], dayPass: 1 }), "BAD_FARES");
  thrown(() => s.adminSetFares({ bands: [{ min: 1, max: null, price: -1 }], dayPass: 1 }), "BAD_FARES");
  s.adminResetFares(); assert.equal(C.singleFare(1), 8000);
});
test("myTicket chỉ trả vé của chính chủ", () => {
  const s = setup(); const { tickets } = s.purchase({ ...base, travelDate: D(0), passengers: [{ name: "A", age: 30 }] }, NOW);
  assert.equal(s.myTicket(tickets[0].code, NOW).status, "ACTIVE");
  s.logout(); s.login("admin@hanoimetro.vn", "admin123"); thrown(() => s.myTicket(tickets[0].code), "FORBIDDEN");
});
test("Admin tạo được quản trị viên mới; hành khách thì không", () => {
  const s = setup(); thrown(() => s.adminCreateAdmin({ name: "X", email: "x@x.vn", password: "Abc12345" }), "FORBIDDEN");
  s.logout(); s.login("admin@hanoimetro.vn", "admin123");
  const a = s.adminCreateAdmin({ name: "Admin 2", email: "a2@x.vn", password: "Abc12345" }); assert.equal(a.role, "admin");
  assert.equal(s.adminUsers().filter((u) => u.role === "admin").length, 2);
  thrown(() => s.adminCreateAdmin({ name: "Admin 2", email: "a2@x.vn", password: "Abc12345" }), "EMAIL_EXISTS");
  s.logout(); s.login("a2@x.vn", "Abc12345"); assert.ok(s.adminOverview());
});
