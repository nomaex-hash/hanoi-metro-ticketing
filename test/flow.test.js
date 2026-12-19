const test = require("node:test"); const assert = require("node:assert/strict");
const C = require("../src/core.js");
const NOW = new Date(2026, 11, 15, 10, 0);
const D = (n, h = 9) => new Date(2026, 11, 15 + n, h, 0);
const thrown = (fn, code) => assert.throws(fn, (e) => e instanceof C.MetroError && e.code === code, "mong đợi lỗi " + code);
const base = { lineId: "2A", from: "Cát Linh", to: "Hà Đông", type: "SINGLE" };
const pax = [{ name: "An", age: 30 }];
const SIGN = { name: "Nguyễn An", username: "an.nguyen", email: "an@mail.vn", phone: "0912345678", password: "Abc12345", confirm: "Abc12345", acceptTerms: true };
function fresh() { const s = new C.MetroService(); s.outbox = []; s.mailer = (m) => s.outbox.push(m); C.seedAccounts(s); return s; }
function member(s) { const r = s.signUp(SIGN, NOW); s.confirmSignUp(r.otp.otpId, s.outbox.at(-1).code, NOW); return s; }
function booking(s, extra = {}) { return s.createBooking({ ...base, travelDate: D(1), passengers: pax, ...extra }, NOW); }
test.afterEach(() => C.applyFares(C.DEFAULT_FARES));

test("Đăng ký: kiểm tra từng trường, username trùng, mật khẩu theo chính sách", () => {
  const s = fresh();
  const f = (o) => { try { s.signUp({ ...SIGN, ...o }, NOW); } catch (e) { return e.fields; } return {}; };
  assert.ok(f({ username: "AB" }).username); assert.ok(f({ email: "x" }).email); assert.ok(f({ phone: "123" }).phone);
  assert.ok(f({ password: "abc", confirm: "abc" }).password); assert.ok(f({ confirm: "Khac1234" }).confirm); assert.ok(f({ acceptTerms: false }).terms);
  s.signUp(SIGN, NOW);
  assert.ok(f({}).email && f({}).username && f({}).phone);
  assert.equal(s.usernameAvailable("an.nguyen"), false); assert.equal(s.usernameAvailable("khac.nguoi"), true);
});
test("OTP: không lộ mã trong kết quả, chỉ lưu băm, đăng nhập bị chặn tới khi xác minh", () => {
  const s = fresh(); const r = s.signUp(SIGN, NOW), code = s.outbox[0].code;
  assert.ok(!JSON.stringify(r).includes(code)); assert.ok(!JSON.stringify(s.s).includes('"' + code + '"'));
  assert.match(r.otp.to, /\*/); assert.ok(!JSON.stringify(r).includes("an@mail.vn"));
  assert.throws(() => s.login("an@mail.vn", "Abc12345", {}, NOW), (e) => e.code === "NOT_VERIFIED" && !!e.userId);
  s.confirmSignUp(r.otp.otpId, code, NOW); s.logout();
  assert.equal(s.login("an.nguyen", "Abc12345", {}, NOW).email, "an@mail.vn");
  s.logout(); assert.equal(s.login("0912 345 678", "Abc12345", {}, NOW).username, "an.nguyen");
});
test("OTP: sai, khóa sau 5 lần, hết hạn, gửi lại có cooldown và giới hạn", () => {
  const s = fresh(); const r = s.signUp(SIGN, NOW), id = r.otp.otpId, code = s.outbox[0].code, bad = code === "000000" ? "111111" : "000000";
  thrown(() => s.verifyOtp(id, "12", NOW), "OTP_FORMAT");
  for (let i = 0; i < 4; i++) thrown(() => s.verifyOtp(id, bad, NOW), "OTP_WRONG");
  thrown(() => s.verifyOtp(id, bad, NOW), "OTP_LOCKED"); thrown(() => s.verifyOtp(id, code, NOW), "OTP_LOCKED");
  thrown(() => s.resendOtp(id, NOW), "OTP_COOLDOWN");
  const t1 = new Date(NOW.getTime() + 31000); s.resendOtp(id, t1); const c2 = s.outbox.at(-1).code;
  thrown(() => s.verifyOtp(id, c2, new Date(NOW.getTime() + 6 * 60000)), "OTP_EXPIRED");
  let t = t1.getTime(); for (let i = 0; i < 4; i++) { t += 31000; try { s.resendOtp(id, new Date(t)); } catch (e) { assert.equal(e.code, "OTP_RATE_LIMIT"); return; } }
  thrown(() => s.resendOtp(id, new Date(t + 31000)), "OTP_RATE_LIMIT");
});
test("Đổi nơi nhận OTP khi chưa xác minh (email/SĐT)", () => {
  const s = fresh(); const r = s.signUp(SIGN, NOW); const n = s.changeVerifyDestination(r.otp.otpId, "sms", "0987654321", new Date(NOW.getTime() + 1000));
  assert.equal(n.channel, "sms"); assert.equal(s.outbox.at(-1).to, "0987654321");
  s.confirmSignUp(n.otpId, s.outbox.at(-1).code, NOW); assert.equal(s.currentUser().verified.phone, true);
});
test("Đăng nhập: khóa tạm sau 5 lần sai, tài khoản bị vô hiệu, ghi nhớ", () => {
  const s = member(fresh()); s.logout();
  for (let i = 0; i < 4; i++) thrown(() => s.login("an@mail.vn", "Sai12345", {}, NOW), "BAD_LOGIN");
  thrown(() => s.login("an@mail.vn", "Sai12345", {}, NOW), "ACCOUNT_LOCKED"); thrown(() => s.login("an@mail.vn", "Abc12345", {}, NOW), "ACCOUNT_LOCKED");
  assert.ok(s.login("an@mail.vn", "Abc12345", { remember: true }, new Date(NOW.getTime() + 16 * 60000))); assert.equal(s.remember, true);
  thrown(() => s.login("khongco", "x", {}, NOW), "BAD_LOGIN");
});
test("Quên mật khẩu bằng OTP: không lộ tài khoản, token dùng một lần", () => {
  const s = member(fresh()); s.logout(); const n = s.outbox.length;
  const ghost = s.requestPasswordReset("khong@co.vn", "email", NOW); assert.ok(ghost.otpId); assert.equal(s.outbox.length, n);
  thrown(() => s.verifyResetOtp(ghost.otpId, "123456", NOW), "OTP_WRONG");
  const r = s.requestPasswordReset("an@mail.vn", "email", NOW); assert.equal(s.outbox.length, n + 1);
  const { resetToken } = s.verifyResetOtp(r.otpId, s.outbox.at(-1).code, NOW);
  thrown(() => s.resetPasswordWithToken(resetToken, "yeu", NOW), "BAD_PASSWORD");
  s.resetPasswordWithToken(resetToken, "Moi12345", NOW); assert.ok(s.login("an@mail.vn", "Moi12345", {}, NOW));
  thrown(() => s.resetPasswordWithToken(resetToken, "Khac12345", NOW), "BAD_TOKEN");
});
test("Hồ sơ, đổi mật khẩu, hành khách đã lưu", () => {
  const s = member(fresh());
  assert.equal(s.updateProfile({ name: "Tên mới", phone: "0912 345 678", dob: "1990-05-01", gender: "male", idType: "CCCD", idNumber: "001234567890" }).idNumber, "001234567890");
  thrown(() => s.updateProfile({ name: "Xin", idType: "CCCD", idNumber: "12" }), "BAD_ID"); thrown(() => s.updateProfile({ name: "Xin", phone: "123" }), "BAD_PHONE");
  thrown(() => s.changePassword("Sai12345", "Newpass1"), "BAD_LOGIN"); thrown(() => s.changePassword("Abc12345", "abc"), "BAD_PASSWORD");
  s.changePassword("Abc12345", "Newpass1"); s.logout(); s.login("an@mail.vn", "Newpass1", {}, NOW);
  const p = s.saveSavedPassenger({ name: "Bé Bi", dob: "2020-01-01", relation: "Con" }); assert.equal(s.savedPassengers().length, 1);
  s.removeSavedPassenger(p.id); assert.equal(s.savedPassengers().length, 0);
});
test("Đặt chỗ: PENDING_PAYMENT, vé chưa hiệu lực, QR chỉ có khi đã thanh toán", () => {
  const s = member(fresh()), b = booking(s);
  assert.equal(b.bookingStatus, "PENDING_PAYMENT"); assert.match(b.bookRef, /^BK-/);
  assert.ok(s.myTickets(NOW).every((t) => t.status === "PENDING" && !t.qr));
  assert.equal(s.scan(s.s.tickets[0].code, "Cát Linh", D(1)).reason, "Vé chưa thanh toán");
  const p = s.startPayment(b.orderId, "MOMO", {}, NOW); assert.equal(s.settleSandbox(p.id, NOW).status, "SUCCESS");
  const t = s.myTickets(NOW)[0]; assert.equal(t.status, "ACTIVE"); assert.match(t.qr, /^HNM1\|HNM-/);
  assert.equal(s.myOrder(b.orderId, NOW).bookingStatus, "CONFIRMED");
  assert.equal(s.scan(t.qr, "Cát Linh", D(1, 10)).ok, true);
});
test("QR vé có chữ ký: bị sửa là bị từ chối", () => {
  const s = member(fresh()), b = booking(s), p = s.startPayment(b.orderId, "VNPAY", {}, NOW); s.settleSandbox(p.id, NOW);
  const qr = s.myTickets(NOW)[0].qr, forged = qr.slice(0, -1) + (qr.endsWith("0") ? "1" : "0");
  assert.match(s.scan(forged, "Cát Linh", D(1, 10)).reason, /chữ ký/); assert.equal(s.scan("rác", "Cát Linh", D(1, 10)).ok, false);
});
test("Khứ hồi: 2 chiều, giá nhân đôi, kiểm tra ngày về; vé ngày không khứ hồi", () => {
  const s = member(fresh()), b = booking(s, { returnDate: D(2), outTime: "08:00", retTime: "17:00" });
  assert.equal(b.total, 30000); assert.deepEqual(b.tickets.map((t) => t.leg), ["OUT", "RETURN"]);
  assert.equal(b.tickets[1].from, "Hà Đông");
  thrown(() => booking(s, { returnDate: D(0) }), "RETURN_BEFORE"); thrown(() => booking(s, { type: "DAY", returnDate: D(2) }), "ROUND_DAY");
});
test("Máy trạng thái: không chuyển trái phép, không thanh toán đơn đã hủy/hết hạn", () => {
  const s = member(fresh()), b = booking(s), o = s.s.orders[0];
  thrown(() => s.transition(o, "REFUNDED"), "INVALID_TRANSITION");
  s.cancelBooking(b.orderId, NOW); assert.equal(o.bookingStatus, "CANCELLED");
  thrown(() => s.startPayment(b.orderId, "MOMO", {}, NOW), "ORDER_NOT_PAYABLE"); thrown(() => s.cancelBooking(b.orderId, NOW), "NOT_CANCELLABLE");
  const b2 = booking(s); s.sweep(new Date(NOW.getTime() + 16 * 60000));
  assert.equal(s.s.orders[1].bookingStatus, "EXPIRED"); assert.ok(s.s.tickets.filter((t) => t.orderId === b2.orderId).every((t) => t.status === "CANCELLED"));
  thrown(() => s.startPayment(b2.orderId, "MOMO", {}, new Date(NOW.getTime() + 17 * 60000)), "ORDER_NOT_PAYABLE");
});
test("Idempotency: callback lặp không phát hành vé hai lần; chống giá giả từ client", () => {
  const s = member(fresh()), b = booking(s, { idempotencyKey: "k1" }); assert.equal(booking(s, { idempotencyKey: "k1" }).duplicate, true); assert.equal(s.s.orders.length, 1);
  const p = s.startPayment(b.orderId, "ZALOPAY", {}, NOW), v = s.settleSandbox(p.id, NOW);
  const n = s.s.tickets.length; assert.equal(s.applyPaymentResult(p.id, "SUCCESS", "gw-" + p.id + "-" + v.events.length, NOW).duplicate, true);
  assert.equal(s.s.tickets.length, n); assert.equal(s.s.tickets.filter((t) => t.status === "ACTIVE").length, 1);
  thrown(() => s.payAction(p.id, "check", {}, NOW), "PAYMENT_FINAL");
  assert.equal(s.s.orders[0].total, 15000); thrown(() => booking(s, { total: 1, travelDate: undefined }), "DATE_REQUIRED");
});
test("Mỗi kịch bản thanh toán cho đúng trạng thái và không phát hành vé khi không thành công", () => {
  for (const [sc, st] of [["failed", "FAILED"], ["expired", "EXPIRED"], ["cancelled", "CANCELLED"], ["pending", "PROCESSING"]]) {
    const s = member(fresh()), b = booking(s), p = s.startPayment(b.orderId, "BANK_QR", { scenario: sc }, NOW), v = s.settleSandbox(p.id, NOW);
    assert.equal(v.status, st, sc); assert.equal(s.s.tickets.filter((t) => t.status === "ACTIVE").length, 0, sc); assert.equal(s.s.orders[0].bookingStatus, "PENDING_PAYMENT");
    if (sc === "pending") { s.adminConfirmCheck = 1; s.logout(); s.login("admin@hanoimetro.vn", "admin123"); s.adminConfirmPayment(p.id, NOW); assert.equal(s.s.orders[0].bookingStatus, "CONFIRMED"); }
  }
  const s = member(fresh()), b = booking(s); thrown(() => s.startPayment(b.orderId, "MOMO", { scenario: "lạ" }, NOW), "BAD_SCENARIO");
});
test("Thẻ: chỉ thẻ thử nghiệm, CVV không bao giờ lưu, thẻ bị từ chối/không đủ tiền", () => {
  const s = member(fresh()), b = booking(s), p = s.startPayment(b.orderId, "CARD_INTL", {}, NOW);
  thrown(() => s.payAction(p.id, "submit_card", { number: "4242424242424241", cvv: "123" }, NOW), "ONLY_TEST_CARDS");
  const v = s.payAction(p.id, "submit_card", { number: "4000000000000002", cvv: "123" }, NOW); assert.equal(v.status, "FAILED");
  assert.ok(!JSON.stringify(s.s).includes("4000000000000002")); assert.ok(!JSON.stringify(s.s).includes('"cvv"'));
  const q = s.startPayment(b.orderId, "CARD_INTL", {}, NOW); let w = s.payAction(q.id, "submit_card", { number: "4111111111111111" }, NOW); assert.equal(w.step, "3ds");
  assert.equal(s.payAction(q.id, "3ds", { approve: true }, NOW).status, "SUCCESS");
});
test("Internet Banking & NAPAS: OTP sai nhiều lần thì thất bại; đúng thì thành công", () => {
  const s = member(fresh()), b = booking(s), p = s.startPayment(b.orderId, "NAPAS", {}, NOW);
  s.payAction(p.id, "submit_card", { number: "9704000000000018" }, NOW);
  assert.ok(s.payAction(p.id, "otp", { code: "000000" }, NOW).error); s.payAction(p.id, "otp", { code: "000000" }, NOW);
  assert.equal(s.payAction(p.id, "otp", { code: "000000" }, NOW).status, "FAILED");
  const q = s.startPayment(b.orderId, "INTERNET_BANKING", {}, NOW);
  for (const [a, d] of [["select_bank", { bank: "VCB" }], ["bank_login", {}], ["bank_confirm", {}]]) s.payAction(q.id, a, d, NOW);
  assert.equal(s.payAction(q.id, "otp", { code: "123456" }, NOW).status, "SUCCESS");
});
test("Thanh toán sau: chỉ khi đi từ ngày mai, giữ chỗ tới hạn rồi tự hết hạn", () => {
  const s = member(fresh()), b0 = booking(s, { travelDate: D(0) });
  thrown(() => s.startPayment(b0.orderId, "PAY_LATER", {}, NOW), "BAD_METHOD");
  const b = booking(s, { travelDate: D(3) }), p = s.startPayment(b.orderId, "PAY_LATER", {}, NOW); assert.equal(p.status, "PENDING");
  s.sweep(new Date(NOW.getTime() + 20 * 60000)); assert.equal(s.s.orders[1].bookingStatus, "PENDING_PAYMENT");
  s.sweep(new Date(NOW.getTime() + 25 * 3600000)); assert.equal(s.s.orders[1].bookingStatus, "EXPIRED");
});
test("Hoàn tiền: hủy vé đã thanh toán tạo yêu cầu, admin duyệt/từ chối, đơn đổi trạng thái", () => {
  const s = member(fresh()); const r = s.purchase({ ...base, travelDate: D(1), passengers: [{ name: "A", age: 30 }, { name: "B", age: 30 }] }, NOW);
  s.cancel(r.tickets[0].code, NOW); assert.equal(s.myRefunds()[0].status, "REQUESTED"); assert.equal(s.myOrders(NOW)[0].bookingStatus, "CONFIRMED");
  s.cancel(r.tickets[1].code, NOW); assert.equal(s.myOrders(NOW)[0].bookingStatus, "REFUND_PENDING");
  thrown(() => s.adminResolveRefund(1, true, NOW), "FORBIDDEN");
  s.logout(); s.login("admin@hanoimetro.vn", "admin123");
  s.adminResolveRefund(1, true, NOW); thrown(() => s.adminResolveRefund(2, false, NOW), "REASON_REQUIRED"); thrown(() => s.adminResolveRefund(2, false, NOW, { code: "OTHER" }), "REASON_REQUIRED"); thrown(() => s.adminResolveRefund(2, false, NOW, { code: "x" }), "REASON_REQUIRED");
  s.adminResolveRefund(2, false, NOW, { code: "TICKET_USED", note: "đã quét tại ga Láng" }); assert.match(s.s.refunds[1].rejectReason, /đã được sử dụng.*Láng/); thrown(() => s.adminResolveRefund(1, true, NOW), "NOT_PENDING");
  assert.ok(s.adminTransactions().some((t) => t.kind === "REFUND" && t.amount === -15000)); assert.ok(s.adminAudit().some((a) => a.action === "REFUND_APPROVED"));
  assert.equal(s.s.orders[0].bookingStatus, "REFUNDED");
});
test("Admin: quyền ở backend, xác minh tài khoản, cấu hình thanh toán và chính sách mật khẩu", () => {
  const s = member(fresh());
  for (const f of ["adminBookings", "adminPayments", "adminRefunds", "adminAudit"]) thrown(() => s[f](), "FORBIDDEN");
  thrown(() => s.adminSetPaymentConfig({ windowMinutes: 5 }), "FORBIDDEN");
  s.logout(); s.login("admin@hanoimetro.vn", "admin123");
  s.adminSetPaymentConfig({ methods: { MOMO: false }, windowMinutes: 30 }); assert.ok(!s.availableMethods().some((m) => m.id === "MOMO"));
  thrown(() => s.adminSetPaymentConfig({ windowMinutes: 0 }), "BAD_CONFIG");
  s.adminSetPasswordPolicy({ min: 10, lower: true, upper: true, digit: true, special: true }); assert.equal(C.checkPassword("Abc12345", s.policy()), false);
  const u = s.signUp({ ...SIGN, email: "b@mail.vn", username: "bbb", phone: "0911111111", password: "Abc12345!x", confirm: "Abc12345!x" }, NOW);
  assert.equal(typeof s.adminVerifyUser, "undefined"); s.confirmSignUp(u.otp.otpId, s.outbox.at(-1).code, NOW); assert.ok(s.login("b@mail.vn", "Abc12345!x", {}, NOW));
});

test("trạng thái vé khi hoàn tiền: chờ xử lý → đã hoàn tiền / từ chối", () => {
  const s = member(fresh()); const r = s.purchase({ ...base, travelDate: D(1), passengers: [{ name: "A", age: 30 }, { name: "B", age: 30 }] }, NOW);
  const [a, b] = r.tickets.map((t) => t.code), view = (c) => s.myTicket(c, NOW);
  assert.equal(view(a).displayStatus, "ACTIVE"); assert.equal(view(a).refund, null);
  s.cancel(a, NOW); s.cancel(b, NOW);
  for (const c of [a, b]) { assert.equal(view(c).status, "CANCELLED"); assert.equal(view(c).displayStatus, "REFUND_REQUESTED", "chưa xử lý thì phải là chờ xử lý, không phải đã hoàn tiền"); }
  assert.equal(s.myTickets(NOW).filter((t) => t.displayStatus === "REFUNDED").length, 0);
  s.session = s.s.users.find((u) => u.role === "admin").id;
  s.adminResolveRefund(s.s.refunds.find((x) => x.ticketCode === a).id, true, NOW);
  s.adminResolveRefund(s.s.refunds.find((x) => x.ticketCode === b).id, false, NOW, { code: "TICKET_USED" });
  s.session = s.s.users.find((u) => u.email === SIGN.email).id;
  assert.equal(view(a).displayStatus, "REFUNDED"); assert.equal(view(b).displayStatus, "REFUND_REJECTED"); assert.match(view(b).refund.rejectReason, /sử dụng/);
});
