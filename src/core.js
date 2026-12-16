/* Lõi nghiệp vụ hệ thống đặt vé tàu điện Hà Nội (dùng chung cho giao diện và kiểm thử) */
const LINES = {
  "2A": { id: "2A", name: "Tuyến 2A Cát Linh – Hà Đông", km: 13.05,
    stations: ["Cát Linh","La Thành","Thái Hà","Láng","Thượng Đình","Vành Đai 3","Phùng Khoang","Văn Quán","Hà Đông","La Khê","Văn Khê","Yên Nghĩa"] },
  "3": { id: "3", name: "Tuyến 3.1 Nhổn – Cầu Giấy", km: 8.5,
    stations: ["Nhổn","Minh Khai","Phú Diễn","Cầu Diễn","Lê Đức Thọ","Đại học Quốc gia","Chùa Hà","Cầu Giấy"] }
};
const OPEN = { h: 5, m: 30 }, CLOSE = { h: 22, m: 0 };
const DEFAULT_FARES = { bands: [ { min: 1, max: 3, price: 8000 }, { min: 4, max: 7, price: 10000 }, { min: 8, max: null, price: 15000 } ], dayPass: 30000 };
/* Biểu giá hiện hành (quản trị viên có thể chỉnh; mảng được sửa tại chỗ để giữ tham chiếu) */
const FARE_BANDS = [];
let DAY_PASS = 30000;
const MAX_QTY = 10, MAX_ADVANCE_DAYS = 7, FREE_AGE = 6, EST_MIN_PER_STOP = 2.5;
function validateFares(f) {
  if (!f || !Array.isArray(f.bands) || !f.bands.length) throw new MetroError("BAD_FARES", "Biểu giá phải có ít nhất một khung");
  let expect = 1;
  f.bands.forEach((b, i) => {
    const last = i === f.bands.length - 1;
    if (b.min !== expect) throw new MetroError("BAD_FARES", "Các khung số trạm phải liên tục, bắt đầu từ 1");
    if (!Number.isInteger(b.price) || b.price < 0) throw new MetroError("BAD_FARES", "Giá vé phải là số nguyên không âm");
    if (last) { if (b.max != null && b.max !== Infinity) throw new MetroError("BAD_FARES", "Khung cuối phải không giới hạn"); }
    else { if (!Number.isInteger(b.max) || b.max < b.min) throw new MetroError("BAD_FARES", "Khung số trạm không hợp lệ"); expect = b.max + 1; }
  });
  if (!Number.isInteger(f.dayPass) || f.dayPass < 0) throw new MetroError("BAD_FARES", "Giá vé ngày không hợp lệ");
}
function applyFares(f) {
  validateFares(f);
  FARE_BANDS.length = 0;
  f.bands.forEach((b) => FARE_BANDS.push({ min: b.min, max: b.max == null ? Infinity : b.max, price: b.price }));
  DAY_PASS = f.dayPass;
}
function currentFares() { return { bands: FARE_BANDS.map((b) => ({ min: b.min, max: b.max === Infinity ? null : b.max, price: b.price })), dayPass: DAY_PASS }; }
const TICKET = { ACTIVE: "ACTIVE", USED: "USED", CANCELLED: "CANCELLED", EXPIRED: "EXPIRED" };

class MetroError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
applyFares(DEFAULT_FARES);

function stationIndex(lineId, name) {
  const line = LINES[lineId];
  if (!line) throw new MetroError("LINE_NOT_FOUND", "Tuyến không tồn tại");
  const i = line.stations.indexOf(name);
  if (i < 0) throw new MetroError("STATION_NOT_FOUND", "Ga không thuộc tuyến");
  return i;
}
/* Số trạm = số khoảng giữa hai ga (Cát Linh → La Thành = 1 trạm) */
function countStops(lineId, from, to) {
  const a = stationIndex(lineId, from), b = stationIndex(lineId, to);
  if (a === b) throw new MetroError("SAME_STATION", "Ga đi và ga đến phải khác nhau");
  return Math.abs(a - b);
}
function singleFare(stops) {
  if (!Number.isInteger(stops) || stops < 1) throw new MetroError("BAD_STOPS", "Số trạm không hợp lệ");
  return FARE_BANDS.find(b => stops >= b.min && stops <= b.max).price;
}
function validateAge(age) {
  if (!Number.isInteger(age) || age < 0 || age > 120) throw new MetroError("BAD_AGE", "Tuổi không hợp lệ");
}
/* Giá một vé. type: "SINGLE" | "DAY" */
function unitPrice({ lineId, from, to, type, age }) {
  validateAge(age);
  if (type !== "SINGLE" && type !== "DAY") throw new MetroError("BAD_TYPE", "Loại vé không hợp lệ");
  const stops = countStops(lineId, from, to);
  if (age < FREE_AGE) return 0;
  return type === "DAY" ? DAY_PASS : singleFare(stops);
}
function validateQty(q) {
  if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) throw new MetroError("BAD_QTY", "Số lượng vé từ 1 đến " + MAX_QTY);
}
function passengerList(o) {
  if (Array.isArray(o.passengers)) {
    validateQty(o.passengers.length);
    return o.passengers.map((p) => ({ name: String(p.name || "").trim(), age: p.age }));
  }
  validateQty(o.qty);
  return Array.from({ length: o.qty }, () => ({ name: "", age: o.age }));
}
/* Tổng tiền: tính theo từng hành khách (tuổi khác nhau → giá khác nhau) */
function orderTotal(o) {
  return passengerList(o).reduce((sum, p) => sum + unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age }), 0);
}
/* Báo giá đầy đủ cho một hành trình (không phụ thuộc đăng nhập) */
function quote(o) {
  const stops = countStops(o.lineId, o.from, o.to), list = passengerList(o);
  const lines = list.map((p) => ({ name: p.name, age: p.age, price: unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age }) }));
  return { stops, minutes: estimateMinutes(stops), lines, total: lines.reduce((a, l) => a + l.price, 0) };
}
function estimateMinutes(stops) { return Math.round(stops * EST_MIN_PER_STOP); }

function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function validateTravelDate(travel, now) {
  const diff = Math.round((dayStart(travel) - dayStart(now)) / 86400000);
  if (diff < 0) throw new MetroError("DATE_PAST", "Ngày đi không được ở quá khứ");
  if (diff > MAX_ADVANCE_DAYS) throw new MetroError("DATE_FAR", "Chỉ bán trước tối đa " + MAX_ADVANCE_DAYS + " ngày");
  return diff;
}
function isOperating(now) {
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= OPEN.h * 60 + OPEN.m && m <= CLOSE.h * 60 + CLOSE.m;
}
function genCode(rand = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = "";
  for (let i = 0; i < 6; i++) s += A[Math.floor(rand() * A.length)];
  return "HNM-" + s;
}
const CODE_RE = /^HNM-[A-HJ-NP-Z2-9]{6}$/;

function validateEmail(e) { return typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); }
function validatePassword(p) { return typeof p === "string" && p.length >= 6 && /[A-Za-z]/.test(p) && /\d/.test(p); }
function hashPw(p) { let h = 5381; for (const c of p) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(16); }

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randStr(n, rand) { let s = ""; for (let i = 0; i < n; i++) s += ALPHA[Math.floor(rand() * ALPHA.length)]; return s; }
const skey = (lineId, name) => lineId + "|" + name;
const PAY_METHODS = { EWALLET: "Ví điện tử (mô phỏng)", CARD: "Thẻ ngân hàng (mô phỏng)" };

/* Kho dữ liệu (bộ nhớ). Giao diện gắn thêm lưu trữ; kiểm thử dùng trực tiếp.
   Mọi kiểm tra nghiệp vụ nằm ở lớp này, giao diện không được tin giá tiền do form gửi lên. */
class MetroService {
  constructor(state, rand = Math.random) {
    this.s = state || {};
    for (const k of ["users", "tickets", "orders", "transactions", "resets"]) this.s[k] = this.s[k] || [];
    this.s.config = this.s.config || {};
    this.s.config.closedStations = this.s.config.closedStations || {};
    this.s.config.closedLines = this.s.config.closedLines || {};
    applyFares(this.s.config.fares || DEFAULT_FARES);
    this.rand = rand; this.session = null;
  }
  /* ---------- Tài khoản ---------- */
  register({ name, email, password }, role = "passenger") {
    if (!name || !name.trim()) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên");
    if (!validateEmail(email)) throw new MetroError("BAD_EMAIL", "Email không hợp lệ");
    if (!validatePassword(password)) throw new MetroError("BAD_PASSWORD", "Mật khẩu tối thiểu 6 ký tự, gồm chữ và số");
    const em = email.trim().toLowerCase();
    if (this.s.users.some(u => u.email === em)) throw new MetroError("EMAIL_EXISTS", "Email đã được đăng ký");
    const u = { id: this.s.users.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: name.trim(), email: em, pw: hashPw(password), role, createdAt: Date.now() };
    this.s.users.push(u); return this.publicUser(u);
  }
  publicUser(u) { return { id: u.id, name: u.name, email: u.email, role: u.role || "passenger", phone: u.phone || "" }; }
  login(email, password) {
    const u = this.s.users.find(x => x.email === String(email).trim().toLowerCase());
    if (!u || u.pw !== hashPw(String(password))) throw new MetroError("BAD_LOGIN", "Email hoặc mật khẩu không đúng");
    if (u.disabled) throw new MetroError("ACCOUNT_DISABLED", "Tài khoản đã bị khóa, vui lòng liên hệ hỗ trợ");
    this.session = u.id; return this.publicUser(u);
  }
  logout() { this.session = null; }
  requireUser() { if (!this.session) throw new MetroError("NOT_LOGGED_IN", "Vui lòng đăng nhập để thực hiện"); return this.session; }
  currentUser() { const u = this.s.users.find(x => x.id === this.session); return u ? this.publicUser(u) : null; }
  requireAdmin() {
    const uid = this.requireUser(), u = this.s.users.find(x => x.id === uid);
    if (!u || u.role !== "admin") throw new MetroError("FORBIDDEN", "Chức năng chỉ dành cho quản trị viên");
    return u;
  }
  updateProfile({ name, phone }) {
    const u = this.s.users.find(x => x.id === this.requireUser());
    if (!name || !name.trim()) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên");
    if (phone && !/^(\+?84|0)\d{9}$/.test(String(phone).replace(/[\s.-]/g, ""))) throw new MetroError("BAD_PHONE", "Số điện thoại không hợp lệ");
    u.name = name.trim(); u.phone = phone ? String(phone).trim() : ""; return this.publicUser(u);
  }
  changePassword(oldPw, newPw) {
    const u = this.s.users.find(x => x.id === this.requireUser());
    if (u.pw !== hashPw(String(oldPw))) throw new MetroError("BAD_LOGIN", "Mật khẩu hiện tại không đúng");
    if (!validatePassword(newPw)) throw new MetroError("BAD_PASSWORD", "Mật khẩu tối thiểu 6 ký tự, gồm chữ và số");
    u.pw = hashPw(newPw);
  }
  /* Quên mật khẩu (mô phỏng): không gửi email thật; trả mã để giao diện hiển thị rõ ràng là demo. */
  requestReset(email, now = new Date()) {
    const em = String(email).trim().toLowerCase();
    if (!validateEmail(em)) throw new MetroError("BAD_EMAIL", "Email không hợp lệ");
    const u = this.s.users.find(x => x.email === em);
    if (!u) return null; // không tiết lộ email có tồn tại hay không
    const token = randStr(8, this.rand);
    this.s.resets = this.s.resets.filter(r => r.email !== em);
    this.s.resets.push({ email: em, token, exp: now.getTime() + 15 * 60000 });
    return token;
  }
  resetPassword(token, newPw, now = new Date()) {
    const r = this.s.resets.find(x => x.token === String(token).trim().toUpperCase());
    if (!r || r.exp < now.getTime()) throw new MetroError("BAD_TOKEN", "Mã đặt lại không đúng hoặc đã hết hạn");
    if (!validatePassword(newPw)) throw new MetroError("BAD_PASSWORD", "Mật khẩu tối thiểu 6 ký tự, gồm chữ và số");
    this.s.users.find(x => x.email === r.email).pw = hashPw(newPw);
    this.s.resets = this.s.resets.filter(x => x !== r);
  }
  /* ---------- Vận hành ---------- */
  isStationOpen(lineId, name) { return !this.s.config.closedLines[lineId] && !this.s.config.closedStations[skey(lineId, name)]; }
  assertTravelable(lineId, from, to) {
    countStops(lineId, from, to);
    if (this.s.config.closedLines[lineId]) throw new MetroError("LINE_CLOSED", "Tuyến tạm ngừng khai thác");
    for (const n of [from, to]) if (!this.isStationOpen(lineId, n)) throw new MetroError("STATION_CLOSED", "Ga " + n + " tạm đóng cửa");
  }
  uniqueCode() {
    for (let i = 0; i < 1000; i++) {
      const c = genCode(this.rand);
      if (!this.s.tickets.some(t => t.code === c)) return c;
    }
    throw new MetroError("CODE_EXHAUSTED", "Không tạo được mã vé duy nhất");
  }
  newRef(prefix) {
    for (let i = 0; i < 1000; i++) {
      const r = prefix + "-" + randStr(8, this.rand);
      if (!this.s.transactions.some(t => t.ref === r) && !this.s.orders.some(o => o.ref === r)) return r;
    }
    throw new MetroError("CODE_EXHAUSTED", "Không tạo được mã giao dịch duy nhất");
  }
  /* Đặt vé: kiểm tra → tính giá (phía dịch vụ) → thanh toán (mô phỏng) → phát hành vé.
     o.passengers = [{name, age}] (ưu tiên) hoặc o.qty + o.age. o.idempotencyKey chống gửi trùng. */
  purchase(o, now = new Date(), payment = { ok: true, method: "EWALLET" }) {
    const uid = this.requireUser();
    if (o.idempotencyKey) {
      const dup = this.s.orders.find(x => x.userId === uid && x.key === o.idempotencyKey);
      if (dup) return { orderId: dup.id, total: dup.total, tickets: this.s.tickets.filter(t => t.orderId === dup.id), ref: dup.ref, duplicate: true };
    }
    if (!o.travelDate) throw new MetroError("DATE_REQUIRED", "Vui lòng chọn ngày đi");
    validateTravelDate(o.travelDate, now);
    this.assertTravelable(o.lineId, o.from, o.to);
    const list = passengerList(o);
    if (Array.isArray(o.passengers) && list.some(p => !p.name)) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên từng hành khách");
    const total = orderTotal(o);
    if (total > 0 && payment.ok && !PAY_METHODS[payment.method]) throw new MetroError("BAD_METHOD", "Phương thức thanh toán không hỗ trợ");
    const txRef = this.newRef("TX");
    if (total > 0 && !payment.ok) {
      this.s.transactions.push({ id: this.s.transactions.length + 1, ref: txRef, orderId: null, userId: uid, amount: total, method: payment.method, status: "FAILED", createdAt: now.getTime(), note: "Thanh toán không thành công" });
      throw new MetroError("PAYMENT_FAILED", "Thanh toán không thành công, chưa phát hành vé");
    }
    const orderId = this.s.orders.reduce((m, x) => Math.max(m, x.id), 0) + 1, tickets = [];
    for (const p of list) {
      const price = unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age });
      const t = { code: this.uniqueCode(), orderId, userId: uid, lineId: o.lineId, from: o.from, to: o.to,
        type: o.type, age: p.age, price, passengerName: p.name, travelDate: dayStart(o.travelDate).getTime(),
        status: TICKET.ACTIVE, createdAt: now.getTime() };
      this.s.tickets.push(t); tickets.push(t);
    }
    this.s.orders.push({ id: orderId, userId: uid, total, method: payment.method, ref: txRef, key: o.idempotencyKey || null,
      bookingStatus: "CONFIRMED", paymentStatus: total > 0 ? "PAID" : "FREE", createdAt: now.getTime() });
    this.s.transactions.push({ id: this.s.transactions.length + 1, ref: txRef, orderId, userId: uid, amount: total, method: payment.method,
      status: total > 0 ? "SUCCESS" : "FREE", createdAt: now.getTime(), note: total > 0 ? "Thanh toán mô phỏng" : "Vé miễn phí" });
    return { orderId, total, tickets, ref: txRef };
  }
  effectiveStatus(t, now = new Date()) {
    if (t.status === TICKET.ACTIVE && dayStart(now).getTime() > t.travelDate) return TICKET.EXPIRED;
    return t.status;
  }
  myTickets(now = new Date()) {
    const uid = this.requireUser();
    return this.s.tickets.filter(t => t.userId === uid).map(t => ({ ...t, status: this.effectiveStatus(t, now) }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }
  myTicket(code, now = new Date()) {
    const uid = this.requireUser(), t = this.s.tickets.find(x => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    if (t.userId !== uid) throw new MetroError("FORBIDDEN", "Vé không thuộc tài khoản này");
    return { ...t, status: this.effectiveStatus(t, now) };
  }
  /* Đơn hàng của tôi, kèm trạng thái thanh toán suy ra từ các vé (đã hoàn tiền một phần/toàn bộ) */
  myOrders(now = new Date()) {
    const uid = this.requireUser();
    return this.s.orders.filter(o => o.userId === uid).map(o => this.orderView(o)).sort((a, b) => b.createdAt - a.createdAt);
  }
  orderView(o) {
    const ts = this.s.tickets.filter(t => t.orderId === o.id), cancelled = ts.filter(t => t.status === TICKET.CANCELLED).length;
    let paymentStatus = o.paymentStatus, bookingStatus = o.bookingStatus;
    if (o.paymentStatus === "PAID" && cancelled === ts.length && ts.length) paymentStatus = "REFUNDED";
    else if (o.paymentStatus === "PAID" && cancelled > 0) paymentStatus = "PARTIALLY_REFUNDED";
    if (cancelled === ts.length && ts.length) bookingStatus = "CANCELLED";
    return { ...o, key: undefined, paymentStatus, bookingStatus, tickets: ts, ticketCount: ts.length };
  }
  myTransactions() {
    const uid = this.requireUser();
    return this.s.transactions.filter(t => t.userId === uid).sort((a, b) => b.createdAt - a.createdAt);
  }
  cancel(code, now = new Date()) {
    const uid = this.requireUser();
    const t = this.s.tickets.find(x => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    if (t.userId !== uid) throw new MetroError("FORBIDDEN", "Vé không thuộc tài khoản này");
    return this.cancelTicket(t, now);
  }
  cancelTicket(t, now) {
    const st = this.effectiveStatus(t, now);
    if (st !== TICKET.ACTIVE) throw new MetroError("NOT_CANCELLABLE", "Chỉ hủy được vé đang hiệu lực (hiện: " + st + ")");
    t.status = TICKET.CANCELLED; t.cancelledAt = now.getTime();
    if (t.price > 0) {
      const o = this.s.orders.find(x => x.id === t.orderId);
      this.s.transactions.push({ id: this.s.transactions.length + 1, ref: this.newRef("RF"), orderId: t.orderId, userId: t.userId, amount: -t.price,
        method: o ? o.method : "EWALLET", status: "REFUNDED", createdAt: now.getTime(), note: "Hoàn tiền mô phỏng vé " + t.code });
    }
    return t;
  }
  /* Soát vé tại cổng: ga vào phải thuộc tuyến của vé */
  scan(code, stationName, now = new Date()) {
    const t = this.s.tickets.find(x => x.code === code);
    if (!t) return { ok: false, reason: "Vé không tồn tại" };
    const st = this.effectiveStatus(t, now);
    if (st === TICKET.CANCELLED) return { ok: false, reason: "Vé đã hủy" };
    if (st === TICKET.USED) return { ok: false, reason: "Vé đã sử dụng" };
    if (st === TICKET.EXPIRED) return { ok: false, reason: "Vé đã hết hạn" };
    if (dayStart(now).getTime() < t.travelDate) return { ok: false, reason: "Chưa đến ngày đi" };
    if (!LINES[t.lineId].stations.includes(stationName)) return { ok: false, reason: "Ga không thuộc tuyến của vé" };
    if (!isOperating(now)) return { ok: false, reason: "Ngoài giờ vận hành" };
    if (t.type === "SINGLE") t.status = TICKET.USED;
    return { ok: true, reason: t.type === "SINGLE" ? "Hợp lệ – vé lượt đã được sử dụng" : "Hợp lệ – vé ngày" };
  }
  /* ---------- Quản trị (mọi hàm đều yêu cầu vai trò admin) ---------- */
  adminUsers() {
    this.requireAdmin();
    return this.s.users.map(u => {
      const ts = this.s.tickets.filter(t => t.userId === u.id);
      const spent = this.s.transactions.filter(t => t.userId === u.id && (t.status === "SUCCESS" || t.status === "REFUNDED")).reduce((a, t) => a + t.amount, 0);
      return { ...this.publicUser(u), disabled: !!u.disabled, createdAt: u.createdAt || 0, tickets: ts.length, spent };
    });
  }
  adminSetUserDisabled(id, disabled) {
    const me = this.requireAdmin(), u = this.s.users.find(x => x.id === id);
    if (!u) throw new MetroError("USER_NOT_FOUND", "Không tìm thấy người dùng");
    if (u.id === me.id) throw new MetroError("SELF_LOCK", "Không thể tự khóa tài khoản của mình");
    u.disabled = !!disabled; return this.publicUser(u);
  }
  adminTickets(now = new Date()) {
    this.requireAdmin();
    return this.s.tickets.map(t => {
      const u = this.s.users.find(x => x.id === t.userId);
      return { ...t, status: this.effectiveStatus(t, now), owner: u ? u.email : "?" };
    }).sort((a, b) => b.createdAt - a.createdAt);
  }
  adminCancelTicket(code, now = new Date()) {
    this.requireAdmin();
    const t = this.s.tickets.find(x => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    return this.cancelTicket(t, now);
  }
  adminTransactions() {
    this.requireAdmin();
    return this.s.transactions.map(t => { const u = this.s.users.find(x => x.id === t.userId); return { ...t, owner: u ? u.email : "?" }; }).sort((a, b) => b.createdAt - a.createdAt);
  }
  adminSetStationOpen(lineId, name, open) {
    this.requireAdmin(); stationIndex(lineId, name);
    if (open) delete this.s.config.closedStations[skey(lineId, name)]; else this.s.config.closedStations[skey(lineId, name)] = true;
  }
  adminSetLineOpen(lineId, open) {
    this.requireAdmin(); if (!LINES[lineId]) throw new MetroError("LINE_NOT_FOUND", "Tuyến không tồn tại");
    if (open) delete this.s.config.closedLines[lineId]; else this.s.config.closedLines[lineId] = true;
  }
  adminSetFares(f) { this.requireAdmin(); applyFares(f); this.s.config.fares = currentFares(); }
  adminResetFares() { this.requireAdmin(); applyFares(DEFAULT_FARES); delete this.s.config.fares; }
  /* Thống kê: doanh thu = giao dịch thành công trừ hoàn tiền (mô phỏng) */
  adminOverview(now = new Date()) {
    this.requireAdmin();
    const tx = this.s.transactions, paid = tx.filter(t => t.status === "SUCCESS"), refunded = tx.filter(t => t.status === "REFUNDED");
    const gross = paid.reduce((a, t) => a + t.amount, 0), refunds = -refunded.reduce((a, t) => a + t.amount, 0);
    const byStatus = {}; for (const t of this.s.tickets) { const st = this.effectiveStatus(t, now); byStatus[st] = (byStatus[st] || 0) + 1; }
    const byLine = {}, byType = {}, byDay = {};
    for (const t of this.s.tickets) {
      if (t.status === TICKET.CANCELLED) continue;
      byLine[t.lineId] = byLine[t.lineId] || { tickets: 0, revenue: 0 }; byLine[t.lineId].tickets++; byLine[t.lineId].revenue += t.price;
      byType[t.type] = byType[t.type] || { tickets: 0, revenue: 0 }; byType[t.type].tickets++; byType[t.type].revenue += t.price;
      const d = new Date(t.createdAt), k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      byDay[k] = (byDay[k] || 0) + t.price;
    }
    return { users: this.s.users.filter(u => u.role !== "admin").length, orders: this.s.orders.length, tickets: this.s.tickets.length,
      failedPayments: tx.filter(t => t.status === "FAILED").length, gross, refunds, net: gross - refunds, byStatus, byLine, byType, byDay };
  }
}
/* Dữ liệu minh họa cho bản demo (tài khoản mẫu). Chỉ dùng khi lưu trữ trống; xem README. */
function seedDemoAccounts(svc) {
  if (!svc.s.users.some(u => u.email === "admin@demo.vn")) svc.register({ name: "Quản trị viên", email: "admin@demo.vn", password: "admin123" }, "admin");
  if (!svc.s.users.some(u => u.email === "hanhkhach@demo.vn")) svc.register({ name: "Hành khách mẫu", email: "hanhkhach@demo.vn", password: "demo123" });
}
const api = { LINES, DEFAULT_FARES, FARE_BANDS, get DAY_PASS() { return DAY_PASS; }, MAX_QTY, MAX_ADVANCE_DAYS, FREE_AGE, EST_MIN_PER_STOP, TICKET, PAY_METHODS, MetroError, countStops, singleFare,
  unitPrice, orderTotal, quote, estimateMinutes, validateFares, applyFares, currentFares, validateTravelDate, isOperating, genCode, CODE_RE, validateEmail, validatePassword, hashPw,
  MetroService, seedDemoAccounts, dayStart };
if (typeof module !== "undefined") module.exports = api;
if (typeof window !== "undefined") window.MetroCore = api;
