const test = require("node:test"); const assert = require("node:assert/strict");
const C = require("../src/core.js");
const NOW = new Date(2026, 11, 15, 10, 0); // 15/12/2026 10:00
const D = (n) => new Date(2026, 11, 15 + n, 9, 0);
const base = { lineId: "2A", from: "Cát Linh", to: "La Thành", type: "SINGLE", age: 30 };
function svc() { const s = new C.MetroService(null, prng(7)); s.register({ name: "An", email: "an@x.vn", password: "Abc12345" }); s.login("an@x.vn", "Abc12345"); return s; }
function prng(a) { return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
const thrown = (fn, code) => assert.throws(fn, (e) => e instanceof C.MetroError && e.code === code);

test("TC01-TC09 Tính số trạm", () => {
  assert.equal(C.countStops("2A", "Cát Linh", "La Thành"), 1);
  assert.equal(C.countStops("2A", "La Thành", "Cát Linh"), 1);
  assert.equal(C.countStops("2A", "Cát Linh", "Yên Nghĩa"), 11);
  assert.equal(C.countStops("3", "Nhổn", "Cầu Giấy"), 7);
  thrown(() => C.countStops("2A", "Hà Đông", "Hà Đông"), "SAME_STATION");
  thrown(() => C.countStops("2A", "Nhổn", "Hà Đông"), "STATION_NOT_FOUND");
  thrown(() => C.countStops("9", "A", "B"), "LINE_NOT_FOUND");
});
test("TC10-TC19 Biên biểu giá vé lượt (phân vùng tương đương + giá trị biên)", () => {
  const cases = [[1, 8000], [2, 8000], [3, 8000], [4, 10000], [5, 10000], [7, 10000], [8, 15000], [9, 15000], [11, 15000]];
  for (const [n, p] of cases) assert.equal(C.singleFare(n), p, "stops=" + n);
  thrown(() => C.singleFare(0), "BAD_STOPS"); thrown(() => C.singleFare(-1), "BAD_STOPS"); thrown(() => C.singleFare(2.5), "BAD_STOPS");
});
test("TC20-TC27 Giá theo đối tượng và loại vé", () => {
  assert.equal(C.unitPrice({ ...base, to: "Yên Nghĩa" }), 15000);
  assert.equal(C.unitPrice({ ...base, type: "DAY" }), 30000);
  assert.equal(C.unitPrice({ ...base, age: 5 }), 0);
  assert.equal(C.unitPrice({ ...base, age: 6 }), 8000);
  assert.equal(C.unitPrice({ ...base, age: 0 }), 0);
  assert.equal(C.unitPrice({ ...base, age: 5, type: "DAY" }), 0);
  thrown(() => C.unitPrice({ ...base, age: -1 }), "BAD_AGE");
  thrown(() => C.unitPrice({ ...base, type: "MONTH" }), "BAD_TYPE");
});
test("TC28-TC33 Số lượng vé và tổng tiền", () => {
  assert.equal(C.orderTotal({ ...base, qty: 1 }), 8000);
  assert.equal(C.orderTotal({ ...base, qty: 10 }), 80000);
  assert.equal(C.orderTotal({ ...base, qty: 3, to: "Văn Quán" }), 30000);
  thrown(() => C.orderTotal({ ...base, qty: 0 }), "BAD_QTY");
  thrown(() => C.orderTotal({ ...base, qty: 11 }), "BAD_QTY");
  thrown(() => C.orderTotal({ ...base, qty: 1.5 }), "BAD_QTY");
});
test("TC34-TC38 Ngày đi", () => {
  assert.equal(C.validateTravelDate(D(0), NOW), 0);
  assert.equal(C.validateTravelDate(D(7), NOW), 7);
  thrown(() => C.validateTravelDate(D(-1), NOW), "DATE_PAST");
  thrown(() => C.validateTravelDate(D(8), NOW), "DATE_FAR");
  assert.equal(C.validateTravelDate(new Date(2026, 11, 15, 0, 0), new Date(2026, 11, 15, 23, 59)), 0);
});
test("TC39-TC44 Giờ vận hành", () => {
  const at = (h, m) => new Date(2026, 11, 15, h, m);
  assert.equal(C.isOperating(at(5, 29)), false); assert.equal(C.isOperating(at(5, 30)), true);
  assert.equal(C.isOperating(at(12, 0)), true); assert.equal(C.isOperating(at(22, 0)), true);
  assert.equal(C.isOperating(at(22, 1)), false); assert.equal(C.isOperating(at(0, 0)), false);
});
test("TC45-TC52 Tài khoản", () => {
  const s = new C.MetroService();
  assert.equal(s.register({ name: "Bình", email: "Binh@Mail.com", password: "Pass1234" }).email, "binh@mail.com");
  thrown(() => s.register({ name: "B", email: "binh@mail.com", password: "Pass1234" }), "EMAIL_EXISTS");
  thrown(() => s.register({ name: "", email: "a@b.vn", password: "Pass1234" }), "BAD_NAME");
  thrown(() => s.register({ name: "C", email: "abc", password: "Pass1234" }), "BAD_EMAIL");
  thrown(() => s.register({ name: "C", email: "c@b.vn", password: "12345" }), "BAD_PASSWORD");
  thrown(() => s.register({ name: "C", email: "c@b.vn", password: "abcdef" }), "BAD_PASSWORD");
  assert.equal(s.login("BINH@mail.com", "Pass1234").name, "Bình");
  thrown(() => s.login("binh@mail.com", "Sai12345"), "BAD_LOGIN");
  thrown(() => s.login("none@mail.com", "Pass1234"), "BAD_LOGIN");
});
test("TC53-TC60 Đặt vé", () => {
  const s = new C.MetroService(null, prng(3)); s.register({ name: "A", email: "a@a.vn", password: "Abc12345" });
  thrown(() => s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW), "NOT_LOGGED_IN");
  s.login("a@a.vn", "Abc12345");
  const r = s.purchase({ ...base, qty: 2, travelDate: D(1) }, NOW);
  assert.equal(r.total, 16000); assert.equal(r.tickets.length, 2);
  assert.match(r.tickets[0].code, C.CODE_RE); assert.notEqual(r.tickets[0].code, r.tickets[1].code);
  assert.equal(r.tickets[0].status, "ACTIVE");
  thrown(() => s.purchase({ ...base, qty: 1 }, NOW), "DATE_REQUIRED");
  thrown(() => s.purchase({ ...base, qty: 1, travelDate: D(-1) }, NOW), "DATE_PAST");
  const before = s.s.tickets.filter(t => t.status === "ACTIVE").length;
  thrown(() => s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW, { ok: false }), "PAYMENT_FAILED");
  assert.equal(s.s.tickets.filter(t => t.status === "ACTIVE").length, before, "thanh toán lỗi không được phát hành vé hợp lệ");
  const free = s.purchase({ ...base, qty: 1, age: 4, travelDate: D(0) }, NOW, { ok: false });
  assert.equal(free.total, 0, "vé miễn phí không cần thanh toán");
});
test("TC61-TC68 Hủy vé", () => {
  const s = svc(); const [t] = s.purchase({ ...base, qty: 1, travelDate: D(1) }, NOW).tickets;
  assert.equal(s.cancel(t.code, NOW).status, "CANCELLED");
  thrown(() => s.cancel(t.code, NOW), "NOT_CANCELLABLE");
  thrown(() => s.cancel("HNM-XXXXXX", NOW), "TICKET_NOT_FOUND");
  const [u] = s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW).tickets;
  thrown(() => s.cancel(u.code, D(1)), "NOT_CANCELLABLE");
  s.register({ name: "B", email: "b@b.vn", password: "Abc12345" }); s.login("b@b.vn", "Abc12345");
  thrown(() => s.cancel(u.code, NOW), "FORBIDDEN");
});
test("TC69-TC78 Soát vé", () => {
  const s = svc(); const at = new Date(2026, 11, 15, 8, 0);
  const [a] = s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW).tickets;
  assert.equal(s.scan(a.code, "Cát Linh", at).ok, true);
  assert.equal(s.scan(a.code, "Cát Linh", at).reason, "Vé đã sử dụng");
  const [d] = s.purchase({ ...base, type: "DAY", qty: 1, travelDate: D(0) }, NOW).tickets;
  assert.equal(s.scan(d.code, "Hà Đông", at).ok, true); assert.equal(s.scan(d.code, "Hà Đông", at).ok, true);
  assert.equal(s.scan(d.code, "Nhổn", at).reason, "Ga không thuộc tuyến của vé");
  assert.equal(s.scan("HNM-ZZZZZZ", "Cát Linh", at).ok, false);
  const [f] = s.purchase({ ...base, qty: 1, travelDate: D(2) }, NOW).tickets;
  assert.equal(s.scan(f.code, "Cát Linh", at).reason, "Chưa đến ngày đi");
  const [g] = s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW).tickets;
  assert.equal(s.scan(g.code, "Cát Linh", new Date(2026, 11, 15, 23, 0)).reason, "Ngoài giờ vận hành");
  s.cancel(g.code, NOW); assert.equal(s.scan(g.code, "Cát Linh", at).reason, "Vé đã hủy");
  assert.equal(s.scan(a.code, "Cát Linh", D(2)).reason, "Vé đã sử dụng");
});
test("TC81 Mã vé trùng quá nhiều lần", () => {
  const s = svc(); s.rand = () => 0.5;
  s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW);
  thrown(() => s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW), "CODE_EXHAUSTED");
});
test("TC79-TC80 Mã vé và hết hạn", () => {
  for (let i = 0; i < 200; i++) assert.match(C.genCode(), C.CODE_RE);
  const s = svc(); s.purchase({ ...base, qty: 1, travelDate: D(0) }, NOW);
  assert.equal(s.myTickets(D(1))[0].status, "EXPIRED"); assert.equal(s.myTickets(NOW)[0].status, "ACTIVE");
});
test("TC54-TC56 Đăng xuất, sắp xếp vé, quét vé hết hạn", () => {
  const s = svc();
  s.purchase({ ...base, qty: 1, travelDate: D(0) }, new Date(2026, 11, 15, 9, 0));
  s.purchase({ ...base, qty: 1, travelDate: D(0) }, new Date(2026, 11, 15, 10, 0));
  const list = s.myTickets(NOW);
  assert.ok(list[0].createdAt > list[1].createdAt, "vé mới nhất đứng trước");
  assert.equal(s.scan(list[0].code, "Cát Linh", D(2)).reason, "Vé đã hết hạn");
  s.logout(); assert.equal(s.session, null);
  thrown(() => s.myTickets(NOW), "NOT_LOGGED_IN");
});
