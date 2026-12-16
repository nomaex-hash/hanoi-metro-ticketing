const test = require("node:test"); const assert = require("node:assert/strict");
const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path"); const { execFileSync } = require("node:child_process");
const { createApp } = require("../server/index.js");
const C = require("../src/core.js");

async function boot(opts = {}) {
  const app = createApp({ seedDemo: false, ...opts });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + app.server.address().port;
  const enc = (v) => JSON.parse(JSON.stringify(v, function (k, x) { const o = this[k]; return o instanceof Date ? { $date: o.getTime() } : o === undefined ? { $u: 1 } : x; }));
  const call = async (method, args = [], token) => {
    const r = await fetch(base + "/api/rpc", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify({ method, args: enc(args) }) });
    return r.json();
  };
  return { app, base, call };
}
const SIGN = { name: "Nguyễn An", username: "an.nguyen", email: "an@mail.vn", phone: "0912345678", password: "Abc12345", confirm: "Abc12345", acceptTerms: true };
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); return d; };
const ROUTE = { lineId: "2A", from: "Cát Linh", to: "Hà Đông", type: "SINGLE", passengers: [{ name: "An", age: 30 }] };

test("health, tĩnh và chặn đường dẫn nhạy cảm", async () => {
  const { app, base } = await boot();
  try {
    assert.deepEqual(await (await fetch(base + "/api/health")).json(), { ok: true, app: "hanoi-metro", devOutbox: true });
    assert.equal((await fetch(base + "/")).status, 200);
    assert.equal((await fetch(base + "/src/core.js")).status, 200);
    for (const p of ["/server/index.js", "/data/metro.db", "/test/core.test.js", "/db/schema.sql", "/%2e%2e/package.json", "/src/../server/store.js"]) assert.equal((await fetch(base + p)).status, 404, p);
  } finally { await app.close(); }
});

test("đăng ký → OTP → đăng nhập, quyền do máy chủ quyết định", async () => {
  const { app, call } = await boot();
  try {
    assert.equal((await call("adminOverview")).error.code, "NOT_LOGGED_IN");
    assert.equal((await call("register", [SIGN, "admin"])).error.code, "NO_SUCH_METHOD");
    assert.equal((await call("createUser", [SIGN, "admin"])).error.code, "NO_SUCH_METHOD");
    const su = await call("signUp", [SIGN]); assert.ok(su.ok);
    assert.equal(su.mail.length, 1); assert.match(su.mail[0].code, /^\d{6}$/);
    assert.equal(JSON.stringify(su.result).includes(su.mail[0].code), false, "OTP không được nằm trong kết quả trả về");
    const cf = await call("confirmSignUp", [su.result.otp.otpId, su.mail[0].code]); assert.ok(cf.ok && cf.token && cf.user.role === "passenger");
    assert.equal((await call("adminOverview", [], cf.token)).error.code, "FORBIDDEN");
    const bad = await call("login", [SIGN.email, "sai-mat-khau"]); assert.equal(bad.error.code, "BAD_LOGIN");
    const ok = await call("login", [SIGN.username, SIGN.password, { remember: true }]); assert.ok(ok.ok && ok.token && ok.remember);
    assert.equal((await call("currentUser", [], ok.token)).user.email, SIGN.email);
    await call("logout", [], ok.token);
    assert.equal((await call("currentUser", [], ok.token)).user, null, "token đã bị thu hồi sau khi đăng xuất");
    assert.equal((await call("currentUser", [], "0".repeat(64))).user, null);
  } finally { await app.close(); }
});

test("không thể tua đồng hồ hoặc gọi hàm nội bộ", async () => {
  const { app, call } = await boot();
  try {
    const su = await call("signUp", [SIGN]); const cf = await call("confirmSignUp", [su.result.otp.otpId, su.mail[0].code]);
    const past = new Date(2020, 0, 1);
    const r = await call("createBooking", [{ ...ROUTE, travelDate: past }, past], cf.token);
    assert.equal(r.ok, false, "ngày đi quá khứ vẫn bị từ chối dù gửi kèm `now` giả");
    const b = await call("createBooking", [{ ...ROUTE, travelDate: tomorrow() }], cf.token); assert.ok(b.ok && b.result.bookRef);
    for (const m of ["applyPaymentResult", "settleSandbox", "purchase", "issueOtp", "seedAccounts", "constructor", "__proto__", "s"]) assert.equal((await call(m, [], cf.token)).error.code, "NO_SUCH_METHOD", m);
    assert.equal((await call("login", ["a", "b", {}, new Date(0)])).error.code, "BAD_LOGIN");
  } finally { await app.close(); }
});

test("đặt vé và thanh toán mô phỏng chạy trên máy chủ, người khác không xem được đơn", async () => {
  const { app, call } = await boot();
  try {
    const reg = async (s) => { const su = await call("signUp", [s]); return (await call("confirmSignUp", [su.result.otp.otpId, su.mail[0].code])).token; };
    const t1 = await reg(SIGN), t2 = await reg({ ...SIGN, username: "binh.tran", email: "binh@mail.vn", phone: "0912345679" });
    const b = (await call("createBooking", [{ ...ROUTE, travelDate: tomorrow() }], t1)).result;
    const p = await call("startPayment", [b.orderId, "MOMO", { scenario: "success" }], t1); assert.ok(p.ok, JSON.stringify(p.error));
    const o = (await call("myOrder", [b.orderId], t1)).result;
    assert.equal(o.tickets.length, 1);
    assert.equal((await call("myOrder", [b.orderId], t2)).error.code, "FORBIDDEN");
    assert.equal((await call("myTicket", [o.tickets[0].code], t2)).ok, false);
    assert.deepEqual((await call("myTickets", [], t2)).result, []);
  } finally { await app.close(); }
});

test("dữ liệu và phiên đăng nhập được lưu qua lần khởi động lại", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "metro-")), dbFile = path.join(dir, "t.db");
  let s = await boot({ dbFile }), token;
  try {
    const su = await s.call("signUp", [SIGN]); token = (await s.call("confirmSignUp", [su.result.otp.otpId, su.mail[0].code])).token;
    await s.call("createBooking", [{ ...ROUTE, travelDate: tomorrow() }], token);
  } finally { await s.app.close(); }
  s = await boot({ dbFile });
  try {
    assert.equal((await s.call("currentUser", [], token)).user.email, SIGN.email);
    assert.equal((await s.call("myOrders", [], token)).result.length, 1);
    assert.ok((await s.call("login", [SIGN.email, SIGN.password])).ok);
  } finally { await s.app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("admin mặc định, đổi biểu giá được đồng bộ qua cấu hình công khai", async () => {
  const { app, call } = await boot({ adminPassword: "Mat-khau-moi-1" });
  try {
    assert.equal((await call("login", ["admin@hanoimetro.vn", "admin123"])).error.code, "BAD_LOGIN");
    const a = await call("login", ["admin@hanoimetro.vn", "Mat-khau-moi-1"]); assert.ok(a.ok);
    const before = (await call("publicConfig")).cfgRev;
    const cfg = (await call("publicConfig")).result; cfg.fares.dayPass += 1000;
    assert.ok((await call("adminSetFares", [cfg.fares], a.token)).ok);
    const after = await call("publicConfig"); assert.notEqual(after.cfgRev, before); assert.equal(after.result.fares.dayPass, cfg.fares.dayPass);
    assert.equal("qrSecret" in after.result, false);
    assert.equal(JSON.stringify(after.result).includes("qrSecret"), false);
  } finally { C.applyFares(C.DEFAULT_FARES); await app.close(); }
});

test("giới hạn tần suất đăng nhập", async () => {
  const { app, call } = await boot();
  try { let last; for (let i = 0; i < 40; i++) last = await call("login", ["x@y.vn", "z"]); assert.equal(last.error.code, "RATE_LIMIT"); } finally { await app.close(); }
});

test("api-client: svc proxy giữ nguyên giao diện của MetroService (XHR đồng bộ giả lập)", async () => {
  /* Server chạy ở tiến trình riêng vì XHR đồng bộ giả lập sẽ chặn vòng lặp sự kiện của tiến trình test */
  const port = await new Promise((r) => { const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = require("node:child_process").spawn(process.execPath, [path.join(__dirname, "..", "server", "index.js")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", DB_FILE: ":memory:", SEED_DEMO: "0" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((res, rej) => { child.stdout.on("data", (d) => /chạy tại/.test(String(d)) && res()); child.on("exit", () => rej(new Error("server thoát sớm"))); });
  const base = "http://127.0.0.1:" + port;
  const script = path.join(os.tmpdir(), "metro-sync-xhr.js");
  fs.writeFileSync(script, 'const [u,m,t,b]=process.argv.slice(2);fetch(u,{method:m,headers:{...(b?{"Content-Type":"application/json"}:{}),...(t?{Authorization:t}:{})},body:b||undefined}).then(async r=>process.stdout.write(JSON.stringify({s:r.status,t:await r.text()})));');
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  global.window = global; global.location = { protocol: "http:", search: "", hostname: "127.0.0.1" }; global.METRO_API_BASE = base;
  global.sessionStorage = store(); global.localStorage = store(); global.MetroCore = C;
  global.XMLHttpRequest = class { open(m, u) { this.m = m; this.u = u; this.h = {}; } setRequestHeader(k, v) { this.h[k] = v; }
    send(body) { const r = JSON.parse(execFileSync(process.execPath, [script, this.u, this.m, this.h.Authorization || "", body || ""], { encoding: "utf8" })); this.status = r.s; this.responseText = r.t; } };
  try {
    delete require.cache[require.resolve("../src/api-client.js")]; require("../src/api-client.js");
    const svc = global.MetroRemote.detect(); assert.ok(svc, "phát hiện được backend");
    assert.equal(svc.currentUser(), null); assert.equal(svc.session, null);
    assert.equal(svc.isStationOpen("2A", "Cát Linh"), true); assert.equal(svc.policy().min >= 6, true);
    const mails = []; svc.mailer = (m) => mails.push(m);
    const su = svc.signUp(SIGN); assert.equal(mails.length, 1);
    const u = svc.confirmSignUp(su.otp.otpId, mails[0].code); assert.equal(u.email, SIGN.email); assert.equal(svc.session, u.id); assert.ok(svc.token);
    assert.equal(sessionStorage.getItem("metro-session-v1"), svc.token);
    const b = svc.createBooking({ ...ROUTE, travelDate: tomorrow() }); assert.ok(b.bookRef);
    assert.throws(() => svc.adminOverview(), (e) => e instanceof C.MetroError && e.code === "FORBIDDEN");
    assert.throws(() => svc.login(SIGN.email, "sai"), (e) => e instanceof C.MetroError && e.code === "BAD_LOGIN");
    svc.logout(); assert.equal(svc.session, null); assert.equal(sessionStorage.getItem("metro-session-v1"), null);
  } finally { child.kill(); ["window", "location", "METRO_API_BASE", "sessionStorage", "localStorage", "MetroCore", "XMLHttpRequest", "MetroRemote"].forEach((k) => delete global[k]); fs.rmSync(script, { force: true }); }
});
