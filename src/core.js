/* Lõi nghiệp vụ hệ thống đặt vé tàu điện Hà Nội (dùng chung cho giao diện và kiểm thử).
   Mọi kiểm tra quan trọng (giá, quyền, trạng thái, OTP) nằm ở lớp này; giao diện không được tin dữ liệu từ form. */
const Crypto = typeof require !== "undefined" ? require("./crypto.js") : window.MetroCrypto;
const Pay = typeof require !== "undefined" ? require("./payments.js") : window.MetroPay;
const QR = typeof require !== "undefined" ? require("./qr.js") : window.MetroQR;

const LINES = {
  "2A": { id: "2A", name: "Tuyến 2A Cát Linh – Hà Đông", km: 13.05,
    stations: ["Cát Linh","La Thành","Thái Hà","Láng","Thượng Đình","Vành Đai 3","Phùng Khoang","Văn Quán","Hà Đông","La Khê","Văn Khê","Yên Nghĩa"] },
  "3": { id: "3", name: "Tuyến 3.1 Nhổn – Cầu Giấy", km: 8.5,
    stations: ["Nhổn","Minh Khai","Phú Diễn","Cầu Diễn","Lê Đức Thọ","Đại học Quốc gia","Chùa Hà","Cầu Giấy"] }
};
const OPEN = { h: 5, m: 30 }, CLOSE = { h: 22, m: 0 };
const DEFAULT_FARES = { bands: [ { min: 1, max: 3, price: 8000 }, { min: 4, max: 7, price: 10000 }, { min: 8, max: null, price: 15000 } ], dayPass: 30000 };
const FARE_BANDS = [];
let DAY_PASS = 30000;
const MAX_QTY = 10, MAX_ADVANCE_DAYS = 7, FREE_AGE = 6, EST_MIN_PER_STOP = 2.5, HEADWAY_MIN = 8;
const TICKET = { PENDING: "PENDING", ACTIVE: "ACTIVE", USED: "USED", CANCELLED: "CANCELLED", EXPIRED: "EXPIRED" };
/* Máy trạng thái đặt chỗ (booking) – tách biệt với trạng thái thanh toán */
const BOOKING_FLOW = { DRAFT: ["PENDING_PAYMENT", "CONFIRMED", "CANCELLED"], PENDING_PAYMENT: ["CONFIRMED", "EXPIRED", "CANCELLED"], CONFIRMED: ["CANCELLED", "REFUND_PENDING"],
  REFUND_PENDING: ["REFUNDED", "CANCELLED"], EXPIRED: [], CANCELLED: [], REFUNDED: [] };
const PAYMENT_STATES = ["CREATED", "PENDING", "PROCESSING", "SUCCESS", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED"];
/* Lý do từ chối hoàn tiền (quản trị viên chọn; khách hàng nhìn thấy lý do này) */
const LOCK_REASONS = { FRAUD: "Có dấu hiệu gian lận hoặc hoạt động bất thường", TERMS: "Vi phạm điều khoản sử dụng", PAYMENT: "Tranh chấp hoặc hoàn ngược thanh toán", SECURITY: "Nghi ngờ tài khoản bị chiếm quyền – tạm khóa để bảo vệ bạn", REQUEST: "Theo yêu cầu của chủ tài khoản", OTHER: "Lý do khác" };
const REFUND_REJECT_REASONS = { TICKET_USED: "Vé đã được sử dụng để đi tàu", PAST_DEADLINE: "Yêu cầu hủy được gửi quá thời hạn cho phép (sau ngày/giờ đi)", NOT_REFUNDABLE: "Loại vé hoặc giao dịch này không thuộc diện hoàn tiền",
  PAYMENT_UNVERIFIED: "Chưa xác minh được khoản thanh toán của đơn hàng", DUPLICATE: "Yêu cầu hoàn tiền bị trùng lặp", POLICY_VIOLATION: "Vi phạm điều khoản sử dụng hoặc có dấu hiệu bất thường", OTHER: "Lý do khác" };
const DEFAULT_POLICY = { min: 8, lower: true, upper: true, digit: true, special: false };
const OTP_TTL_MS = 5 * 60000, OTP_MAX_ATTEMPTS = 5, OTP_COOLDOWN_MS = 30000, OTP_HOURLY_MAX = 5, LOGIN_MAX_FAILS = 5, LOGIN_LOCK_MS = 15 * 60000;

class MetroError extends Error { constructor(code, msg, extra) { super(msg); this.code = code; if (extra) Object.assign(this, extra); } }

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
  validateFares(f); FARE_BANDS.length = 0;
  f.bands.forEach((b) => FARE_BANDS.push({ min: b.min, max: b.max == null ? Infinity : b.max, price: b.price }));
  DAY_PASS = f.dayPass;
}
function currentFares() { return { bands: FARE_BANDS.map((b) => ({ min: b.min, max: b.max === Infinity ? null : b.max, price: b.price })), dayPass: DAY_PASS }; }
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
function validateAge(age) { if (!Number.isInteger(age) || age < 0 || age > 120) throw new MetroError("BAD_AGE", "Tuổi không hợp lệ"); }
function unitPrice({ lineId, from, to, type, age }) {
  validateAge(age);
  if (type !== "SINGLE" && type !== "DAY") throw new MetroError("BAD_TYPE", "Loại vé không hợp lệ");
  const stops = countStops(lineId, from, to);
  if (age < FREE_AGE) return 0;
  return type === "DAY" ? DAY_PASS : singleFare(stops);
}
function validateQty(q) { if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) throw new MetroError("BAD_QTY", "Số lượng vé từ 1 đến " + MAX_QTY); }
function passengerList(o) {
  if (Array.isArray(o.passengers)) { validateQty(o.passengers.length); return o.passengers.map((p) => ({ name: String(p.name || "").trim(), age: p.age })); }
  validateQty(o.qty);
  return Array.from({ length: o.qty }, () => ({ name: "", age: o.age }));
}
const legCount = (o) => (o.returnDate && o.type === "SINGLE" ? 2 : 1);
/* Tổng tiền: tính theo từng hành khách và từng chiều đi */
function orderTotal(o) {
  const per = passengerList(o).reduce((sum, p) => sum + unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age }), 0);
  return per * legCount(o);
}
function quote(o) {
  const stops = countStops(o.lineId, o.from, o.to), list = passengerList(o);
  const lines = list.map((p) => ({ name: p.name, age: p.age, price: unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age }) }));
  const legs = legCount(o);
  return { stops, minutes: estimateMinutes(stops), lines, legs, total: lines.reduce((a, l) => a + l.price, 0) * legs };
}
function estimateMinutes(stops) { return Math.round(stops * EST_MIN_PER_STOP); }
const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
/* Giờ tàu dự kiến: suy ra từ giờ mở cửa 05:30, giãn cách 8 phút (giữa 6 – 10 phút) và 2,5 phút/trạm. Không phải lịch chạy chính thức. */
function journeys({ lineId, from, to, date, now = new Date() }) {
  const L = LINES[lineId], a = stationIndex(lineId, from), stops = countStops(lineId, from, to), up = stationIndex(lineId, to) > a;
  const offset = Math.round((up ? a : L.stations.length - 1 - a) * EST_MIN_PER_STOP), end = CLOSE.h * 60 + CLOSE.m, base = OPEN.h * 60 + OPEN.m;
  const today = date && dayStart(date).getTime() === dayStart(now).getTime(), nowMin = now.getHours() * 60 + now.getMinutes();
  const lo = Math.min(a, stationIndex(lineId, to)), hi = Math.max(a, stationIndex(lineId, to));
  let via = L.stations.slice(lo + 1, hi); if (!up) via = via.reverse();
  const out = [];
  for (let t = base; ; t += HEADWAY_MIN) {
    const dep = t + offset; if (dep > end) break; if (today && dep < nowMin) continue;
    out.push({ depMin: dep, arrMin: dep + estimateMinutes(stops), depart: hhmm(dep), arrive: hhmm(dep + estimateMinutes(stops)), minutes: estimateMinutes(stops), stops, via, headway: HEADWAY_MIN });
  }
  return out;
}
function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function validateTravelDate(travel, now) {
  const diff = Math.round((dayStart(travel) - dayStart(now)) / 86400000);
  if (diff < 0) throw new MetroError("DATE_PAST", "Ngày đi không được ở quá khứ");
  if (diff > MAX_ADVANCE_DAYS) throw new MetroError("DATE_FAR", "Chỉ bán trước tối đa " + MAX_ADVANCE_DAYS + " ngày");
  return diff;
}
function isOperating(now) { const m = now.getHours() * 60 + now.getMinutes(); return m >= OPEN.h * 60 + OPEN.m && m <= CLOSE.h * 60 + CLOSE.m; }
function genCode(rand = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = "";
  for (let i = 0; i < 6; i++) s += A[Math.floor(rand() * A.length)];
  return "HNM-" + s;
}
const CODE_RE = /^HNM-[A-HJ-NP-Z2-9]{6}$/;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randStr(n, rand) { let s = ""; for (let i = 0; i < n; i++) s += ALPHA[Math.floor(rand() * ALPHA.length)]; return s; }

/* ---- Kiểm tra dữ liệu đầu vào ---- */
function validateEmail(e) { return typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim()); }
function normalizePhone(p) { let d = String(p || "").replace(/[\s.\-()]/g, ""); if (d.startsWith("+84")) d = "0" + d.slice(3); else if (/^84\d{9}$/.test(d)) d = "0" + d.slice(2); return d; }
function validatePhone(p) { return /^0(3|5|7|8|9)\d{8}$/.test(normalizePhone(p)); }
function validateUsername(u) { return typeof u === "string" && /^[a-z0-9_.]{3,20}$/.test(u.trim().toLowerCase()); }
function passwordRules(policy = DEFAULT_POLICY) {
  const r = [{ id: "min", label: "Tối thiểu " + policy.min + " ký tự", test: (p) => p.length >= policy.min }];
  if (policy.lower) r.push({ id: "lower", label: "Có chữ thường (a–z)", test: (p) => /[a-z]/.test(p) });
  if (policy.upper) r.push({ id: "upper", label: "Có chữ hoa (A–Z)", test: (p) => /[A-Z]/.test(p) });
  if (policy.digit) r.push({ id: "digit", label: "Có chữ số (0–9)", test: (p) => /\d/.test(p) });
  if (policy.special) r.push({ id: "special", label: "Có ký tự đặc biệt (!@#$…)", test: (p) => /[^A-Za-z0-9]/.test(p) });
  return r;
}
const checkPassword = (p, policy = DEFAULT_POLICY) => typeof p === "string" && passwordRules(policy).every((r) => r.test(p));
function validatePassword(p) { return checkPassword(p, DEFAULT_POLICY); }
function hashPw(p) { let h = 5381; for (const c of p) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(16); } /* chỉ dùng để nhận diện mật khẩu kiểu cũ khi nâng cấp */
function maskEmail(e) { const [l, d] = String(e).split("@"); return l.charAt(0) + "*".repeat(Math.max(2, l.length - 2)) + (l.length > 1 ? l.slice(-1) : "") + "@" + (d || ""); }
function maskPhone(p) { const n = normalizePhone(p); return n.slice(0, 2) + "*".repeat(Math.max(4, n.length - 4)) + n.slice(-2); }
function ageOn(dob, date) { const b = new Date(dob), d = new Date(date); let a = d.getFullYear() - b.getFullYear(); if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--; return a; }
const skey = (lineId, name) => lineId + "|" + name;
const PAY_METHODS = Object.fromEntries(Pay.METHOD_ORDER.map((k) => [k, Pay.METHODS[k].name]));
const LEGACY_METHOD = { EWALLET: "MOMO", CARD: "CARD_INTL", BANK: "BANK_QR" };
const ACTIVE_PAY = ["CREATED", "PENDING", "PROCESSING"];

class MetroService {
  constructor(state, rand = Math.random) {
    this.s = state || {};
    for (const k of ["users", "tickets", "orders", "transactions", "otps", "resetTokens", "refunds", "audit"]) this.s[k] = this.s[k] || [];
    this.s.otpSends = this.s.otpSends || {};
    const c = (this.s.config = this.s.config || {});
    c.closedStations = c.closedStations || {}; c.closedLines = c.closedLines || {};
    c.passwordPolicy = { ...DEFAULT_POLICY, ...(c.passwordPolicy || {}) };
    c.qrSecret = c.qrSecret || Crypto.randomHex(24);
    const pc = (c.payments = c.payments || {});
    pc.methods = { ...Object.fromEntries(Pay.METHOD_ORDER.map((k) => [k, true])), ...(pc.methods || {}) };
    pc.windowMinutes = pc.windowMinutes || 15; pc.payLaterHours = pc.payLaterHours || 24;
    if (pc.sandbox === undefined) pc.sandbox = true;
    pc.banks = pc.banks && pc.banks.length ? pc.banks : Pay.DEFAULT_BANKS;
    pc.qrBank = pc.qrBank || { bank: "Ngân hàng thử nghiệm (Sandbox)", accountNo: "0000000000", accountName: "HANOI METRO SANDBOX" };
    applyFares(c.fares || DEFAULT_FARES);
    this.rand = rand; this.srand = rand === Math.random ? Crypto.secureRandom : rand;
    this.session = null; this.remember = false; this.mailer = null;
    this.migrate();
  }
  /* Nâng cấp dữ liệu cũ lên mô hình hiện tại (không làm mất dữ liệu) */
  migrate() {
    const local = (u) => (u.email || "").split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 20);
    for (const u of this.s.users) {
      if (u.email === "admin@demo.vn") u.email = "admin@hanoimetro.vn";
      if (u.email === "hanhkhach@demo.vn") { u.email = "khachhang@example.com"; u.name = "Nguyễn Văn A"; }
      if (!u.username) { const b = local(u).padEnd(3, "x"); let n = b, i = 1; while (this.s.users.some((x) => x !== u && x.username === n)) n = (b + ++i).slice(0, 20); u.username = n; }
      if (!u.verified) u.verified = { email: true, phone: false };
      u.phone = u.phone || ""; u.failed = u.failed || 0; u.saved = u.saved || [];
    }
    for (const r of this.s.refunds) if (r.status === "REJECTED" && !r.rejectReason) { r.rejectCode = "OTHER"; r.rejectReason = "Yêu cầu không đáp ứng điều kiện hoàn tiền"; }
    for (const t of this.s.transactions) {
      t.events = t.events || []; t.callbacks = t.callbacks || []; t.kind = t.kind || (t.amount < 0 ? "REFUND" : "PAYMENT");
      t.method = LEGACY_METHOD[t.method] || t.method;
      if (t.kind === "PAYMENT" && ["FAILED", "EXPIRED", "CANCELLED"].includes(t.status) && !t.reason) t.reason = t.note && !/^Thanh toán trực tuyến$/.test(t.note) ? t.note : ({ FAILED: "Giao dịch bị từ chối bởi cổng thanh toán", EXPIRED: "Quá thời hạn thanh toán", CANCELLED: "Giao dịch bị hủy" }[t.status]);
      t.note = String(t.note || "").replace("Thanh toán mô phỏng", "Thanh toán trực tuyến").replace("Hoàn tiền mô phỏng vé", "Hoàn tiền vé");
    }
    for (const o of this.s.orders) {
      if (o.bookingStatus === "PENDING") o.bookingStatus = "PENDING_PAYMENT";
      if (o.paymentStatus === "PAID") o.paymentStatus = "SUCCESS";
      o.bookRef = o.bookRef || o.ref; o.method = LEGACY_METHOD[o.method] || o.method;
      const k = this.s.tickets.find((x) => x.orderId === o.id);
      if (k) { o.lineId = o.lineId || k.lineId; o.from = o.from || k.from; o.to = o.to || k.to; o.type = o.type || k.type; o.travelDate = o.travelDate || k.travelDate; }
      o.contact = o.contact || { name: "", phone: "", email: "" };
      if (!o.expiresAt) o.expiresAt = Math.max((o.createdAt || 0) + 15 * 60000, o.travelDate || 0);
    }
  }
  log(action, target, detail, now = new Date()) {
    const u = this.s.users.find((x) => x.id === this.session);
    this.s.audit.push({ id: this.s.audit.length + 1, ts: now.getTime(), actor: u ? u.email : "hệ thống", action, target: target == null ? "" : String(target), detail: detail || "" });
    if (this.s.audit.length > 2000) this.s.audit.splice(0, this.s.audit.length - 2000);
  }
  userById(id) { return this.s.users.find((x) => x.id === id); }
  publicUser(u) {
    return { id: u.id, name: u.name, username: u.username, email: u.email, phone: u.phone || "", role: u.role || "passenger", dob: u.dob || "", gender: u.gender || "",
      idType: (u.idDoc && u.idDoc.type) || "", idNumber: u.idDoc ? u.idDoc.number : "", verified: { ...u.verified }, isVerified: !!(u.verified.email || u.verified.phone), createdAt: u.createdAt || 0 };
  }
  /* ---------- Đăng ký & xác minh ---------- */
  usernameAvailable(username) { const n = String(username || "").trim().toLowerCase(); return validateUsername(n) && !this.s.users.some((u) => u.username === n); }
  policy() { return { ...this.s.config.passwordPolicy }; }
  /* Cấu hình công khai cho giao diện (không gồm khóa bí mật): trạng thái ga/tuyến, biểu giá, chính sách mật khẩu, cấu hình thanh toán */
  publicConfig() { const c = this.s.config; return { closedLines: { ...c.closedLines }, closedStations: { ...c.closedStations }, fares: currentFares(), policy: this.policy(), pay: this.payConfig() }; }
  /* Tạo tài khoản đã xác minh (dùng cho quản trị viên tạo tài khoản, dữ liệu khởi tạo và kiểm thử) */
  register({ name, username, email, phone, password }, role = "passenger", opts = {}) {
    const f = this.validateSignUp({ name, username, email, phone, password, confirm: password, acceptTerms: true }, { optionalUsername: true, optionalPhone: true, skipPolicy: opts.skipPolicy });
    if (Object.keys(f).length) throw new MetroError(f.name ? "BAD_NAME" : f.email ? (f.email.includes("đã") ? "EMAIL_EXISTS" : "BAD_EMAIL") : f.password ? "BAD_PASSWORD" : "VALIDATION", Object.values(f)[0], { fields: f });
    return this.publicUser(this.createUser({ name, username, email, phone, password }, role, true));
  }
  createUser({ name, username, email, phone, password }, role, verified) {
    const em = email.trim().toLowerCase(), salt = Crypto.randomHex(16, this.srand);
    let un = (username || "").trim().toLowerCase();
    if (!un) { const base = em.split("@")[0].replace(/[^a-z0-9_.]/g, "").slice(0, 16).padEnd(3, "x"); un = base; let i = 1; while (this.s.users.some((x) => x.username === un)) un = base + ++i; }
    const u = { id: this.s.users.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: name.trim(), username: un, email: em, phone: phone ? normalizePhone(phone) : "", salt, pwHash: Crypto.hashPassword(password, salt),
      role, verified: { email: !!verified, phone: false }, createdAt: Date.now(), failed: 0, saved: [] };
    this.s.users.push(u); return u;
  }
  validateSignUp(d, opt = {}) {
    const f = {}, em = String(d.email || "").trim().toLowerCase();
    if (!d.name || d.name.trim().length < (opt.optionalUsername ? 1 : 2)) f.name = "Vui lòng nhập họ tên (tối thiểu 2 ký tự)";
    if (!(opt.optionalUsername && !d.username)) { if (!validateUsername(d.username)) f.username = "Tên đăng nhập 3–20 ký tự: chữ thường, số, dấu . hoặc _"; else if (!this.usernameAvailable(d.username)) f.username = "Tên đăng nhập đã được sử dụng"; }
    if (!validateEmail(em)) f.email = "Email không hợp lệ"; else if (this.s.users.some((u) => u.email === em)) f.email = "Email đã được đăng ký";
    if (!(opt.optionalPhone && !d.phone)) { if (!validatePhone(d.phone)) f.phone = "Số điện thoại Việt Nam không hợp lệ (ví dụ 0912345678)"; else if (this.s.users.some((u) => u.phone && u.phone === normalizePhone(d.phone))) f.phone = "Số điện thoại đã được đăng ký"; }
    if (!opt.skipPolicy && !checkPassword(d.password, this.s.config.passwordPolicy)) f.password = "Mật khẩu chưa đáp ứng yêu cầu bảo mật";
    if (opt.skipPolicy && (typeof d.password !== "string" || d.password.length < 6)) f.password = "Mật khẩu quá ngắn";
    if (d.password !== d.confirm) f.confirm = "Mật khẩu nhập lại không khớp";
    if (!d.acceptTerms) f.terms = "Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật";
    return f;
  }
  /* Đăng ký công khai: tạo tài khoản CHƯA xác minh và gửi OTP */
  signUp(d, now = new Date()) {
    const f = this.validateSignUp(d), channel = d.channel === "sms" ? "sms" : "email";
    if (Object.keys(f).length) throw new MetroError("VALIDATION", "Vui lòng kiểm tra lại thông tin đăng ký", { fields: f });
    const u = this.createUser(d, "passenger", false); this.log("SIGNUP", u.email, "Đăng ký, chờ xác minh qua " + channel, now);
    return { userId: u.id, otp: this.issueOtp("register", u.id, channel, channel === "sms" ? u.phone : u.email, now) };
  }
  /* ---------- OTP ---------- */
  issueOtp(purpose, userId, channel, dest, now, existing) {
    const key = purpose + "|" + String(dest).toLowerCase(), t = now.getTime();
    const sends = (this.s.otpSends[key] = (this.s.otpSends[key] || []).filter((x) => t - x < 3600000));
    if (sends.length && t - sends[sends.length - 1] < OTP_COOLDOWN_MS) throw new MetroError("OTP_COOLDOWN", "Vui lòng đợi trước khi yêu cầu mã mới", { retryAfter: Math.ceil((OTP_COOLDOWN_MS - (t - sends[sends.length - 1])) / 1000) });
    if (sends.length >= OTP_HOURLY_MAX) throw new MetroError("OTP_RATE_LIMIT", "Bạn đã yêu cầu mã quá nhiều lần, vui lòng thử lại sau", { retryAfter: Math.ceil((3600000 - (t - sends[0])) / 1000) });
    const code = Crypto.randomDigits(6, this.srand), rec = existing || { id: this.s.otps.reduce((m, x) => Math.max(m, x.id), 0) + 1, purpose, userId, channel, dest };
    rec.channel = channel; rec.dest = dest; rec.salt = Crypto.randomHex(12, this.srand); rec.hash = Crypto.sha256(rec.salt + code);
    rec.exp = t + OTP_TTL_MS; rec.attempts = 0; rec.used = false; rec.locked = false; rec.sentAt = t;
    if (!existing) this.s.otps.push(rec);
    sends.push(t);
    if (userId && this.mailer) this.mailer({ channel, to: dest, code, purpose, otpId: rec.id, at: t }); /* chỉ gửi qua kênh giao nhận; KHÔNG trả mã về giao diện */
    return { otpId: rec.id, channel, to: channel === "sms" ? maskPhone(dest) : maskEmail(dest), expiresAt: rec.exp, resendAt: t + OTP_COOLDOWN_MS };
  }
  resendOtp(otpId, now = new Date()) {
    const rec = this.s.otps.find((x) => x.id === otpId); if (!rec || rec.used) throw new MetroError("OTP_INVALID", "Phiên xác minh không còn hiệu lực");
    return this.issueOtp(rec.purpose, rec.userId, rec.channel, rec.dest, now, rec);
  }
  otpInfo(otpId, now = new Date()) {
    const rec = this.s.otps.find((x) => x.id === otpId); if (!rec || rec.used) return null;
    return { otpId, purpose: rec.purpose, channel: rec.channel, to: rec.channel === "sms" ? maskPhone(rec.dest) : maskEmail(rec.dest), expiresAt: rec.exp, resendAt: rec.sentAt + OTP_COOLDOWN_MS, expired: now.getTime() > rec.exp, locked: !!rec.locked };
  }
  verifyOtp(otpId, code, now = new Date()) {
    const rec = this.s.otps.find((x) => x.id === otpId);
    if (!rec || rec.used) throw new MetroError("OTP_INVALID", "Phiên xác minh không còn hiệu lực, vui lòng gửi lại mã");
    if (rec.locked) throw new MetroError("OTP_LOCKED", "Bạn đã nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới");
    if (now.getTime() > rec.exp) throw new MetroError("OTP_EXPIRED", "Mã xác minh đã hết hạn. Vui lòng gửi lại mã");
    if (!/^\d{6}$/.test(String(code))) throw new MetroError("OTP_FORMAT", "Mã gồm 6 chữ số");
    if (!Crypto.safeEqual(Crypto.sha256(rec.salt + code), rec.hash)) {
      rec.attempts++;
      if (rec.attempts >= OTP_MAX_ATTEMPTS) { rec.locked = true; this.log("OTP_LOCKED", rec.purpose, "Nhập sai OTP quá số lần", now); throw new MetroError("OTP_LOCKED", "Bạn đã nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới"); }
      throw new MetroError("OTP_WRONG", "Mã xác minh không đúng. Còn " + (OTP_MAX_ATTEMPTS - rec.attempts) + " lần thử", { remaining: OTP_MAX_ATTEMPTS - rec.attempts });
    }
    rec.used = true; return rec;
  }
  confirmSignUp(otpId, code, now = new Date()) {
    const pre = this.s.otps.find((x) => x.id === otpId); if (pre && pre.purpose !== "register") throw new MetroError("OTP_INVALID", "Phiên xác minh không hợp lệ");
    const rec = this.verifyOtp(otpId, code, now), u = this.userById(rec.userId);
    u.verified[rec.channel === "sms" ? "phone" : "email"] = true; u.verifiedAt = now.getTime(); u.failed = 0;
    this.session = u.id; this.log("VERIFIED", u.email, "Xác minh tài khoản qua " + rec.channel, now); return this.publicUser(u);
  }
  /* Đổi email/số điện thoại nhận mã khi chưa xác minh */
  changeVerifyDestination(otpId, channel, dest, now = new Date()) {
    const rec = this.s.otps.find((x) => x.id === otpId); if (!rec || rec.used || rec.purpose !== "register") throw new MetroError("OTP_INVALID", "Phiên xác minh không còn hiệu lực");
    const u = this.userById(rec.userId); if (u.verified.email || u.verified.phone) throw new MetroError("OTP_INVALID", "Tài khoản đã được xác minh");
    channel = channel === "sms" ? "sms" : "email";
    if (channel === "email") { const em = String(dest).trim().toLowerCase(); if (!validateEmail(em)) throw new MetroError("BAD_EMAIL", "Email không hợp lệ"); if (this.s.users.some((x) => x.id !== u.id && x.email === em)) throw new MetroError("EMAIL_EXISTS", "Email đã được đăng ký"); u.email = em; dest = em; }
    else { if (!validatePhone(dest)) throw new MetroError("BAD_PHONE", "Số điện thoại không hợp lệ"); const ph = normalizePhone(dest); if (this.s.users.some((x) => x.id !== u.id && x.phone === ph)) throw new MetroError("PHONE_EXISTS", "Số điện thoại đã được đăng ký"); u.phone = ph; dest = ph; }
    return this.issueOtp("register", u.id, channel, dest, now, rec);
  }
  /* Gửi OTP cho tài khoản chưa xác minh (sau khi đăng nhập báo NOT_VERIFIED) */
  requestVerification(userId, channel, now = new Date()) {
    const u = this.userById(userId); if (!u || u.verified.email || u.verified.phone) throw new MetroError("OTP_INVALID", "Tài khoản không cần xác minh");
    channel = channel === "sms" && u.phone ? "sms" : "email";
    return this.issueOtp("register", u.id, channel, channel === "sms" ? u.phone : u.email, now);
  }
  /* ---------- Đăng nhập ---------- */
  findUser(identifier) {
    const id = String(identifier || "").trim().toLowerCase(); if (!id) return null;
    return this.s.users.find((u) => u.email === id || u.username === id || (u.phone && validatePhone(id) && u.phone === normalizePhone(id))) || null;
  }
  checkPw(u, password) {
    if (u.pwHash) return Crypto.safeEqual(Crypto.hashPassword(String(password), u.salt), u.pwHash);
    return u.pw !== undefined && Crypto.safeEqual(hashPw(String(password)), u.pw);
  }
  setPw(u, password) { u.salt = Crypto.randomHex(16, this.srand); u.pwHash = Crypto.hashPassword(password, u.salt); delete u.pw; }
  login(identifier, password, opts = {}, now = new Date()) {
    const u = this.findUser(identifier), bad = new MetroError("BAD_LOGIN", "Tên đăng nhập hoặc mật khẩu không đúng");
    if (!u) { this.log("LOGIN_FAILED", identifier, "Không tìm thấy tài khoản", now); throw bad; }
    if (u.lockedUntil && u.lockedUntil > now.getTime()) throw new MetroError("ACCOUNT_LOCKED", "Tài khoản tạm khóa do đăng nhập sai nhiều lần", { retryAfter: Math.ceil((u.lockedUntil - now.getTime()) / 1000) });
    if (!this.checkPw(u, password)) {
      u.failed = (u.failed || 0) + 1;
      if (u.failed >= LOGIN_MAX_FAILS) { u.lockedUntil = now.getTime() + LOGIN_LOCK_MS; u.failed = 0; this.log("ACCOUNT_LOCKED", u.email, "Khóa tạm do đăng nhập sai", now); throw new MetroError("ACCOUNT_LOCKED", "Tài khoản tạm khóa 15 phút do đăng nhập sai nhiều lần", { retryAfter: LOGIN_LOCK_MS / 1000 }); }
      this.log("LOGIN_FAILED", u.email, "Sai mật khẩu", now); throw bad;
    }
    if (u.disabled) throw new MetroError("ACCOUNT_DISABLED", "Tài khoản đã bị khóa" + (u.disabledReason ? ". Lý do: " + u.disabledReason : "") + ". Vui lòng liên hệ hỗ trợ " + (typeof MetroData !== "undefined" && MetroData.HOTLINE ? MetroData.HOTLINE : "1900 636 535") + " để được giải quyết.");
    if (!u.verified.email && !u.verified.phone) throw new MetroError("NOT_VERIFIED", "Tài khoản chưa được xác minh", { userId: u.id });
    if (!u.pwHash) this.setPw(u, password);
    u.failed = 0; u.lockedUntil = 0; this.session = u.id; this.remember = !!opts.remember; this.log("LOGIN", u.email, "", now);
    return this.publicUser(u);
  }
  logout() { if (this.session) this.log("LOGOUT", ""); this.session = null; this.remember = false; }
  requireUser() { if (!this.session) throw new MetroError("NOT_LOGGED_IN", "Vui lòng đăng nhập để thực hiện"); return this.session; }
  currentUser() { const u = this.userById(this.session); return u ? this.publicUser(u) : null; }
  requireAdmin() {
    const uid = this.requireUser(), u = this.userById(uid);
    if (!u || u.role !== "admin") throw new MetroError("FORBIDDEN", "Chức năng chỉ dành cho quản trị viên");
    return u;
  }
  /* ---------- Quên mật khẩu ---------- */
  requestPasswordReset(identifier, channel, now = new Date()) {
    const u = this.findUser(identifier); channel = channel === "sms" ? "sms" : "email";
    const dest = u ? (channel === "sms" ? u.phone : u.email) : "";
    if (u && dest && !u.disabled) return this.issueOtp("reset", u.id, channel, dest, now);
    /* không tiết lộ tài khoản có tồn tại hay không: vẫn trả về một phiên giống hệt nhưng không gửi mã */
    const shown = String(identifier || "").trim(); if (!shown) throw new MetroError("BAD_INPUT", "Vui lòng nhập email hoặc số điện thoại");
    const r = this.issueOtp("reset", null, channel, shown, now), rec = this.s.otps.find((x) => x.id === r.otpId); rec.hash = Crypto.randomHex(64, this.srand);
    return { ...r, to: validateEmail(shown) ? maskEmail(shown) : maskPhone(shown) };
  }
  verifyResetOtp(otpId, code, now = new Date()) {
    const pre = this.s.otps.find((x) => x.id === otpId); if (pre && pre.purpose !== "reset") throw new MetroError("OTP_INVALID", "Phiên xác minh không hợp lệ");
    const rec = this.verifyOtp(otpId, code, now); if (!rec.userId) throw new MetroError("OTP_INVALID", "Phiên xác minh không hợp lệ");
    const token = Crypto.randomHex(40, this.srand); this.s.resetTokens.push({ hash: Crypto.sha256(token), userId: rec.userId, exp: now.getTime() + 10 * 60000 });
    return { resetToken: token };
  }
  resetPasswordWithToken(token, newPw, now = new Date()) {
    const h = Crypto.sha256(String(token)), r = this.s.resetTokens.find((x) => x.hash === h);
    if (!r || r.exp < now.getTime()) throw new MetroError("BAD_TOKEN", "Phiên đặt lại mật khẩu đã hết hạn, vui lòng thực hiện lại");
    if (!checkPassword(newPw, this.s.config.passwordPolicy)) throw new MetroError("BAD_PASSWORD", "Mật khẩu chưa đáp ứng yêu cầu bảo mật");
    const u = this.userById(r.userId); this.setPw(u, newPw); u.failed = 0; u.lockedUntil = 0;
    this.s.resetTokens = this.s.resetTokens.filter((x) => x !== r); this.log("PASSWORD_RESET", u.email, "", now);
  }
  changePassword(oldPw, newPw) {
    const u = this.userById(this.requireUser());
    if (!this.checkPw(u, oldPw)) throw new MetroError("BAD_LOGIN", "Mật khẩu hiện tại không đúng");
    if (!checkPassword(newPw, this.s.config.passwordPolicy)) throw new MetroError("BAD_PASSWORD", "Mật khẩu chưa đáp ứng yêu cầu bảo mật");
    this.setPw(u, newPw); this.log("PASSWORD_CHANGED", u.email);
  }
  /* ---------- Hồ sơ & hành khách đã lưu ---------- */
  updateProfile({ name, phone, dob, gender, idType, idNumber }) {
    const u = this.userById(this.requireUser());
    if (!name || name.trim().length < 2) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên");
    if (phone && !validatePhone(phone)) throw new MetroError("BAD_PHONE", "Số điện thoại không hợp lệ");
    if (phone && this.s.users.some((x) => x.id !== u.id && x.phone === normalizePhone(phone))) throw new MetroError("PHONE_EXISTS", "Số điện thoại đã được dùng bởi tài khoản khác");
    if (dob) { const a = ageOn(dob, new Date()); if (isNaN(a) || a < 0 || a > 120) throw new MetroError("BAD_DOB", "Ngày sinh không hợp lệ"); }
    if (gender && !["male", "female", "other"].includes(gender)) throw new MetroError("BAD_GENDER", "Giới tính không hợp lệ");
    let doc = null;
    if (idNumber) {
      const n = String(idNumber).trim().toUpperCase(), t = idType || "CCCD", ok = { CCCD: /^\d{12}$/, CMND: /^\d{9}$/, PASSPORT: /^[A-Z0-9]{6,9}$/ }[t];
      if (!ok || !ok.test(n)) throw new MetroError("BAD_ID", "Số giấy tờ không hợp lệ (CCCD 12 số, CMND 9 số, hộ chiếu 6–9 ký tự)");
      doc = { type: t, number: n };
    }
    u.name = name.trim(); const ph = phone ? normalizePhone(phone) : ""; if (ph !== u.phone) u.verified.phone = false; u.phone = ph; u.dob = dob || ""; u.gender = gender || ""; u.idDoc = doc;
    return this.publicUser(u);
  }
  savedPassengers() { return this.userById(this.requireUser()).saved.map((p) => ({ ...p })); }
  saveSavedPassenger({ id, name, dob, relation }) {
    const u = this.userById(this.requireUser());
    if (!name || name.trim().length < 2) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên hành khách");
    if (!dob) throw new MetroError("BAD_DOB", "Vui lòng nhập ngày sinh để xác định loại vé");
    const a = ageOn(dob, new Date()); if (isNaN(a) || a < 0 || a > 120) throw new MetroError("BAD_DOB", "Ngày sinh không hợp lệ");
    if (id) { const p = u.saved.find((x) => x.id === id); if (!p) throw new MetroError("NOT_FOUND", "Không tìm thấy hành khách"); Object.assign(p, { name: name.trim(), dob, relation: relation || "" }); return { ...p }; }
    if (u.saved.length >= 20) throw new MetroError("LIMIT", "Chỉ lưu tối đa 20 hành khách");
    const p = { id: u.saved.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: name.trim(), dob, relation: relation || "" }; u.saved.push(p); return { ...p };
  }
  removeSavedPassenger(id) { const u = this.userById(this.requireUser()); u.saved = u.saved.filter((x) => x.id !== id); }
  /* ---------- Vận hành ---------- */
  isStationOpen(lineId, name) { return !this.s.config.closedLines[lineId] && !this.s.config.closedStations[skey(lineId, name)]; }
  assertTravelable(lineId, from, to) {
    countStops(lineId, from, to);
    if (this.s.config.closedLines[lineId]) throw new MetroError("LINE_CLOSED", "Tuyến tạm ngừng khai thác");
    for (const n of [from, to]) if (!this.isStationOpen(lineId, n)) throw new MetroError("STATION_CLOSED", "Ga " + n + " tạm đóng cửa");
  }
  uniqueCode() {
    for (let i = 0; i < 1000; i++) { const c = genCode(this.rand); if (!this.s.tickets.some(t => t.code === c)) return c; }
    throw new MetroError("CODE_EXHAUSTED", "Không tạo được mã vé duy nhất");
  }
  newRef(prefix) {
    for (let i = 0; i < 1000; i++) {
      const r = prefix + "-" + randStr(8, this.rand);
      if (!this.s.transactions.some(t => t.ref === r) && !this.s.orders.some(o => o.ref === r || o.bookRef === r) && !this.s.refunds.some(x => x.ref === r)) return r;
    }
    throw new MetroError("CODE_EXHAUSTED", "Không tạo được mã duy nhất");
  }
  /* Mã QR của vé: chỉ phát hành cho vé đã thanh toán (ACTIVE); có chữ ký để phát hiện mã bị làm giả */
  ticketQrPayload(t) { return "HNM1|" + t.code + "|" + Crypto.sha256(t.code + "|" + this.s.config.qrSecret).slice(0, 10); }
  parseTicketInput(text) {
    const s = String(text || "").trim().toUpperCase();
    if (CODE_RE.test(s)) return { code: s };
    const m = /^HNM1\|(HNM-[A-HJ-NP-Z2-9]{6})\|([0-9a-f]{10})$/i.exec(String(text || "").trim());
    if (!m) return { error: "Mã vé hoặc mã QR không hợp lệ" };
    const code = m[1].toUpperCase(), sig = Crypto.sha256(code + "|" + this.s.config.qrSecret).slice(0, 10);
    return Crypto.safeEqual(sig, m[2].toLowerCase()) ? { code } : { error: "Mã QR không hợp lệ (sai chữ ký)" };
  }
  /* ---------- Máy trạng thái đặt chỗ ---------- */
  transition(order, to) {
    const ok = (BOOKING_FLOW[order.bookingStatus] || []).includes(to);
    if (!ok) throw new MetroError("INVALID_TRANSITION", "Không thể chuyển đơn từ " + order.bookingStatus + " sang " + to);
    order.bookingStatus = to;
  }
  /* Dọn các đơn/lần thanh toán quá hạn (gọi trước mỗi thao tác đọc/ghi liên quan) */
  sweep(now = new Date()) {
    const t = now.getTime();
    for (const o of this.s.orders) {
      if (o.bookingStatus !== "PENDING_PAYMENT") continue;
      const pays = this.s.transactions.filter((x) => x.orderId === o.id && x.kind === "PAYMENT" && ACTIVE_PAY.includes(x.status));
      const laterHold = pays.find((x) => x.method === "PAY_LATER");
      const limit = laterHold ? laterHold.expiresAt : o.expiresAt;
      for (const p of pays) if (p.expiresAt && p.expiresAt <= t && p.method !== "PAY_LATER") { p.status = "EXPIRED"; p.events.push({ ts: t, type: "EXPIRED", note: "Hết thời hạn thanh toán" }); }
      if (limit <= t) {
        for (const p of pays) if (ACTIVE_PAY.includes(p.status)) { p.status = "EXPIRED"; p.events.push({ ts: t, type: "EXPIRED", note: "Hết thời hạn giữ chỗ" }); }
        this.transition(o, "EXPIRED"); o.paymentStatus = "EXPIRED";
        for (const k of this.s.tickets) if (k.orderId === o.id && k.status === TICKET.PENDING) { k.status = TICKET.CANCELLED; k.cancelledAt = t; }
        this.log("BOOKING_EXPIRED", o.bookRef, "", now);
      }
    }
  }
  createBooking(o, now = new Date()) {
    const uid = this.requireUser(); this.sweep(now);
    if (o.idempotencyKey) { const dup = this.s.orders.find((x) => x.userId === uid && x.key === o.idempotencyKey); if (dup) return { ...this.bookingResult(dup), duplicate: true }; }
    if (!o.travelDate) throw new MetroError("DATE_REQUIRED", "Vui lòng chọn ngày đi");
    validateTravelDate(o.travelDate, now);
    this.assertTravelable(o.lineId, o.from, o.to);
    const list = passengerList(o);
    if (Array.isArray(o.passengers) && list.some((p) => !p.name)) throw new MetroError("BAD_NAME", "Vui lòng nhập họ tên từng hành khách");
    let ret = null;
    if (o.returnDate) {
      if (o.type !== "SINGLE") throw new MetroError("ROUND_DAY", "Vé ngày không áp dụng khứ hồi");
      ret = dayStart(o.returnDate); validateTravelDate(ret, now);
      if (ret.getTime() < dayStart(o.travelDate).getTime()) throw new MetroError("RETURN_BEFORE", "Ngày về phải sau hoặc bằng ngày đi");
    }
    const c = o.contact || {};
    if (c.email && !validateEmail(c.email)) throw new MetroError("BAD_EMAIL", "Email liên hệ không hợp lệ");
    if (c.phone && !validatePhone(c.phone)) throw new MetroError("BAD_PHONE", "Số điện thoại liên hệ không hợp lệ");
    const total = orderTotal({ ...o, returnDate: ret }), id = this.s.orders.reduce((m, x) => Math.max(m, x.id), 0) + 1, bookRef = this.newRef("BK"), t = now.getTime();
    const order = { id, userId: uid, lineId: o.lineId, from: o.from, to: o.to, type: o.type, travelDate: dayStart(o.travelDate).getTime(), returnDate: ret ? ret.getTime() : null,
      outTime: o.outTime || "", retTime: o.retTime || "", contact: { name: c.name || "", phone: c.phone ? normalizePhone(c.phone) : "", email: c.email || "" },
      total, ref: bookRef, bookRef, key: o.idempotencyKey || null, bookingStatus: "DRAFT", paymentStatus: total > 0 ? "UNPAID" : "FREE", method: null,
      createdAt: t, expiresAt: t + this.s.config.payments.windowMinutes * 60000 };
    const legs = ret ? [["OUT", order.travelDate], ["RETURN", order.returnDate]] : [["OUT", order.travelDate]];
    for (const [leg, d] of legs) for (const p of list) {
      this.s.tickets.push({ code: this.uniqueCode(), orderId: id, userId: uid, lineId: o.lineId, from: leg === "OUT" ? o.from : o.to, to: leg === "OUT" ? o.to : o.from, type: o.type, age: p.age,
        price: unitPrice({ lineId: o.lineId, from: o.from, to: o.to, type: o.type, age: p.age }), passengerName: p.name, travelDate: d, leg, status: total > 0 ? TICKET.PENDING : TICKET.ACTIVE, createdAt: t });
    }
    this.s.orders.push(order);
    if (total > 0) this.transition(order, "PENDING_PAYMENT"); else { this.transition(order, "CONFIRMED"); order.paidAt = t; }
    this.log("BOOKING_CREATED", bookRef, "Tổng " + total, now);
    return this.bookingResult(order);
  }
  bookingResult(o) { return { orderId: o.id, bookRef: o.bookRef, ref: o.ref, total: o.total, expiresAt: o.expiresAt, bookingStatus: o.bookingStatus, tickets: this.s.tickets.filter((t) => t.orderId === o.id) }; }

  /* ---------- Thanh toán (bộ mô phỏng nằm ở payments.js, tách khỏi nghiệp vụ đặt chỗ) ---------- */
  payConfig() { const p = this.s.config.payments; return { ...p, methods: { ...p.methods }, banks: p.banks.slice(), qrBank: { ...p.qrBank } }; }
  availableMethods(orderId) {
    const o = orderId ? this.ownOrder(orderId) : null, on = this.s.config.payments.methods;
    return Pay.METHOD_ORDER.filter((k) => on[k] && !(k === "PAY_LATER" && o && !this.canPayLater(o))).map((k) => ({ id: k, ...Pay.METHODS[k] }));
  }
  canPayLater(o, now = new Date()) { return Math.round((dayStart(new Date(o.travelDate)) - dayStart(now)) / 86400000) >= 1; }
  ownOrder(id) {
    const uid = this.requireUser(), o = this.s.orders.find((x) => x.id === Number(id));
    if (!o) throw new MetroError("ORDER_NOT_FOUND", "Không tìm thấy đơn đặt chỗ");
    if (o.userId !== uid) throw new MetroError("FORBIDDEN", "Đơn không thuộc tài khoản này");
    return o;
  }
  ownPayment(id) {
    const uid = this.requireUser(), p = this.s.transactions.find((x) => x.id === Number(id) && x.kind === "PAYMENT");
    if (!p) throw new MetroError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch");
    if (p.userId !== uid) throw new MetroError("FORBIDDEN", "Giao dịch không thuộc tài khoản này");
    return p;
  }
  paymentView(p) {
    const o = this.s.orders.find((x) => x.id === p.orderId);
    const qrPayload = ["HNMPAY", p.method, p.ref, p.amount, o ? o.bookRef : "", Crypto.sha256(p.ref + "|" + p.amount + "|" + this.s.config.qrSecret).slice(0, 6)].join("|");
    const rest = { ...p };
    return { ...rest, qrPayload, qrBank: this.s.config.payments.qrBank, bookRef: o ? o.bookRef : "", methodName: (Pay.METHODS[p.method] || {}).name || p.method || "—" };
  }
  startPayment(orderId, method, opts = {}, now = new Date()) {
    this.sweep(now); const o = this.ownOrder(orderId), cfg = this.s.config.payments;
    if (o.bookingStatus !== "PENDING_PAYMENT") throw new MetroError("ORDER_NOT_PAYABLE", "Đơn không ở trạng thái chờ thanh toán (" + o.bookingStatus + ")");
    if (!Pay.METHODS[method] || !cfg.methods[method]) throw new MetroError("BAD_METHOD", "Phương thức thanh toán không khả dụng");
    if (method === "PAY_LATER" && !this.canPayLater(o, now)) throw new MetroError("BAD_METHOD", "Thanh toán sau chỉ áp dụng khi ngày đi từ ngày mai trở đi");
    let scenario = opts.scenario || "success";
    if (!(scenario in Pay.SCENARIOS)) throw new MetroError("BAD_SCENARIO", "Kịch bản không hợp lệ");
    if (!cfg.sandbox) scenario = "pending";
    for (const x of this.s.transactions) if (x.orderId === o.id && x.kind === "PAYMENT" && ACTIVE_PAY.includes(x.status)) { x.status = "CANCELLED"; x.events.push({ ts: now.getTime(), type: "CANCELLED", note: "Thay bằng phương thức khác" }); }
    const t = now.getTime(), init = Pay.initial(method);
    let expiresAt = Math.min(o.expiresAt, t + cfg.windowMinutes * 60000);
    if (method === "PAY_LATER") expiresAt = Math.min(t + cfg.payLaterHours * 3600000, o.travelDate);
    if (method === "PAY_LATER") o.expiresAt = Math.max(o.expiresAt, expiresAt);
    const p = { id: this.s.transactions.reduce((m, x) => Math.max(m, x.id), 0) + 1, ref: this.newRef("TX"), orderId: o.id, userId: o.userId, kind: "PAYMENT", amount: o.total, method, scenario,
      status: init.status, step: init.step, createdAt: t, expiresAt, events: [{ ts: t, type: init.status, note: "Khởi tạo thanh toán (" + Pay.METHODS[method].name + ")" }], callbacks: [], note: "Thanh toán trực tuyến" };
    this.s.transactions.push(p); o.method = method; this.log("PAYMENT_STARTED", p.ref, method, now);
    return this.paymentView(p);
  }
  getPayment(id, now = new Date()) { this.sweep(now); return this.paymentView(this.ownPayment(id)); }
  payAction(id, action, data = {}, now = new Date()) {
    this.sweep(now); const p = this.ownPayment(id);
    if (p.status === "EXPIRED") throw new MetroError("PAYMENT_EXPIRED", "Giao dịch đã hết hạn");
    let r; try { r = Pay.process(p, action, data); } catch (e) { throw new MetroError(e.code || "PAYMENT_ERROR", e.message); }
    const { status, step, error, reason, ...meta } = r, prev = p.status;
    Object.assign(p, meta); if (step) p.step = step; if (reason) p.reason = reason;
    p.events.push({ ts: now.getTime(), type: status || prev, note: action + (reason ? ": " + reason : error ? ": " + error : "") });
    if (status === "SUCCESS") this.applyPaymentResult(p.id, "SUCCESS", "gw-" + p.id + "-" + p.events.length, now);
    else if (status) { p.status = status; if (["FAILED", "EXPIRED", "CANCELLED"].includes(status)) p.note = reason || p.note; }
    this.log("PAYMENT_" + (status || "STEP"), p.ref, action, now);
    const v = this.paymentView(p); if (error) v.error = error; return v;
  }
  /* Điểm duy nhất biến thanh toán thành công thành vé hợp lệ; idempotent theo callbackId */
  applyPaymentResult(paymentId, status, callbackId, now = new Date(), reason) {
    const p = this.s.transactions.find((x) => x.id === paymentId && x.kind === "PAYMENT"); if (!p) throw new MetroError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch");
    if (callbackId && p.callbacks.includes(callbackId)) return { duplicate: true, payment: p };
    if (callbackId) p.callbacks.push(callbackId);
    const o = this.s.orders.find((x) => x.id === p.orderId);
    if (status !== "SUCCESS") { if (!["SUCCESS", "REFUNDED"].includes(p.status)) { p.status = status; if (reason) p.reason = reason; p.events.push({ ts: now.getTime(), type: status, note: reason || "" }); } return { payment: p }; }
    if (p.status === "SUCCESS") return { duplicate: true, payment: p };
    if (o.bookingStatus !== "PENDING_PAYMENT") { p.status = "FAILED"; p.reason = "Đơn không còn chờ thanh toán"; p.events.push({ ts: now.getTime(), type: "FAILED", note: p.reason }); throw new MetroError("ORDER_NOT_PAYABLE", "Đơn không còn ở trạng thái chờ thanh toán (" + o.bookingStatus + ")"); }
    if (p.amount !== o.total) { p.status = "FAILED"; p.reason = "Số tiền không khớp"; throw new MetroError("AMOUNT_MISMATCH", "Số tiền thanh toán không khớp đơn hàng"); }
    p.status = "SUCCESS"; p.step = "done"; p.paidAt = now.getTime(); p.note = "Thanh toán thành công"; p.events.push({ ts: now.getTime(), type: "SUCCESS", note: "Đã xác nhận thanh toán" });
    this.transition(o, "CONFIRMED"); o.paymentStatus = "SUCCESS"; o.paidAt = now.getTime(); o.method = p.method;
    for (const t of this.s.tickets) if (t.orderId === o.id && t.status === TICKET.PENDING) t.status = TICKET.ACTIVE;
    for (const x of this.s.transactions) if (x.orderId === o.id && x.kind === "PAYMENT" && x !== p && ACTIVE_PAY.includes(x.status)) x.status = "CANCELLED";
    this.log("BOOKING_CONFIRMED", o.bookRef, p.ref, now);
    return { payment: p, order: o };
  }
  /* Chạy tự động toàn bộ kịch bản bằng dữ liệu thử hợp lệ (dùng cho kiểm thử/ chế độ nhanh) */
  settleSandbox(paymentId, now = new Date()) {
    let v = this.getPayment(paymentId, now), n = 0;
    while (ACTIVE_PAY.includes(v.status) && n++ < 12) {
      const k = Pay.METHODS[v.method].kind, s = v.step;
      if (v.method === "PAY_LATER") return v;
      if (k === "qr") v = this.payAction(v.id, s === "awaiting" ? "confirm" : "check", {}, now);
      else if (k === "bank") v = this.payAction(v.id, { bank: "select_bank", bank_login: "bank_login", bank_confirm: "bank_confirm", otp: "otp", verifying: "check" }[s], { bank: this.s.config.payments.banks[0].code, code: Pay.SANDBOX_OTP }, now);
      else if (s === "card") v = this.payAction(v.id, "submit_card", { number: v.method === "NAPAS" ? "9704000000000018" : "4111111111111111", bank: this.s.config.payments.banks[0].code }, now);
      else if (s === "otp") v = this.payAction(v.id, "otp", { code: Pay.SANDBOX_OTP }, now);
      else if (s === "3ds") v = this.payAction(v.id, "3ds", { approve: true }, now);
      else v = this.payAction(v.id, "check", {}, now);
      if (v.status === "PROCESSING" && v.step === "verifying" && v.scenario === "pending") break;
    }
    return v;
  }
  /* Tiện ích tương thích: tạo đơn + thanh toán trong một bước */
  purchase(o, now = new Date(), payment = { ok: true, method: "EWALLET" }) {
    const map = { EWALLET: "MOMO", CARD: "CARD_INTL", BANK: "BANK_QR" }, method = map[payment.method] || payment.method || "MOMO";
    const b = this.createBooking(o, now); if (b.duplicate) return { ...b, tickets: this.s.tickets.filter((t) => t.orderId === b.orderId) };
    if (b.total === 0) return { ...b, pending: false };
    if (method === "BANK_QR" && payment.method === "BANK") { const p = this.startPayment(b.orderId, "BANK_QR", { scenario: "pending" }, now); return { ...b, pending: true, paymentId: p.id, tickets: this.s.tickets.filter((t) => t.orderId === b.orderId) }; }
    const p = this.startPayment(b.orderId, method, { scenario: payment.ok ? "success" : "failed" }, now), v = this.settleSandbox(p.id, now);
    if (v.status !== "SUCCESS") throw new MetroError("PAYMENT_FAILED", "Thanh toán không thành công, chưa phát hành vé", { orderId: b.orderId });
    return { ...b, pending: false, paymentId: p.id, tickets: this.s.tickets.filter((t) => t.orderId === b.orderId) };
  }
  /* ---------- Truy vấn ---------- */
  effectiveStatus(t, now = new Date()) {
    if ((t.status === TICKET.ACTIVE || t.status === TICKET.PENDING) && dayStart(now).getTime() > t.travelDate) return TICKET.EXPIRED;
    return t.status;
  }
  /* Hoàn tiền gần nhất của vé (nếu có): để giao diện hiện "Chờ xử lý" cho tới khi quản trị viên duyệt hoặc từ chối */
  ticketRefund(t) {
    const list = this.s.refunds.filter((r) => r.ticketCode === t.code); if (!list.length) return null;
    const r = list.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a));
    return { id: r.id, ref: r.ref, status: r.status, amount: r.amount, createdAt: r.createdAt, resolvedAt: r.resolvedAt || null, rejectReason: r.rejectReason || "" };
  }
  ticketView(t, now) {
    const st = this.effectiveStatus(t, now), v = { ...t, status: st }; if (st === TICKET.ACTIVE) v.qr = this.ticketQrPayload(t);
    const rf = st === TICKET.CANCELLED ? this.ticketRefund(t) : null;
    v.refund = rf; v.displayStatus = rf ? ({ REQUESTED: "REFUND_REQUESTED", REFUNDED: "REFUNDED", REJECTED: "REFUND_REJECTED" }[rf.status] || st) : st;
    return v;
  }
  myTickets(now = new Date()) {
    const uid = this.requireUser(); this.sweep(now);
    return this.s.tickets.filter((t) => t.userId === uid).map((t) => this.ticketView(t, now)).sort((a, b) => b.createdAt - a.createdAt);
  }
  myTicket(code, now = new Date()) {
    const uid = this.requireUser(), t = this.s.tickets.find((x) => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    if (t.userId !== uid) throw new MetroError("FORBIDDEN", "Vé không thuộc tài khoản này");
    return this.ticketView(t, now);
  }
  myOrders(now = new Date()) {
    const uid = this.requireUser(); this.sweep(now);
    return this.s.orders.filter((o) => o.userId === uid).map((o) => this.orderView(o, now)).sort((a, b) => b.createdAt - a.createdAt);
  }
  myOrder(id, now = new Date()) { this.sweep(now); return this.orderView(this.ownOrder(id), now); }
  orderView(o, now = new Date()) {
    const ts = this.s.tickets.filter((t) => t.orderId === o.id).map((t) => this.ticketView(t, now)), cancelled = ts.filter((t) => t.status === TICKET.CANCELLED).length;
    let paymentStatus = o.paymentStatus, bookingStatus = o.bookingStatus;
    if (o.paymentStatus === "SUCCESS" && o.bookingStatus === "REFUNDED") paymentStatus = "REFUNDED";
    else if (o.paymentStatus === "SUCCESS" && cancelled === ts.length && ts.length && !["CONFIRMED"].includes(bookingStatus)) paymentStatus = "REFUNDED";
    else if (o.paymentStatus === "SUCCESS" && cancelled > 0 && cancelled < ts.length && this.s.refunds.some((r) => r.orderId === o.id && r.status === "REFUNDED")) paymentStatus = "PARTIALLY_REFUNDED";
    const payments = this.s.transactions.filter((x) => x.orderId === o.id && x.kind === "PAYMENT").map((x) => this.paymentView(x));
    return { ...o, key: undefined, paymentStatus, bookingStatus, tickets: ts, ticketCount: ts.length, payments, activePayment: payments.find((x) => ACTIVE_PAY.includes(x.status)) || null,
      refunds: this.s.refunds.filter((r) => r.orderId === o.id) };
  }
  myTransactions() { const uid = this.requireUser(); return this.s.transactions.filter((t) => t.userId === uid).sort((a, b) => b.createdAt - a.createdAt); }
  myRefunds() { const uid = this.requireUser(); return this.s.refunds.filter((r) => r.userId === uid).sort((a, b) => b.createdAt - a.createdAt); }
  /* ---------- Hủy & hoàn tiền ---------- */
  cancel(code, now = new Date()) {
    const uid = this.requireUser(), t = this.s.tickets.find((x) => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    if (t.userId !== uid) throw new MetroError("FORBIDDEN", "Vé không thuộc tài khoản này");
    return this.cancelTicket(t, now);
  }
  cancelBooking(orderId, now = new Date()) { return this.cancelOrder(this.ownOrder(orderId), now); }
  cancelOrder(o, now) {
    this.sweep(now);
    if (o.bookingStatus !== "PENDING_PAYMENT") throw new MetroError("NOT_CANCELLABLE", "Chỉ hủy được đơn đang chờ thanh toán (hiện: " + o.bookingStatus + ")");
    this.transition(o, "CANCELLED"); o.paymentStatus = "CANCELLED";
    for (const t of this.s.tickets) if (t.orderId === o.id && t.status === TICKET.PENDING) { t.status = TICKET.CANCELLED; t.cancelledAt = now.getTime(); }
    for (const x of this.s.transactions) if (x.orderId === o.id && x.kind === "PAYMENT" && ACTIVE_PAY.includes(x.status)) { x.status = "CANCELLED"; x.events.push({ ts: now.getTime(), type: "CANCELLED", note: "Đơn bị hủy" }); }
    this.log("BOOKING_CANCELLED", o.bookRef, "", now);
  }
  cancelTicket(t, now = new Date()) {
    const st = this.effectiveStatus(t, now);
    if (st !== TICKET.ACTIVE && st !== TICKET.PENDING) throw new MetroError("NOT_CANCELLABLE", "Chỉ hủy được vé đang hiệu lực hoặc chờ thanh toán (hiện: " + st + ")");
    const o = this.s.orders.find((x) => x.id === t.orderId);
    if (st === TICKET.PENDING) { this.cancelOrder(o, now); return t; }
    t.status = TICKET.CANCELLED; t.cancelledAt = now.getTime();
    if (t.price > 0) {
      this.s.refunds.push({ id: this.s.refunds.reduce((m, x) => Math.max(m, x.id), 0) + 1, ref: this.newRef("RF"), orderId: t.orderId, userId: t.userId, ticketCode: t.code, amount: t.price, method: o ? o.method : "", status: "REQUESTED", createdAt: now.getTime(), note: "Yêu cầu hoàn tiền vé " + t.code });
      this.log("REFUND_REQUESTED", t.code, String(t.price), now);
    }
    this.syncOrder(o);
    return t;
  }
  syncOrder(o) {
    if (!o) return;
    const ts = this.s.tickets.filter((t) => t.orderId === o.id), all = ts.length && ts.every((t) => t.status === TICKET.CANCELLED), open = this.s.refunds.some((r) => r.orderId === o.id && r.status === "REQUESTED");
    if (all && o.bookingStatus === "CONFIRMED") this.transition(o, open ? "REFUND_PENDING" : "CANCELLED");
    else if (open && o.bookingStatus === "CONFIRMED" && all) this.transition(o, "REFUND_PENDING");
    else if (o.bookingStatus === "REFUND_PENDING" && !open) this.transition(o, this.s.refunds.some((r) => r.orderId === o.id && r.status === "REFUNDED") ? "REFUNDED" : "CANCELLED");
  }
  /* ---------- Soát vé ---------- */
  scan(input, stationName, now = new Date()) {
    const pr = this.parseTicketInput(input); if (pr.error) return { ok: false, reason: pr.error };
    const t = this.s.tickets.find((x) => x.code === pr.code);
    if (!t) return { ok: false, reason: "Vé không tồn tại" };
    const st = this.effectiveStatus(t, now);
    if (st === TICKET.PENDING) return { ok: false, reason: "Vé chưa thanh toán" };
    if (st === TICKET.CANCELLED) return { ok: false, reason: "Vé đã hủy" };
    if (st === TICKET.USED) return { ok: false, reason: "Vé đã sử dụng" };
    if (st === TICKET.EXPIRED) return { ok: false, reason: "Vé đã hết hạn" };
    if (dayStart(now).getTime() < t.travelDate) return { ok: false, reason: "Chưa đến ngày đi" };
    if (!LINES[t.lineId].stations.includes(stationName)) return { ok: false, reason: "Ga không thuộc tuyến của vé" };
    if (!isOperating(now)) return { ok: false, reason: "Ngoài giờ vận hành" };
    if (t.type === "SINGLE") { t.status = TICKET.USED; t.usedAt = now.getTime(); t.usedStation = stationName; }
    return { ok: true, reason: t.type === "SINGLE" ? "Hợp lệ – vé lượt đã được sử dụng" : "Hợp lệ – vé ngày" };
  }
  /* ---------- Quản trị (mọi hàm đều yêu cầu vai trò admin ở tầng dịch vụ) ---------- */
  adminUsers() {
    this.requireAdmin();
    return this.s.users.map((u) => {
      const ts = this.s.tickets.filter((t) => t.userId === u.id);
      const spent = this.s.transactions.filter((t) => t.userId === u.id && (t.status === "SUCCESS" || t.kind === "REFUND")).reduce((a, t) => a + t.amount, 0);
      return { ...this.publicUser(u), disabled: !!u.disabled, disabledReason: u.disabled ? u.disabledReason || "" : "", locked: !!(u.lockedUntil && u.lockedUntil > Date.now()), tickets: ts.length, spent };
    });
  }
  adminCreateAdmin(data) { this.requireAdmin(); const u = this.register(data, "admin"); this.log("ADMIN_CREATE_ADMIN", u.email); return u; }
  adminSetUserDisabled(id, disabled, reason) {
    const me = this.requireAdmin(), u = this.userById(id);
    if (!u) throw new MetroError("USER_NOT_FOUND", "Không tìm thấy người dùng");
    if (u.id === me.id) throw new MetroError("SELF_LOCK", "Không thể tự khóa tài khoản của mình");
    if (disabled) {
      const code = reason && reason.code, note = String((reason && reason.note) || "").trim().slice(0, 200);
      if (!LOCK_REASONS[code] || (code === "OTHER" && !note)) throw new MetroError("REASON_REQUIRED", "Vui lòng chọn lý do khóa tài khoản");
      u.disabledCode = code; u.disabledNote = note; u.disabledReason = code === "OTHER" ? note : LOCK_REASONS[code] + (note ? " – " + note : "");
    } else { delete u.disabledCode; delete u.disabledNote; delete u.disabledReason; }
    u.disabled = !!disabled; this.log(disabled ? "ADMIN_LOCK_USER" : "ADMIN_UNLOCK_USER", u.email, disabled ? u.disabledReason : ""); return this.publicUser(u);
  }
  adminTickets(now = new Date()) {
    this.requireAdmin(); this.sweep(now);
    return this.s.tickets.map((t) => { const u = this.userById(t.userId); return { ...t, status: this.effectiveStatus(t, now), owner: u ? u.email : "?" }; }).sort((a, b) => b.createdAt - a.createdAt);
  }
  adminCancelTicket(code, now = new Date()) {
    this.requireAdmin(); const t = this.s.tickets.find((x) => x.code === code);
    if (!t) throw new MetroError("TICKET_NOT_FOUND", "Không tìm thấy vé");
    this.log("ADMIN_CANCEL_TICKET", code, "", now); return this.cancelTicket(t, now);
  }
  adminBookings(now = new Date()) {
    this.requireAdmin(); this.sweep(now);
    return this.s.orders.map((o) => { const u = this.userById(o.userId), v = this.orderView(o, now); return { ...v, owner: u ? u.email : "?", payments: undefined, ticketCodes: v.tickets.map((t) => t.code) }; }).sort((a, b) => b.createdAt - a.createdAt);
  }
  adminSetBookingStatus(orderId, to, now = new Date()) {
    this.requireAdmin(); const o = this.s.orders.find((x) => x.id === Number(orderId)); if (!o) throw new MetroError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng");
    if (to === "CANCELLED" && o.bookingStatus === "PENDING_PAYMENT") { this.cancelOrder(o, now); return o; }
    this.transition(o, to); this.log("ADMIN_BOOKING_STATUS", o.bookRef, to, now); return o;
  }
  adminPayments(now = new Date()) {
    this.requireAdmin(); this.sweep(now);
    return this.s.transactions.filter((t) => t.kind === "PAYMENT").map((t) => { const u = this.userById(t.userId); return { ...this.paymentView(t), owner: u ? u.email : "?" }; }).sort((a, b) => b.createdAt - a.createdAt);
  }
  adminPaymentDetail(id) { this.requireAdmin(); const p = this.s.transactions.find((x) => x.id === Number(id)); if (!p) throw new MetroError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch"); return this.paymentView(p); }
  adminTransactions() {
    this.requireAdmin();
    return this.s.transactions.map((t) => { const u = this.userById(t.userId); return { ...t, owner: u ? u.email : "?" }; }).sort((a, b) => b.createdAt - a.createdAt);
  }
  /* Đối soát thủ công: quản trị viên xác nhận đã nhận tiền (chuyển khoản/ví/trả sau) */
  adminConfirmPayment(paymentId, now = new Date()) {
    this.requireAdmin(); this.sweep(now);
    const p = this.s.transactions.find((x) => x.id === Number(paymentId) && x.kind === "PAYMENT");
    if (!p) throw new MetroError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch");
    if (!ACTIVE_PAY.includes(p.status)) throw new MetroError("NOT_PENDING", "Giao dịch không ở trạng thái chờ xử lý (" + p.status + ")");
    const r = this.applyPaymentResult(p.id, "SUCCESS", "admin-" + p.id, now); this.log("ADMIN_CONFIRM_PAYMENT", p.ref, "", now); return r.order || r.payment;
  }
  adminRejectPayment(paymentId, now = new Date()) {
    this.requireAdmin(); const p = this.s.transactions.find((x) => x.id === Number(paymentId) && x.kind === "PAYMENT");
    if (!p) throw new MetroError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch");
    if (!ACTIVE_PAY.includes(p.status)) throw new MetroError("NOT_PENDING", "Giao dịch không ở trạng thái chờ xử lý (" + p.status + ")");
    p.status = "FAILED"; p.reason = "Không nhận được tiền"; p.events.push({ ts: now.getTime(), type: "FAILED", note: p.reason }); this.log("ADMIN_REJECT_PAYMENT", p.ref, "", now); return p;
  }
  adminRefunds() { this.requireAdmin(); return this.s.refunds.map((r) => { const u = this.userById(r.userId); return { ...r, owner: u ? u.email : "?" }; }).sort((a, b) => b.createdAt - a.createdAt); }
  adminResolveRefund(id, approve, now = new Date(), reason = null) {
    this.requireAdmin(); const r = this.s.refunds.find((x) => x.id === Number(id)); if (!r) throw new MetroError("REFUND_NOT_FOUND", "Không tìm thấy yêu cầu hoàn tiền");
    if (r.status !== "REQUESTED") throw new MetroError("NOT_PENDING", "Yêu cầu đã được xử lý");
    if (!approve) {
      const code = reason && reason.code, note = String((reason && reason.note) || "").trim();
      if (!REFUND_REJECT_REASONS[code]) throw new MetroError("REASON_REQUIRED", "Vui lòng chọn lý do từ chối");
      if (code === "OTHER" && !note) throw new MetroError("REASON_REQUIRED", "Vui lòng nhập lý do cụ thể");
      r.rejectCode = code; r.rejectNote = note; r.rejectReason = code === "OTHER" ? note : REFUND_REJECT_REASONS[code] + (note ? " – " + note : "");
    }
    r.status = approve ? "REFUNDED" : "REJECTED"; r.resolvedAt = now.getTime();
    if (approve) this.s.transactions.push({ id: this.s.transactions.reduce((m, x) => Math.max(m, x.id), 0) + 1, ref: r.ref, orderId: r.orderId, userId: r.userId, kind: "REFUND", amount: -r.amount, method: r.method, status: "REFUNDED", createdAt: now.getTime(), note: "Hoàn tiền vé " + r.ticketCode, events: [], callbacks: [] });
    this.syncOrder(this.s.orders.find((o) => o.id === r.orderId)); this.log(approve ? "REFUND_APPROVED" : "REFUND_REJECTED", r.ref, approve ? String(r.amount) : r.rejectReason, now); return r;
  }
  adminAudit() { this.requireAdmin(); return this.s.audit.slice().reverse(); }
  adminSetPaymentConfig(c) {
    this.requireAdmin(); const p = this.s.config.payments;
    if (c.methods) for (const k of Pay.METHOD_ORDER) if (k in c.methods) p.methods[k] = !!c.methods[k];
    if (!Pay.METHOD_ORDER.some((k) => p.methods[k])) throw new MetroError("BAD_CONFIG", "Cần bật ít nhất một phương thức thanh toán");
    if (c.windowMinutes !== undefined) { const n = Number(c.windowMinutes); if (!Number.isInteger(n) || n < 1 || n > 1440) throw new MetroError("BAD_CONFIG", "Thời hạn thanh toán từ 1 đến 1440 phút"); p.windowMinutes = n; }
    if (c.payLaterHours !== undefined) { const n = Number(c.payLaterHours); if (!Number.isInteger(n) || n < 1 || n > 168) throw new MetroError("BAD_CONFIG", "Hạn thanh toán sau từ 1 đến 168 giờ"); p.payLaterHours = n; }
    if (c.sandbox !== undefined) p.sandbox = !!c.sandbox;
    if (c.qrBank) { const q = c.qrBank; if (!q.bank || !/^\d{6,20}$/.test(String(q.accountNo || "")) || !q.accountName) throw new MetroError("BAD_BANK", "Thông tin tài khoản nhận tiền không hợp lệ"); p.qrBank = { bank: String(q.bank).trim(), accountNo: String(q.accountNo), accountName: String(q.accountName).trim().toUpperCase() }; }
    this.log("ADMIN_PAYMENT_CONFIG", "", ""); return this.payConfig();
  }
  adminSetPasswordPolicy(c) {
    this.requireAdmin(); const n = Number(c.min); if (!Number.isInteger(n) || n < 6 || n > 64) throw new MetroError("BAD_CONFIG", "Độ dài tối thiểu từ 6 đến 64");
    this.s.config.passwordPolicy = { min: n, lower: !!c.lower, upper: !!c.upper, digit: !!c.digit, special: !!c.special }; this.log("ADMIN_PASSWORD_POLICY", "", ""); return this.policy();
  }
  adminSetStationOpen(lineId, name, open) {
    this.requireAdmin(); stationIndex(lineId, name);
    if (open) delete this.s.config.closedStations[skey(lineId, name)]; else this.s.config.closedStations[skey(lineId, name)] = true; this.log("ADMIN_STATION", name, open ? "mở" : "đóng");
  }
  adminSetLineOpen(lineId, open) {
    this.requireAdmin(); if (!LINES[lineId]) throw new MetroError("LINE_NOT_FOUND", "Tuyến không tồn tại");
    if (open) delete this.s.config.closedLines[lineId]; else this.s.config.closedLines[lineId] = true; this.log("ADMIN_LINE", lineId, open ? "mở" : "đóng");
  }
  adminSetFares(f) { this.requireAdmin(); applyFares(f); this.s.config.fares = currentFares(); this.log("ADMIN_FARES", "", ""); }
  adminResetFares() { this.requireAdmin(); applyFares(DEFAULT_FARES); delete this.s.config.fares; this.log("ADMIN_FARES_RESET", "", ""); }
  adminOverview(now = new Date()) {
    this.requireAdmin(); this.sweep(now);
    const tx = this.s.transactions, pays = tx.filter((t) => t.kind === "PAYMENT"), paid = pays.filter((t) => t.status === "SUCCESS");
    const gross = paid.reduce((a, t) => a + t.amount, 0), refunds = -tx.filter((t) => t.kind === "REFUND" && t.status === "REFUNDED").reduce((a, t) => a + t.amount, 0);
    const byStatus = {}; for (const t of this.s.tickets) { const st = this.effectiveStatus(t, now); byStatus[st] = (byStatus[st] || 0) + 1; }
    const byLine = {}, byType = {}, byDay = {}, byBooking = {}, byPayment = {};
    for (const o of this.s.orders) byBooking[o.bookingStatus] = (byBooking[o.bookingStatus] || 0) + 1;
    for (const p of pays) byPayment[p.status] = (byPayment[p.status] || 0) + 1;
    for (const t of this.s.tickets) {
      if (t.status !== TICKET.ACTIVE && t.status !== TICKET.USED) continue;
      byLine[t.lineId] = byLine[t.lineId] || { tickets: 0, revenue: 0 }; byLine[t.lineId].tickets++; byLine[t.lineId].revenue += t.price;
      byType[t.type] = byType[t.type] || { tickets: 0, revenue: 0 }; byType[t.type].tickets++; byType[t.type].revenue += t.price;
      const d = new Date(t.createdAt), k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); byDay[k] = (byDay[k] || 0) + t.price;
    }
    const waiting = pays.filter((t) => ACTIVE_PAY.includes(t.status));
    return { users: this.s.users.filter((u) => u.role !== "admin").length, orders: this.s.orders.length, tickets: this.s.tickets.length,
      failedPayments: pays.filter((t) => t.status === "FAILED").length, pending: waiting.length, pendingAmount: waiting.reduce((a, t) => a + t.amount, 0), refundRequests: this.s.refunds.filter((r) => r.status === "REQUESTED").length,
      gross, refunds, net: gross - refunds, byStatus, byBooking, byPayment, byLine, byType, byDay };
  }
}
/* Tài khoản quản trị ban đầu (tạo khi lưu trữ chưa có). Hãy đổi mật khẩu ngay sau lần đăng nhập đầu. */
function seedAccounts(svc) {
  if (!svc.s.users.some((u) => u.role === "admin")) svc.register({ name: "Quản trị viên", email: "admin@hanoimetro.vn", password: "admin123" }, "admin", { skipPolicy: true });
}
/* Dữ liệu mẫu để các màn hình quản trị có nội dung ngay từ đầu; chỉ chạy một lần cho mỗi kho dữ liệu (mật khẩu các tài khoản mẫu: Demo12345) */
function seedSampleData(svc) {
  if (svc.s.config.sampleSeeded) return;
  svc.s.config.sampleSeeded = true;
  const keepSession = svc.session, keepMailer = svc.mailer, real = new Date(), DAY = 86400000, ago = (d, h = 0) => new Date(real.getTime() - d * DAY - h * 3600000);
  svc.mailer = null;
  const mk = (name, username, email, phone) => svc.register({ name, username, email, phone, password: "Demo12345" }).id;
  const ids = { hung: mk("Nguyễn Văn Hùng", "hung.nv", "hung.nv@example.com", "0912000001"), mai: mk("Trần Thị Mai", "mai.tt", "mai.tt@example.com", "0912000002"), minh: mk("Lê Quang Minh", "minh.lq", "minh.lq@example.com", "0912000003"),
    ha: mk("Phạm Thu Hà", "ha.pt", "ha.pt@example.com", "0912000004"), anh: mk("Hoàng Đức Anh", "anh.hd", "anh.hd@example.com", "0912000005"), long: mk("Vũ Văn Long", "long.vv", "long.vv@example.com", "0912000006") };
  try { svc.signUp({ name: "Đỗ Thị Lan", username: "lan.dt", email: "lan.dt@example.com", phone: "0912000007", password: "Demo12345", confirm: "Demo12345", acceptTerms: true }, ago(0, 2)); } catch (e) {}
  const route = (from, to, extra = {}) => ({ lineId: "2A", from, to, type: "SINGLE", ...extra });
  const as = (id) => { svc.session = id; };
  const book = (uid, o, now) => { as(uid); return svc.createBooking(o, now); };
  const pay = (b, method, now, scenario = "success") => { const p = svc.startPayment(b.orderId, method, { scenario }, now); return svc.settleSandbox(p.id, now); };
  const sample = () => {
    /* Hùng: thanh toán MoMo (chuyến sắp tới) + vé ngày đã dùng được/ hết hạn */
    let b = book(ids.hung, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + DAY), outTime: "08:10", passengers: [{ name: "Nguyễn Văn Hùng", age: 34 }, { name: "Nguyễn Gia Bảo", age: 5 }] }), ago(0, 3)); pay(b, "MOMO", ago(0, 3));
    b = book(ids.hung, route("Cát Linh", "Yên Nghĩa", { type: "DAY", travelDate: ago(2), passengers: [{ name: "Nguyễn Văn Hùng", age: 34 }] }), ago(3)); pay(b, "BANK_QR", ago(3));
    /* Mai: khứ hồi thẻ quốc tế, hủy một chiều -> yêu cầu hoàn tiền đang chờ */
    b = book(ids.mai, route("Cát Linh", "Yên Nghĩa", { travelDate: new Date(real.getTime() + 2 * DAY), returnDate: new Date(real.getTime() + 3 * DAY), outTime: "07:30", retTime: "18:00", passengers: [{ name: "Trần Thị Mai", age: 29 }] }), ago(1)); pay(b, "CARD_INTL", ago(1));
    svc.session = ids.mai; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId && x.leg === "RETURN").code, ago(0, 5));
    /* Minh: đơn chờ thanh toán, đơn thanh toán sau, đơn đã hết hạn, đơn bị hủy */
    book(ids.minh, route("Láng", "Thượng Đình", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Lê Quang Minh", age: 41 }] }), real);
    b = book(ids.minh, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + 3 * DAY), passengers: [{ name: "Lê Quang Minh", age: 41 }, { name: "Lê Minh Châu", age: 12 }] }), ago(0, 1)); svc.startPayment(b.orderId, "PAY_LATER", {}, ago(0, 1));
    book(ids.minh, route("Cát Linh", "La Khê", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Lê Quang Minh", age: 41 }] }), ago(0, 6));
    b = book(ids.minh, route("Cát Linh", "Văn Quán", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Lê Quang Minh", age: 41 }] }), ago(1)); svc.cancelBooking(b.orderId, ago(1));
    /* Hà: NAPAS thành công + hủy -> hoàn tiền đã duyệt; một giao dịch thất bại */
    b = book(ids.ha, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Phạm Thu Hà", age: 27 }, { name: "Phạm Thu Hương", age: 25 }] }), ago(2)); pay(b, "NAPAS", ago(2));
    svc.session = ids.ha; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(1, 2));
    b = book(ids.ha, route("Thái Hà", "Hà Đông", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Phạm Thu Hà", age: 27 }] }), ago(0, 8)); pay(b, "CARD_INTL", ago(0, 8), "failed");
    /* Anh: ZaloPay, VNPAY (chờ xử lý), Internet Banking, hoàn tiền bị từ chối */
    b = book(ids.anh, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Hoàng Đức Anh", age: 31 }] }), ago(1)); pay(b, "ZALOPAY", ago(1));
    svc.session = ids.anh; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(0, 20));
    b = book(ids.anh, route("Cát Linh", "Yên Nghĩa", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Hoàng Đức Anh", age: 31 }] }), ago(0, 0.1)); pay(b, "VNPAY", ago(0, 0.1));
    b = book(ids.anh, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + 2 * DAY), passengers: [{ name: "Hoàng Đức Anh", age: 31 }] }), ago(0, 2)); pay(b, "INTERNET_BANKING", ago(0, 2));
    /* Long: một vé miễn phí (trẻ em) */
    b = book(ids.long, route("Cát Linh", "Hà Đông", { travelDate: new Date(real.getTime() + DAY), passengers: [{ name: "Vũ Bảo Nam", age: 4 }] }), ago(0, 4));
    /* Quản trị viên xử lý hoàn tiền & khóa một tài khoản */
    const admin = svc.s.users.find((u) => u.role === "admin"); svc.session = admin.id;
    const rf = svc.s.refunds.filter((r) => r.status === "REQUESTED"), byUser = (id) => rf.find((r) => r.userId === id);
    if (byUser(ids.ha)) svc.adminResolveRefund(byUser(ids.ha).id, true, ago(1, 1));
    if (byUser(ids.anh)) svc.adminResolveRefund(byUser(ids.anh).id, false, ago(0, 18), { code: "PAST_DEADLINE" });
    svc.adminSetUserDisabled(ids.long, true, { code: "FRAUD", note: "Nhiều lần thanh toán bị từ chối bất thường" });
  };
  try { sample(); } catch (e) { if (typeof console !== "undefined") console.warn("Không tạo được một phần dữ liệu mẫu:", e.message); }
  svc.session = keepSession; svc.mailer = keepMailer;
}
/* Dữ liệu mẫu rải theo thời gian (6, 18, 45, 100 ngày trước) để thử bộ lọc "Thời gian" */
function seedSampleTime(svc) {
  if (svc.s.config.sampleTime) return;
  svc.s.config.sampleTime = true;
  const keepSession = svc.session, keepMailer = svc.mailer, real = new Date(), DAY = 86400000, ago = (d, h = 0) => new Date(real.getTime() - d * DAY - h * 3600000);
  svc.mailer = null;
  const route = (from, to, d, extra = {}) => ({ lineId: "2A", from, to, type: "SINGLE", travelDate: new Date(ago(d).getTime() + DAY), ...extra });
  const pay = (b, method, now, scenario = "success") => { const p = svc.startPayment(b.orderId, method, { scenario }, now); return svc.settleSandbox(p.id, now); };
  const run = () => {
    const mk = (name, username, email, phone, d) => { const u = svc.register({ name, username, email, phone, password: "Demo12345" }); const x = svc.userById(u.id); x.createdAt = ago(d).getTime(); if (x.verifiedAt) x.verifiedAt = x.createdAt; return u.id; };
    const book = (uid, o, now) => { svc.session = uid; return svc.createBooking(o, now); };
    const admin = svc.s.users.find((u) => u.role === "admin");
    /* 6 ngày trước: đặt chỗ + hoàn tiền đã duyệt */
    const dung = mk("Bùi Văn Dũng", "dung.bv", "dung.bv@example.com", "0912000008", 6);
    let b = book(dung, route("Cát Linh", "Hà Đông", 6, { passengers: [{ name: "Bùi Văn Dũng", age: 38 }] }), ago(6)); pay(b, "MOMO", ago(6));
    b = book(dung, route("Cát Linh", "Yên Nghĩa", 5, { passengers: [{ name: "Bùi Văn Dũng", age: 38 }] }), ago(5)); pay(b, "NAPAS", ago(5));
    svc.session = dung; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(4));
    svc.session = admin.id; const r1 = svc.s.refunds.find((r) => r.orderId === b.orderId && r.status === "REQUESTED"); if (r1) svc.adminResolveRefund(r1.id, true, ago(4, -2));
    /* 18 ngày trước: thanh toán thành công + giao dịch thất bại */
    const thu = mk("Ngô Thị Thu", "thu.nt", "thu.nt@example.com", "0912000009", 18);
    b = book(thu, route("Cát Linh", "Hà Đông", 18, { passengers: [{ name: "Ngô Thị Thu", age: 30 }, { name: "Ngô Bảo An", age: 7 }] }), ago(18)); pay(b, "ZALOPAY", ago(18));
    b = book(thu, route("Láng", "Thượng Đình", 17, { passengers: [{ name: "Ngô Thị Thu", age: 30 }] }), ago(17)); pay(b, "CARD_INTL", ago(17), "failed");
    /* 45 ngày trước: thanh toán chuyển khoản + đơn bị hủy */
    const huy = mk("Đặng Quốc Huy", "huy.dq", "huy.dq@example.com", "0912000010", 45);
    b = book(huy, route("Cát Linh", "Yên Nghĩa", 45, { passengers: [{ name: "Đặng Quốc Huy", age: 45 }] }), ago(45)); pay(b, "BANK_QR", ago(45));
    b = book(huy, route("Cát Linh", "La Khê", 44, { passengers: [{ name: "Đặng Quốc Huy", age: 45 }] }), ago(44)); svc.session = huy; svc.cancelBooking(b.orderId, ago(44));
    /* 100 ngày trước: thẻ quốc tế + hoàn tiền bị từ chối */
    const tung = mk("Lý Thanh Tùng", "tung.lt", "tung.lt@example.com", "0912000011", 100);
    b = book(tung, route("Cát Linh", "Hà Đông", 100, { passengers: [{ name: "Lý Thanh Tùng", age: 52 }] }), ago(100)); pay(b, "CARD_INTL", ago(100));
    svc.session = tung; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(99));
    svc.session = admin.id; const r2 = svc.s.refunds.find((r) => r.orderId === b.orderId && r.status === "REQUESTED"); if (r2) svc.adminResolveRefund(r2.id, false, ago(98), { code: "PAST_DEADLINE" });
  };
  try { run(); } catch (e) { if (typeof console !== "undefined") console.warn("Không tạo được một phần dữ liệu mẫu theo thời gian:", e.message); }
  svc.session = keepSession; svc.mailer = keepMailer;
}
/* Bổ sung dữ liệu mẫu cho các trạng thái còn thiếu (chạy một lần; an toàn với kho dữ liệu đã có sẵn) */
function seedSampleExtra(svc) {
  if (svc.s.config.sampleExtra) return;
  svc.s.config.sampleExtra = true;
  const keepSession = svc.session, keepMailer = svc.mailer, real = new Date(), DAY = 86400000, ago = (d, h = 0) => new Date(real.getTime() - d * DAY - h * 3600000);
  svc.mailer = null;
  const uid = (email) => (svc.s.users.find((u) => u.email === email) || {}).id;
  const route = (from, to, extra = {}) => ({ lineId: "2A", from, to, type: "SINGLE", ...extra });
  const book = (u, o, now) => { svc.session = u; return svc.createBooking(o, now); };
  const pay = (b, method, now, scenario = "success") => { const p = svc.startPayment(b.orderId, method, { scenario }, now); return svc.settleSandbox(p.id, now); };
  const tomorrow = new Date(real.getTime() + DAY);
  const run = () => {
    const hung = uid("hung.nv@example.com"), ha = uid("ha.pt@example.com"), anh = uid("anh.hd@example.com"), minh = uid("minh.lq@example.com"), mai = uid("mai.tt@example.com");
    if (!hung || !ha || !anh || !minh || !mai) return;
    /* Đặt chỗ "Chờ hoàn tiền": hủy toàn bộ vé của đơn đã thanh toán, yêu cầu hoàn tiền chưa duyệt */
    let b = book(hung, route("Cát Linh", "Hà Đông", { travelDate: tomorrow, passengers: [{ name: "Nguyễn Văn Hùng", age: 34 }] }), ago(0, 5)); pay(b, "ZALOPAY", ago(0, 5));
    svc.session = hung; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(0, 2));
    /* Đặt chỗ "Đã hoàn tiền": hủy toàn bộ vé và quản trị viên đã duyệt */
    b = book(ha, route("Cát Linh", "Yên Nghĩa", { travelDate: tomorrow, passengers: [{ name: "Phạm Thu Hà", age: 27 }] }), ago(3)); pay(b, "VNPAY", ago(3));
    svc.session = ha; svc.cancel(svc.s.tickets.find((x) => x.orderId === b.orderId).code, ago(2, 6));
    const refund = svc.s.refunds.find((r) => r.orderId === b.orderId);
    /* Giao dịch "Đã hủy": khách bắt đầu thanh toán rồi tự hủy giao dịch */
    b = book(minh, route("Cát Linh", "La Khê", { travelDate: tomorrow, passengers: [{ name: "Lê Quang Minh", age: 41 }] }), ago(0, 0.05));
    const p = svc.startPayment(b.orderId, "MOMO", {}, ago(0, 0.05)); svc.session = minh; svc.payAction(p.id, "cancel", {}, ago(0, 0.04));
    /* Giao dịch "Hết hạn": bắt đầu thanh toán QR rồi bỏ dở quá thời hạn */
    b = book(minh, route("Láng", "Cát Linh", { travelDate: tomorrow, passengers: [{ name: "Lê Quang Minh", age: 41 }] }), ago(0, 9)); svc.startPayment(b.orderId, "BANK_QR", {}, ago(0, 9)); svc.sweep(real);
    /* Vé "Đã sử dụng": vé hôm nay, đã quét tại cổng soát vé */
    const day = new Date(real.getFullYear(), real.getMonth(), real.getDate(), 9, 30);
    b = book(anh, route("Cát Linh", "Hà Đông", { travelDate: day, passengers: [{ name: "Hoàng Đức Anh", age: 31 }, { name: "Hoàng Minh Khôi", age: 9 }] }), new Date(day.getTime() - 3600000)); pay(b, "MOMO", new Date(day.getTime() - 3600000));
    const t = svc.s.tickets.find((x) => x.orderId === b.orderId); svc.scan(t.code, "Cát Linh", day);
    /* Đơn của Mai: duyệt/hủy ở cổng tùy ý, khứ hồi đã thanh toán bằng NAPAS (đủ vé hiệu lực) */
    b = book(mai, route("Thái Hà", "Hà Đông", { travelDate: tomorrow, passengers: [{ name: "Trần Thị Mai", age: 29 }] }), ago(0, 7)); pay(b, "NAPAS", ago(0, 7));
    const admin = svc.s.users.find((u) => u.role === "admin"); svc.session = admin.id;
    if (refund && refund.status === "REQUESTED") svc.adminResolveRefund(refund.id, true, ago(2, 3));
  };
  try { run(); } catch (e) { if (typeof console !== "undefined") console.warn("Không tạo được một phần dữ liệu mẫu bổ sung:", e.message); }
  svc.session = keepSession; svc.mailer = keepMailer;
}
const api = { LINES, DEFAULT_FARES, FARE_BANDS, get DAY_PASS() { return DAY_PASS; }, MAX_QTY, MAX_ADVANCE_DAYS, FREE_AGE, EST_MIN_PER_STOP, HEADWAY_MIN, TICKET, BOOKING_FLOW, PAYMENT_STATES, PAY_METHODS, REFUND_REJECT_REASONS, LOCK_REASONS, Pay, QR,
  MetroError, countStops, singleFare, unitPrice, orderTotal, quote, journeys, estimateMinutes, validateFares, applyFares, currentFares, validateTravelDate, isOperating, genCode, CODE_RE,
  validateEmail, validatePassword, validatePhone, validateUsername, normalizePhone, passwordRules, checkPassword, maskEmail, maskPhone, ageOn, hashPw, MetroService, seedAccounts, seedSampleData, seedSampleTime, seedSampleExtra, dayStart };
if (typeof module !== "undefined") module.exports = api;
if (typeof window !== "undefined") window.MetroCore = api;
