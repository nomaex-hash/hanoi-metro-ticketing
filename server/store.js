/* Lưu trữ SQLite (node:sqlite, Node 22.13+). Mỗi tập dữ liệu của MetroService (users, orders, tickets...) là một dòng JSON trong bảng `doc`;
   chỉ những tập thay đổi mới được ghi lại. Phiên đăng nhập nằm ở bảng `session` (chỉ lưu băm của token). */
const { DatabaseSync } = require("node:sqlite");

class Store {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;" +
      "CREATE TABLE IF NOT EXISTS doc (name TEXT PRIMARY KEY, body TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS session (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);");
    this.last = new Map();
    this.q = {
      all: this.db.prepare("SELECT name, body FROM doc"),
      up: this.db.prepare("INSERT INTO doc (name, body) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET body = excluded.body"),
      sGet: this.db.prepare("SELECT user_id, expires FROM session WHERE hash = ?"),
      sPut: this.db.prepare("INSERT OR REPLACE INTO session (hash, user_id, expires) VALUES (?, ?, ?)"),
      sDel: this.db.prepare("DELETE FROM session WHERE hash = ?"),
      sPurge: this.db.prepare("DELETE FROM session WHERE expires < ?"),
      sDelUser: this.db.prepare("DELETE FROM session WHERE user_id = ?"),
    };
  }
  load() {
    const rows = this.q.all.all();
    if (!rows.length) return null;
    const state = {};
    for (const r of rows) { state[r.name] = JSON.parse(r.body); this.last.set(r.name, r.body); }
    return state;
  }
  save(state) {
    const changed = [];
    for (const k of Object.keys(state)) { const b = JSON.stringify(state[k]); if (b !== undefined && this.last.get(k) !== b) changed.push([k, b]); }
    if (!changed.length) return;
    this.db.exec("BEGIN");
    try { for (const [k, b] of changed) this.q.up.run(k, b); this.db.exec("COMMIT"); } catch (e) { this.db.exec("ROLLBACK"); throw e; }
    for (const [k, b] of changed) this.last.set(k, b);
  }
  getSession(hash) { return this.q.sGet.get(hash) || null; }
  putSession(hash, userId, expires) { this.q.sPut.run(hash, userId, expires); }
  delSession(hash) { this.q.sDel.run(hash); }
  delUserSessions(userId) { this.q.sDelUser.run(userId); }
  purgeSessions(now = Date.now()) { this.q.sPurge.run(now); }
  close() { this.db.close(); }
}
module.exports = { Store };
