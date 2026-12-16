/* Máy khách của backend: biến lời gọi `svc.tenHam(...)` thành `POST /api/rpc`, giữ nguyên giao diện đồng bộ của MetroService để các trang không phải viết lại.
   Dùng XMLHttpRequest đồng bộ (đủ nhẹ cho máy chủ cục bộ/cùng vùng). Không có máy chủ thì detect() trả về null và ứng dụng chạy chế độ trình duyệt như trước. */
(function (root) {
  const SKEY = "metro-session-v1", PKEY = "metro-session-persist";
  const ERR = () => root.MetroCore.MetroError;
  const netErr = () => new (ERR())("NETWORK", "Không kết nối được máy chủ, vui lòng thử lại");
  function replacer(k, v) { const o = this[k]; if (o instanceof Date) return { $date: o.getTime() }; if (o === undefined) return { $u: 1 }; return v; }
  function store(area) { try { return root[area]; } catch (e) { return null; } }

  class Remote {
    constructor(base, info) {
      this.base = base; this.devOutbox = !!info.devOutbox; this.session = null; this.remember = false; this.user = null;
      this.token = null; this.cfg = null; this.cfgRev = null; this._mailer = null;
      try { const s = store("sessionStorage"), l = store("localStorage"); this.token = (s && s.getItem(SKEY)) || (l && l.getItem(PKEY)) || null; this.remember = !!(l && l.getItem(PKEY)); } catch (e) {}
    }
    set mailer(fn) { this._mailer = fn; }
    get mailer() { return this._mailer; }
    _persist() {
      try {
        const s = store("sessionStorage"), l = store("localStorage");
        if (this.token) { s.setItem(SKEY, this.token); if (this.remember) l.setItem(PKEY, this.token); else l.removeItem(PKEY); }
        else { s.removeItem(SKEY); l.removeItem(PKEY); }
      } catch (e) {}
    }
    _send(method, args) {
      const x = new XMLHttpRequest();
      try {
        x.open("POST", this.base + "/api/rpc", false);
        x.setRequestHeader("Content-Type", "application/json");
        if (this.token) x.setRequestHeader("Authorization", "Bearer " + this.token);
        x.send(JSON.stringify({ method, args }, replacer));
        return JSON.parse(x.responseText);
      } catch (e) { throw netErr(); }
    }
    _call(method, args) {
      const r = this._send(method, args);
      this.session = r.session || null; this.user = r.user || null;
      if (r.token) { this.token = r.token; this.remember = !!r.remember; this._persist(); }
      else if (!r.session && this.token) { this.token = null; this.remember = false; this._persist(); }
      if (r.mail && this._mailer) r.mail.forEach((m) => this._mailer(m));
      if (r.cfgRev && r.cfgRev !== this.cfgRev) { this.cfgRev = r.cfgRev; this.cfg = null; if (method !== "publicConfig") this._config(); }
      if (!r.ok) { const e = r.error || {}; const { code, message, ...extra } = e; throw new (ERR())(code || "INTERNAL", message || "Lỗi máy chủ", extra); }
      return r.result;
    }
    _config() {
      if (!this.cfg) { const c = this._call("publicConfig", []); this.cfg = c; try { root.MetroCore.applyFares(c.fares); } catch (e) {} }
      return this.cfg;
    }
    /* Các hàm chỉ đọc cấu hình được trả lời tại chỗ từ bản sao cấu hình công khai */
    boot() { this._call("currentUser", []); this._config(); }
    currentUser() { return this.user; }
    publicConfig() { return this._config(); }
    payConfig() { return this._config().pay; }
    policy() { return this._config().policy; }
    isStationOpen(lineId, name) { const c = this._config(); return !c.closedLines[lineId] && !c.closedStations[lineId + "|" + name]; }
    sweep() {}
    save() {}
  }

  function detect() {
    const q = new URLSearchParams(root.location.search).get("api");
    const base = String(root.METRO_API_BASE || q || "").replace(/\/+$/, "");
    if (root.location.protocol === "file:" && !base) return null;
    try {
      const x = new XMLHttpRequest(); x.open("GET", base + "/api/health", false); x.send();
      const j = JSON.parse(x.responseText);
      if (x.status !== 200 || !j || !j.ok || j.app !== "hanoi-metro") return null;
      const r = new Remote(base, j);
      const svc = new Proxy(r, {
        get(t, k) { if (k in t) { const v = t[k]; return typeof v === "function" ? v.bind(t) : v; } if (typeof k !== "string" || k === "then") return undefined; return (...a) => t._call(k, a); },
        set(t, k, v) { t[k] = v; return true; },
      });
      svc.boot();
      return svc;
    } catch (e) { return null; }
  }
  root.MetroRemote = { detect };
})(window);
