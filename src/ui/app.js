/* Ứng dụng: lưu trữ, định tuyến theo hash, khung trang (header/footer), bảo vệ trang theo quyền */
(function () {
  const { esc, icon } = UI;
  const KEY = "metro-demo-v1", SKEY = "metro-session-v1";
  let mem = null;
  function load() { try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch (e) {} return mem; }
  /* Có backend (server/index.js) thì mọi nghiệp vụ và dữ liệu nằm trên máy chủ; không thì chạy cục bộ trong trình duyệt như bản demo gốc */
  const remote = window.MetroRemote ? MetroRemote.detect() : null;
  const svc = remote || new MetroCore.MetroService(load());
  if (!remote) { MetroCore.seedAccounts(svc); MetroCore.seedSampleData(svc); MetroCore.seedSampleExtra(svc); MetroCore.seedSampleTime(svc); }
  /* Chế độ phát triển: với backend do máy chủ quyết định (DEV_OUTBOX); ở chế độ cục bộ chỉ bật khi chạy từ file://, localhost hoặc thêm ?dev=1. Khi bật, mã OTP được đưa vào "hộp thư dev" tách biệt (không bao giờ hiển thị trên trang công khai). */
  const OKEY = "metro-dev-outbox", PKEY = "metro-session-persist";
  /* Chế độ không backend là bản demo: chưa có dịch vụ gửi thật nên luôn hiện mã OTP mô phỏng (email và SMS). Khi tích hợp dịch vụ gửi thật, đổi về điều kiện file:/localhost/?dev=1. */
  const devMode = remote ? remote.devOutbox : true;
  svc.mailer = (m) => { if (!devMode) return; try { const a = JSON.parse(localStorage.getItem(OKEY) || "[]"); a.unshift(m); localStorage.setItem(OKEY, JSON.stringify(a.slice(0, 30))); } catch (e) {} };
  let storageOk = true;
  function save() { if (remote) return; mem = svc.s; try { localStorage.setItem(KEY, JSON.stringify(svc.s)); } catch (e) { if (storageOk) { storageOk = false; UI.toast("Không lưu được dữ liệu vào trình duyệt; dữ liệu chỉ giữ trong phiên này.", "err"); } } }
  save();
  if (!remote) try { const id = Number(sessionStorage.getItem(SKEY) || localStorage.getItem(PKEY)); if (id && svc.s.users.some((u) => u.id === id && !u.disabled)) { svc.session = id; svc.remember = !!localStorage.getItem(PKEY); } } catch (e) {}
  function setSession() { if (remote) return; try { if (svc.session) { sessionStorage.setItem(SKEY, svc.session); svc.remember ? localStorage.setItem(PKEY, svc.session) : localStorage.removeItem(PKEY); } else { sessionStorage.removeItem(SKEY); localStorage.removeItem(PKEY); } } catch (e) {} }

  const App = { svc, remote: !!remote, save, pages: {}, setSession, devMode, outboxKey: OKEY, leave: [] };
  /* Hành trình đang chọn dở được giữ trong sessionStorage để không mất khi tải lại trang hoặc khi phải đăng nhập/đăng ký/xác minh OTP rồi mới quay lại đặt vé */
  const DKEY = "metro-draft-v1"; let _draft = null;
  try { _draft = JSON.parse(sessionStorage.getItem(DKEY) || "null"); } catch (e) {}
  Object.defineProperty(App, "draft", { enumerable: true, get() { return _draft; }, set(v) { _draft = v || null; try { _draft ? sessionStorage.setItem(DKEY, JSON.stringify(_draft)) : sessionStorage.removeItem(DKEY); } catch (e) {} } });
  /* Đăng ký hàm dọn dẹp (xóa bộ đếm giờ...) chạy khi rời trang */
  App.onLeave = (fn) => { App.leave.push(fn); };
  const NAV = [["", "Trang chủ"], ["booking", "Mua vé"], ["lines", "Tuyến & ga"], ["pricing", "Bảng giá"], ["support", "Hỗ trợ"]];
  const GUARD = { account: "user", checkout: "user", pay: "user", order: "user", ticket: "user", admin: "admin", gate: "admin" };

  function parse() {
    const h = location.hash.replace(/^#\/?/, ""), [path, qs] = h.split("?");
    return { parts: path.split("/").filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || "")), raw: h };
  }
  App.go = (to) => { location.hash = "#/" + to.replace(/^#?\/?/, ""); };
  App.link = (to) => "#/" + to;

  const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15845f"/><stop offset="1" stop-color="#094431"/></linearGradient></defs><path d="M20 2.5a14 14 0 0 1 14 14c0 9-8.2 15.2-14 21.5C14.2 31.7 6 25.5 6 16.5a14 14 0 0 1 14-14z" fill="url(#lg)"/><rect x="12.5" y="8.5" width="15" height="14" rx="4.5" fill="#fff"/><rect x="14.5" y="10.7" width="11" height="5.6" rx="1.8" fill="#094431"/><circle cx="16.8" cy="19.6" r="1.5" fill="#f97316"/><circle cx="23.2" cy="19.6" r="1.5" fill="#f97316"/><path d="M15.5 25.2h9" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/></svg>';

  function header(route) {
    const u = svc.currentUser(), cur = route.parts[0] || "";
    const links = NAV.map(([k, t]) => '<a href="#/' + k + '"' + (k === cur ? ' aria-current="page"' : "") + ">" + t + "</a>").join("");
    const right = u ? '<span class="sep"></span><div class="user-menu"><button id="um" aria-haspopup="true" aria-expanded="false"><span class="avatar">' + esc(u.name.trim().charAt(0).toUpperCase()) + "</span>" + esc(u.name.split(" ").slice(-1)[0]) + '</button></div>'
      : '<span class="sep"></span><a href="#/login">Đăng nhập</a><a class="btn sm" href="#/register" style="color:#fff">Đăng ký</a>';
    return '<div class="topbar"><div class="wrap"><span>Giờ vận hành: <b>05:30 – 22:00</b> · giãn cách 6 – 10 phút</span><span>Hỗ trợ: <b>' + MetroData.HOTLINE + "</b></span></div></div>" +
      '<header class="site-h"><div class="wrap"><a class="brand" href="#/">' + LOGO + "<span>Metro<b>Go</b><small>Vé tàu điện Hà Nội</small></span></a>" +
      '<button class="menu-btn" id="mb" aria-label="Mở menu" aria-expanded="false" aria-controls="nav">' + icon("menu", 20) + '</button><nav class="nav" id="nav" aria-label="Điều hướng chính">' + links + right + "</nav></div></header>";
  }
  function footer() {
    return '<footer class="site-foot"><div class="wrap"><div class="fg"><div><h4>MetroGo Hà Nội – Vé tàu điện</h4><p>Đặt vé tàu điện Tuyến 2A Cát Linh – Hà Đông và Tuyến 3 Nhổn – Cầu Giấy.</p></div>' +
      '<div><h4>Đặt vé</h4><a href="#/booking">Mua vé trực tuyến</a><a href="#/pricing">Bảng giá vé</a><a href="#/account/tickets">Ví vé của tôi</a></div>' +
      '<div><h4>Thông tin</h4><a href="#/lines">Tuyến & ga</a><a href="#/support">Câu hỏi thường gặp</a><a href="#/terms">Điều khoản sử dụng</a><a href="#/privacy">Chính sách bảo mật</a></div>' +
      '<div><h4>Liên hệ</h4><p>Hotline: <b style="color:#fff">' + MetroData.HOTLINE + '</b><br>05:30 – 22:00 hằng ngày</p></div></div>' +
      '<div class="copy">© 2026 MetroGo Hà Nội – Vé tàu điện trong tầm tay.</div></div></footer>';
  }

  function notFound() { return '<div class="wrap page">' + UI.empty("Không tìm thấy trang", "Đường dẫn không tồn tại hoặc đã được di chuyển.", '<a class="btn" href="#/">Về trang chủ</a>') + "</div>"; }
  function forbidden() { return '<div class="wrap page">' + UI.empty("Không có quyền truy cập", "Khu vực này chỉ dành cho quản trị viên.", '<a class="btn" href="#/">Về trang chủ</a>') + "</div>"; }

  let lastCtx = null, lastRoute = null;
  function render() {
    while (App.leave.length) { try { App.leave.pop()(); } catch (e) {} }
    try { svc.sweep(new Date()); save(); } catch (e) {}
    const route = parse(), name = route.parts[0] || "home";
    const guard = GUARD[name === "home" ? "" : name];
    const root = document.getElementById("app");
    document.getElementById("hdr").innerHTML = header(route);
    wireHeader();
    const main = document.getElementById("main");
    /* Chỉ chạy hiệu ứng chuyển trang khi đổi đường dẫn; vẽ lại cùng trang thì giữ nguyên vị trí cuộn, không nháy */
    const same = lastRoute === route.raw, keepY = same ? window.scrollY : 0; lastRoute = route.raw;
    main.classList.toggle("enter", !same);
    let page = App.pages[name];
    if (guard && !svc.session) { App.go("login?next=" + encodeURIComponent(route.raw)); return; }
    if (guard === "admin" && (svc.currentUser() || {}).role !== "admin") { main.innerHTML = forbidden(); document.title = "Không có quyền – MetroGo"; return; }
    if (!page) { main.innerHTML = notFound(); document.title = "Không tìm thấy – MetroGo"; return; }
    const ctx = { parts: route.parts, query: route.query, svc, app: App, user: svc.currentUser(), root: main };
    lastCtx = ctx;
    try {
      main.innerHTML = page.render(ctx);
      document.title = (typeof page.title === "function" ? page.title(ctx) : page.title) + " – MetroGo";
      if (page.mount) page.mount(main, ctx);
      UI.enhancePasswords(main);
      if (same) window.scrollTo(0, keepY);
    } catch (e) {
      console.error(e);
      main.innerHTML = '<div class="wrap page">' + UI.alertBox("err", "Đã xảy ra lỗi khi hiển thị trang. Vui lòng thử lại.") + '<a class="btn" href="#/">Về trang chủ</a></div>';
    }
  }
  App.rerender = render;

  function wireHeader() {
    const mb = document.getElementById("mb"), nav = document.getElementById("nav"), um = document.getElementById("um");
    mb.onclick = () => { const o = nav.classList.toggle("open"); mb.setAttribute("aria-expanded", o); };
    if (um) um.onclick = (e) => { e.stopPropagation(); toggleMenu(um); };
  }
  function closeMenu() { const d = document.getElementById("ddm"); if (d) { d.remove(); const b = document.getElementById("um"); if (b) b.setAttribute("aria-expanded", "false"); } }
  function toggleMenu(btn) {
    if (document.getElementById("ddm")) return closeMenu();
    const u = svc.currentUser(), d = document.createElement("div");
    d.className = "dropdown"; d.id = "ddm"; d.setAttribute("role", "menu");
    d.innerHTML = '<div style="padding:8px 12px"><b>' + esc(u.name) + '</b><div class="mut">' + esc(u.email) + "</div></div><hr style='border:0;border-top:1px solid var(--line);margin:4px 0'>" +
      '<a role="menuitem" href="#/account">Tổng quan tài khoản</a><a role="menuitem" href="#/account/bookings">Đặt chỗ của tôi</a><a role="menuitem" href="#/account/tickets">Ví vé</a><a role="menuitem" href="#/account/profile">Hồ sơ & bảo mật</a>' +
      (u.role === "admin" ? '<a role="menuitem" href="#/admin">Quản trị hệ thống</a>' : "") + '<button role="menuitem" id="lo">Đăng xuất</button>';
    btn.parentElement.appendChild(d); btn.setAttribute("aria-expanded", "true");
    d.querySelector("a,button").focus();
    d.querySelector("#lo").onclick = () => { svc.logout(); setSession(); App.draft = null; UI.toast("Đã đăng xuất"); App.go(""); render(); };
  }
  document.addEventListener("click", (e) => { if (!e.target.closest(".user-menu")) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const b = document.getElementById("um"); closeMenu(); if (b) b.focus(); } });
  window.addEventListener("hashchange", () => { closeMenu(); render(); window.scrollTo(0, 0); const m = document.getElementById("main"); m.focus({ preventScroll: true }); });

  App.start = function () {
    document.body.innerHTML = '<a class="skip" href="#main">Bỏ qua điều hướng</a><div id="hdr"></div><main id="main" tabindex="-1"></main>' + footer();
    document.querySelector(".skip").onclick = (e) => { e.preventDefault(); document.getElementById("main").focus(); };
    render();
  };
  window.App = App;
})();
