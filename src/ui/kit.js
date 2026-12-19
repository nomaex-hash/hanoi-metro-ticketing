/* UI kit: helpers và thành phần dùng chung (toast, modal, bảng dữ liệu, trạng thái, biểu tượng) */
(function () {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("vi-VN") + " đ";
  const pad = (n) => String(n).padStart(2, "0");
  const fmtDate = (t) => { const d = new Date(t); return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear(); };
  const fmtDateTime = (t) => { const d = new Date(t); return fmtDate(t) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const isoDate = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parseIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

  const P = {
    swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4m4 4H7" transform="translate(0 -1)"/>',
    ticket: '<path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3zM14 6v12" stroke-dasharray="2 3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
    phone: '<path d="M5 4h4l2 5-2 1a11 11 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    map: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    empty: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 15h4"/>',
    train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l2-4m4 4-2-4M9 14h.01M15 14h.01"/>',
    wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M16 13h2"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3m3 0v3h-6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.7C3.9 8.4 2 12 2 12s3.6 6 10 6c1.5 0 2.9-.3 4.1-.9M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };
  const icon = (n, s = 22) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[n] + "</svg>";

  const LABELS = {
    PENDING: "Chờ thanh toán", ACTIVE: "Đang hiệu lực", USED: "Đã sử dụng", CANCELLED: "Đã hủy", EXPIRED: "Hết hạn",
    PAID: "Đã thanh toán", FREE: "Miễn phí", REFUNDED: "Đã hoàn tiền", PARTIALLY_REFUNDED: "Hoàn một phần", FAILED: "Thất bại", SUCCESS: "Thành công",
    CONFIRMED: "Đã xác nhận", open: "Hoạt động", closed: "Tạm đóng",
    REFUND_REQUESTED: "Chờ xử lý hoàn tiền", REFUND_REJECTED: "Từ chối hoàn tiền"
  };
  const badge = (s) => '<span class="badge ' + esc(s) + '">' + esc(LABELS[s] || s) + "</span>";
  const ticketBadge = (t) => badge(t.displayStatus || t.status);
  const alertBox = (kind, text) => '<div class="alert ' + kind + '" role="' + (kind === "err" ? "alert" : "status") + '">' + esc(text) + "</div>";
  const empty = (title, text, action) => '<div class="empty">' + icon("empty", 44) + "<h3>" + esc(title) + "</h3><p>" + esc(text || "") + "</p>" + (action || "") + "</div>";
  const skeleton = (n = 3) => '<div aria-busy="true" aria-label="Đang tải">' + '<div class="skel"></div>'.repeat(n) + "</div>";

  /* Toast */
  function toast(text, kind) {
    let box = document.getElementById("toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
    const t = document.createElement("div"); t.className = "toast" + (kind === "err" ? " err" : ""); t.setAttribute("role", kind === "err" ? "alert" : "status"); t.textContent = text;
    box.appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 220); }, kind === "err" ? 5500 : 3200);
  }

  /* Modal truy cập được: khóa tiêu điểm, Esc để đóng, trả lại tiêu điểm. Trả Promise<boolean>. */
  function confirmDialog({ title, body, ok = "Xác nhận", cancel = "Quay lại", danger = false }) {
    return new Promise((resolve) => {
      const prev = document.activeElement, id = "m" + Math.random().toString(36).slice(2, 7);
      const scrim = document.createElement("div"); scrim.className = "scrim";
      scrim.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="' + id + '"><h2 id="' + id + '">' + esc(title) + "</h2><div>" + body + '</div><div class="row">' + (cancel ? '<button class="btn ghost" data-r="0">' + esc(cancel) + '</button>' : "") + '<button class="btn ' + (danger ? "danger" : "") + '" data-r="1">' + esc(ok) + "</button></div></div>";
      const done = (v) => { document.removeEventListener("keydown", key, true); scrim.remove(); if (prev && prev.focus) prev.focus(); resolve(v); };
      const key = (e) => {
        if (e.key === "Escape") { e.preventDefault(); done(false); }
        if (e.key === "Tab") { const f = [...scrim.querySelectorAll("button,input,select,a[href]")]; const i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
      };
      scrim.addEventListener("click", (e) => { if (e.target === scrim) done(false); const b = e.target.closest("[data-r]"); if (b) done(b.dataset.r === "1"); });
      document.addEventListener("keydown", key, true); document.body.appendChild(scrim);
      scrim.querySelector('[data-r="1"]').focus();
    });
  }

  /* Bảng dữ liệu: tìm kiếm, lọc, sắp xếp, phân trang. cols: [{key,label,value?,render?,sort?,cls?}] */
  function dataTable(el, { cols, rows, search = [], filters = [], pageSize = 10, empty: emptyText = "Không có dữ liệu", csv, actions, sorts = [] }) {
    const st = { q: "", sort: null, dir: 1, page: 1, f: {} };
    filters = filters.map((f) => f.options === "auto" ? { ...f, options: [...new Set(rows.map(f.get).filter(Boolean))].sort().map((x) => [x, x]) } : f);
    const sidx = (x) => cols.findIndex((c) => c.key === x[1]);
    if (sorts.length) { st.sort = sidx(sorts[0]); st.dir = sorts[0][2]; }
    const val = (r, c) => (c.value ? c.value(r) : r[c.key]);
    el.innerHTML = '<div class="tbl-tools">' + (search.length ? '<input class="input" style="max-width:280px" type="search" placeholder="Tìm kiếm…" aria-label="Tìm kiếm" data-q>' : "") +
      filters.map((f, i) => '<select class="input" style="max-width:200px" aria-label="' + esc(f.label) + '" data-f="' + i + '"><option value="">' + esc(f.label) + ": tất cả</option>" + f.options.map(([v, l]) => '<option value="' + esc(v) + '">' + esc(l) + "</option>").join("") + "</select>").join("") +
      (sorts.length ? '<select class="input" style="max-width:220px" aria-label="Sắp xếp" data-sortsel>' + sorts.map((x, i) => '<option value="' + i + '">Sắp xếp: ' + esc(x[0]) + "</option>").join("") + "</select>" : "") +
      (csv ? '<button class="btn ghost sm" data-csv style="margin-left:auto">Xuất CSV</button>' : "") + '</div><div data-body></div>';
    const body = el.querySelector("[data-body]");
    function view() {
      let list = rows.filter((r) => {
        if (st.q) { const q = st.q.toLowerCase(); if (!search.some((k) => String(typeof k === "function" ? k(r) : r[k]).toLowerCase().includes(q))) return false; }
        return filters.every((f, i) => !st.f[i] || (f.test ? f.test(r, st.f[i]) : String(f.get(r)) === st.f[i]));
      });
      if (st.sort != null) { const c = cols[st.sort]; list = list.slice().sort((a, b) => { const x = val(a, c), y = val(b, c); return (x > y ? 1 : x < y ? -1 : 0) * st.dir; }); }
      return list;
    }
    function draw() {
      const list = view(), pages = Math.max(1, Math.ceil(list.length / pageSize)); st.page = Math.min(st.page, pages);
      const slice = list.slice((st.page - 1) * pageSize, st.page * pageSize);
      body.innerHTML = list.length ? '<div class="tbl-wrap"><table class="tbl cards"><thead><tr>' + cols.map((c, i) => "<th" + (st.sort === i ? ' aria-sort="' + (st.dir > 0 ? "ascending" : "descending") + '"' : "") + ">" + (c.sort ? '<button data-s="' + i + '">' + esc(c.label) + (st.sort === i ? (st.dir > 0 ? " ↑" : " ↓") : " ↕") + "</button>" : esc(c.label)) + "</th>").join("") + "</tr></thead><tbody>" +
        slice.map((r, ri) => "<tr>" + cols.map((c) => '<td data-l="' + esc(c.label) + '" class="' + (c.cls || "") + '">' + (c.render ? c.render(r) : esc(val(r, c))) + "</td>").join("") + "</tr>").join("") + '</tbody></table></div><div class="pager"><span>' + list.length + " kết quả · trang " + st.page + "/" + pages + '</span><span class="row"><button class="btn ghost sm" data-p="-1"' + (st.page <= 1 ? " disabled" : "") + '>‹ Trước</button><button class="btn ghost sm" data-p="1"' + (st.page >= pages ? " disabled" : "") + ">Sau ›</button></span></div>" : empty("Không có kết quả", emptyText);
    }
    el.addEventListener("input", (e) => { if (e.target.matches("[data-q]")) { st.q = e.target.value.trim(); st.page = 1; draw(); } });
    el.addEventListener("change", (e) => { if (e.target.matches("[data-sortsel]")) { const x = sorts[+e.target.value]; st.sort = sidx(x); st.dir = x[2]; st.page = 1; draw(); return; } if (e.target.matches("[data-f]")) { st.f[e.target.dataset.f] = e.target.value; st.page = 1; draw(); } });
    el.addEventListener("click", (e) => {
      const s = e.target.closest("[data-s]"); if (s) { const i = +s.dataset.s; st.dir = st.sort === i ? -st.dir : 1; st.sort = i; draw(); const nb = el.querySelector('[data-s="' + i + '"]'); if (nb) nb.focus(); return; }
      const p = e.target.closest("[data-p]"); if (p) { st.page += +p.dataset.p; draw(); return; }
      if (e.target.closest("[data-csv]")) downloadCsv(csv, cols, view(), val);
      const a = e.target.closest("[data-act]"); if (a && actions) actions(a.dataset.act, a.dataset.id, a);
    });
    draw();
    return { redraw: draw };
  }
  function downloadCsv(name, cols, list, val) {
    const cell = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const data = cols.filter((c) => !c.noCsv).map((c) => c.label).map(cell).join(",") + "\n" + list.map((r) => cols.filter((c) => !c.noCsv).map((c) => cell(val(r, c))).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + data], { type: "text/csv;charset=utf-8" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  /* Nút đang tải: chạy fn sau độ trễ ngắn để người dùng thấy phản hồi (mô phỏng xử lý) */
  function withLoading(btn, ms, fn) { btn.classList.add("loading"); btn.setAttribute("aria-busy", "true"); setTimeout(() => { btn.classList.remove("loading"); btn.removeAttribute("aria-busy"); fn(); }, ms); }
  function setErr(input, msg) {
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    const host = input.closest(".field") || input.parentElement; let n = host.querySelector(".err-t");
    if (!n) { n = document.createElement("div"); n.className = "err-t"; n.id = (input.id || "f" + Math.random().toString(36).slice(2, 6)) + "-e"; host.appendChild(n); input.setAttribute("aria-describedby", n.id); }
    n.textContent = msg || "";
  }
  /* Thêm nút hiện/ẩn mật khẩu cho mọi ô mật khẩu trong vùng root */
  function enhancePasswords(root) {
    root.querySelectorAll('input[type="password"]').forEach((inp) => {
      if (inp.parentElement.classList.contains("pw")) return;
      const w = document.createElement("div"); w.className = "pw"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      const b = document.createElement("button"); b.type = "button"; b.className = "pw-toggle"; b.setAttribute("aria-label", "Hiện mật khẩu"); b.setAttribute("aria-pressed", "false"); b.innerHTML = icon("eye", 20);
      b.onclick = () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.setAttribute("aria-pressed", show); b.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu"); b.innerHTML = icon(show ? "eyeoff" : "eye", 20); inp.focus(); };
      w.appendChild(b);
    });
  }
  const timeFilter = (k) => ({ label: "Thời gian", options: [["today", "Hôm nay"], ["7", "7 ngày qua"], ["30", "30 ngày qua"], ["90", "90 ngày qua"], ["old", "Cũ hơn 90 ngày"]], get: () => "", test: (r, v) => { const t = new Date(r[k]).getTime(); return v === "old" ? t < Date.now() - 90 * 864e5 : t >= (v === "today" ? new Date().setHours(0, 0, 0, 0) : Date.now() - Number(v) * 864e5); } });
  const personFilter = (label, k) => ({ label, options: "auto", get: (r) => r[k] });
  window.UI = { timeFilter, personFilter, enhancePasswords, esc, fmt, fmtDate, fmtDateTime, isoDate, parseIso, icon, badge, ticketBadge, alertBox, empty, skeleton, toast, confirmDialog, dataTable, withLoading, setErr, LABELS };
})();
