/* Backend MetroGo Hà Nội: chạy MetroService (src/core.js) ở phía máy chủ, lưu dữ liệu vào SQLite, xác thực bằng token phiên.
   Giao diện gọi `POST /api/rpc` { method, args }. Quyền hạn do core.js kiểm tra dựa trên phiên PHÍA MÁY CHỦ; thời gian luôn lấy từ đồng hồ máy chủ.
   OTP, SMS/email và cổng thanh toán vẫn là mô phỏng như bản chạy trong trình duyệt. Không cần thư viện ngoài (Node 22.13+). */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const C = require("../src/core.js");
const { Store } = require("./store.js");

const ROOT = path.resolve(__dirname, "..");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json; charset=utf-8" };
const STATIC_OK = (rel) => rel === "index.html" || /^(css|src)\/[\w./-]+$/.test(rel);

/* Các hàm dịch vụ được phép gọi từ ngoài (core.js vẫn tự kiểm tra đăng nhập/quyền admin trong từng hàm) */
const PUBLIC = new Set(["login", "logout", "signUp", "confirmSignUp", "resendOtp", "otpInfo", "changeVerifyDestination", "requestPasswordReset", "verifyResetOtp", "resetPasswordWithToken",
  "usernameAvailable", "currentUser", "publicConfig", "assertTravelable", "requireAdmin",
  "savedPassengers", "saveSavedPassenger", "removeSavedPassenger", "updateProfile", "changePassword", "requestVerification",
  "createBooking", "cancel", "cancelBooking", "myTicket", "myTickets", "myOrder", "myOrders", "myTransactions", "myRefunds", "availableMethods", "startPayment", "getPayment", "payAction", "scan"]);
const allowed = (m) => typeof m === "string" && (PUBLIC.has(m) || /^admin[A-Z]\w*$/.test(m));
const STRICT = new Set(["login", "signUp", "confirmSignUp", "resendOtp", "requestPasswordReset", "verifyResetOtp", "resetPasswordWithToken", "requestVerification", "changeVerifyDestination"]);

/* Vị trí tham số `now` của từng hàm: luôn bị bỏ qua để người dùng không "tua" đồng hồ máy chủ */
const nowIdx = new Map();
function nowIndex(name, fn) {
  if (nowIdx.has(name)) return nowIdx.get(name);
  const src = Function.prototype.toString.call(fn); let i = src.indexOf("("), depth = 0, cur = "", parts = [];
  for (i; i < src.length; i++) {
    const ch = src[i];
    if (ch === "(" || ch === "[" || ch === "{") { if (depth++ === 0 && ch === "(") continue; }
    else if (ch === ")" || ch === "]" || ch === "}") { if (--depth === 0) break; }
    else if (ch === "," && depth === 1) { parts.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  const idx = parts.map((p) => p.trim().replace(/\s*=[\s\S]*$/, "")).indexOf("now");
  nowIdx.set(name, idx); return idx;
}

const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
function revive(v, depth = 0) {
  if (depth > 12) throw new C.MetroError("BAD_REQUEST", "Dữ liệu gửi lên không hợp lệ");
  if (Array.isArray(v)) return v.map((x) => revive(x, depth + 1));
  if (v && typeof v === "object") {
    if ("$u" in v) return undefined;
    if ("$date" in v) { const d = new Date(Number(v.$date)); if (isNaN(d)) throw new C.MetroError("BAD_REQUEST", "Ngày không hợp lệ"); return d; }
    const o = {}; for (const k of Object.keys(v)) if (!BAD_KEYS.has(k)) o[k] = revive(v[k], depth + 1); return o;
  }
  return v;
}

function createApp(opts = {}) {
  const store = new Store(opts.dbFile || ":memory:");
  const loaded = store.load();
  const core = new C.MetroService(loaded || undefined);
  if (!loaded) {
    C.seedAccounts(core);
    const admin = core.s.users.find((u) => u.role === "admin");
    if (opts.adminPassword && admin) core.setPw(admin, opts.adminPassword);
    if (opts.seedDemo !== false) { C.seedSampleData(core); C.seedSampleExtra(core); C.seedSampleTime(core); }
    core.session = null; core.mailer = null;
  }
  store.save(core.s); store.purgeSessions();
  const devOutbox = opts.devOutbox !== false; /* true: mã OTP "gửi" được trả về cho chính trình duyệt đã yêu cầu (hộp thư dev). Đặt false khi có dịch vụ gửi thật. */
  const hashTok = (t) => crypto.createHash("sha256").update(t).digest("hex");
  const DAY = 86400000;

  function userForToken(token) {
    if (!token) return null;
    const row = store.getSession(hashTok(token));
    if (!row || row.expires < Date.now()) { if (row) store.delSession(hashTok(token)); return null; }
    const u = core.userById(row.user_id);
    if (!u || u.disabled) { store.delSession(hashTok(token)); return null; }
    return u.id;
  }
  const cfgRev = () => crypto.createHash("sha1").update(JSON.stringify(core.publicConfig())).digest("hex").slice(0, 12);

  /* Thực thi một lời gọi dịch vụ. Đồng bộ hoàn toàn nên các yêu cầu không xen kẽ nhau. */
  function rpc(method, rawArgs, token) {
    if (!allowed(method) || typeof core[method] !== "function") throw new C.MetroError("NO_SUCH_METHOD", "Chức năng không tồn tại");
    const args = revive(Array.isArray(rawArgs) ? rawArgs : []);
    if (args.length > 8) throw new C.MetroError("BAD_REQUEST", "Quá nhiều tham số");
    const ni = nowIndex(method, core[method]); if (ni >= 0 && ni < args.length) args[ni] = undefined;
    const uid = userForToken(token), mails = [];
    core.session = uid; core.remember = false; core.mailer = (m) => mails.push(m);
    let result, err;
    try { result = core[method](...args); } catch (e) { err = e; }
    const sess = core.session, remember = core.remember, out = {};
    core.session = null; core.mailer = null;
    if (sess !== uid) {
      if (token) store.delSession(hashTok(token));
      if (sess) { const t = crypto.randomBytes(32).toString("hex"); store.putSession(hashTok(t), sess, Date.now() + (remember ? 30 : 1) * DAY); out.token = t; out.remember = remember; }
    }
    store.save(core.s);
    const u = sess ? core.userById(sess) : null;
    Object.assign(out, { session: sess || null, user: u ? core.publicUser(u) : null, cfgRev: cfgRev() });
    if (devOutbox && mails.length) out.mail = mails;
    if (err) {
      if (!(err instanceof C.MetroError)) { console.error("[rpc]", method, err); out.ok = false; out.error = { code: "INTERNAL", message: "Lỗi máy chủ, vui lòng thử lại" }; }
      else out.error = { ...err, code: err.code, message: err.message, ok: undefined }, out.ok = false;
    } else { out.ok = true; out.result = result === undefined ? null : result; }
    return out;
  }

  /* Giới hạn tần suất theo IP (cửa sổ trượt 1 phút) */
  const hits = new Map();
  function limited(ip, strict) {
    const now = Date.now(), key = ip + (strict ? "|s" : ""), max = strict ? 30 : 600, arr = (hits.get(key) || []).filter((t) => now - t < 60000);
    arr.push(now); hits.set(key, arr); if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 60000) hits.delete(k);
    return arr.length > max;
  }

  function send(res, code, body, headers = {}) {
    const isStr = typeof body === "string" || Buffer.isBuffer(body);
    res.writeHead(code, { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cache-Control": "no-store", ...(isStr ? {} : { "Content-Type": "application/json; charset=utf-8" }), ...headers });
    res.end(isStr ? body : JSON.stringify(body));
  }
  const cors = (req) => (opts.corsOrigin ? { "Access-Control-Allow-Origin": opts.corsOrigin, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Vary": "Origin" } : {});
  const clientIp = (req) => (opts.trustProxy && req.headers["x-forwarded-for"] ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : req.socket.remoteAddress) || "?";

  function handler(req, res) {
    const url = new URL(req.url, "http://x"), ch = cors(req);
    if (req.method === "OPTIONS") return send(res, 204, "", ch);
    if (url.pathname === "/api/health") return send(res, 200, { ok: true, app: "hanoi-metro", devOutbox }, ch);
    if (url.pathname === "/api/rpc") {
      if (req.method !== "POST") return send(res, 405, { ok: false, error: { code: "METHOD", message: "Chỉ hỗ trợ POST" } }, ch);
      const chunks = []; let size = 0, dead = false;
      req.on("data", (c) => { size += c.length; if (size > 1e6) { dead = true; send(res, 413, { ok: false, error: { code: "TOO_LARGE", message: "Yêu cầu quá lớn" } }, ch); req.destroy(); } else chunks.push(c); });
      req.on("end", () => {
        if (dead) return;
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch (e) { return send(res, 400, { ok: false, error: { code: "BAD_REQUEST", message: "JSON không hợp lệ" } }, ch); }
        if (!body || typeof body !== "object") return send(res, 400, { ok: false, error: { code: "BAD_REQUEST", message: "Yêu cầu không hợp lệ" } }, ch);
        if (limited(clientIp(req), STRICT.has(body.method))) return send(res, 429, { ok: false, error: { code: "RATE_LIMIT", message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút" } }, ch);
        const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "");
        try { send(res, 200, rpc(body.method, body.args, m && m[1]), ch); }
        catch (e) { send(res, e instanceof C.MetroError ? 400 : 500, { ok: false, error: { code: e.code || "INTERNAL", message: e instanceof C.MetroError ? e.message : "Lỗi máy chủ" } }, ch); }
      });
      return;
    }
    if (url.pathname.startsWith("/api/")) return send(res, 404, { ok: false, error: { code: "NOT_FOUND", message: "Không tìm thấy" } }, ch);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method Not Allowed", { "Content-Type": "text/plain" });
    let rel; try { rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html"; } catch (e) { return send(res, 400, "Bad Request", { "Content-Type": "text/plain" }); }
    const file = path.resolve(ROOT, rel);
    if (!STATIC_OK(rel) || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not Found", { "Content-Type": "text/plain" });
    send(res, 200, req.method === "HEAD" ? "" : fs.readFileSync(file), { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
  }

  const server = http.createServer(handler);
  return { server, core, store, rpc, close: () => new Promise((r) => { server.close(() => { store.close(); r(); }); server.closeAllConnections && server.closeAllConnections(); }) };
}

module.exports = { createApp };

if (require.main === module) {
  try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e.code !== "ENOENT") throw e; } /* .env (nếu có) không ghi đè biến đã đặt sẵn trong hệ thống */
  const env = process.env, port = Number(env.PORT || 3000), host = env.HOST || (env.PORT ? "0.0.0.0" : "127.0.0.1");
  const dbFile = env.DB_FILE || path.join(ROOT, "data", "metro.db");
  if (dbFile !== ":memory:") fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const app = createApp({ dbFile, seedDemo: env.SEED_DEMO !== "0", devOutbox: env.DEV_OUTBOX !== "0", adminPassword: env.ADMIN_PASSWORD, corsOrigin: env.CORS_ORIGIN, trustProxy: env.TRUST_PROXY === "1" });
  app.server.listen(port, host, () => console.log("MetroGo Hà Nội chạy tại http://" + (host === "0.0.0.0" ? "localhost" : host) + ":" + port + "  (CSDL: " + dbFile + ")"));
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => app.close().then(() => process.exit(0)));
}
