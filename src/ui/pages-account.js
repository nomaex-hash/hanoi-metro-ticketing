/* Tài khoản: đăng nhập/ký/quên mật khẩu và bảng điều khiển hành khách */
(function () {
  const { esc, fmt } = UI, C = MetroCore, { TicketCard } = Parts;
  const field = (id, label, type, extra = "") => '<div class="field"><label for="' + id + '">' + label + '</label><input class="input" id="' + id + '" type="' + type + '" ' + extra + "></div>";
  const authShell = (title, sub, body) => '<div class="wrap page"><div class="auth"><div class="card"><h1 style="font-size:1.6rem">' + title + '</h1><p class="mut">' + sub + "</p>" + body + "</div></div></div>";
  const nextUrl = (q) => { try { const n = decodeURIComponent(q.next || ""); return n && !/^(login|register)/.test(n) ? n : ""; } catch (e) { return ""; } };
  function formErr(form, text) { let b = form.querySelector(".form-err"); if (!b) { b = document.createElement("div"); b.className = "form-err"; b.setAttribute("aria-live", "polite"); form.appendChild(b); } b.innerHTML = text ? UI.alertBox("err", text) : ""; }

  App.pages.login = {
    title: "Đăng nhập",
    render({ query, svc }) {
      if (svc.session) return '<div class="wrap page">' + UI.alertBox("info", "Bạn đã đăng nhập.") + '<a class="btn" href="#/account">Vào tài khoản</a></div>';
      return authShell("Đăng nhập", query.next ? "Đăng nhập để tiếp tục." : "Chào mừng bạn quay lại.", '<form id="f" novalidate>' + field("e", "Email", "email", 'autocomplete="username" inputmode="email"') + field("p", "Mật khẩu", "password", 'autocomplete="current-password"') +
        '<div class="row between" style="margin-bottom:14px"><a href="#/forgot">Quên mật khẩu?</a></div><button class="btn" style="width:100%" type="submit">Đăng nhập</button></form><p style="margin-top:16px">Chưa có tài khoản? <a href="#/register' + (query.next ? "?next=" + encodeURIComponent(query.next) : "") + '">Đăng ký</a></p>' +
        '<div class="alert info" style="font-size:.84rem"><div><b>Tài khoản demo</b><br>Hành khách: hanhkhach@demo.vn / demo123<br>Quản trị: admin@demo.vn / admin123</div></div>');
    },
    mount(root, { app, svc, query }) {
      const f = root.querySelector("#f"); if (!f) return;
      f.onsubmit = (e) => { e.preventDefault(); const em = f.e, pw = f.p; UI.setErr(em, ""); UI.setErr(pw, "");
        if (!em.value.trim()) return UI.setErr(em, "Vui lòng nhập email"), em.focus(); if (!pw.value) return UI.setErr(pw, "Vui lòng nhập mật khẩu"), pw.focus();
        try { const u = svc.login(em.value, pw.value); app.setSession(); UI.toast("Xin chào, " + u.name); app.go(nextUrl(query) || (u.role === "admin" ? "admin" : "account")); } catch (x) { formErr(f, x.message); } };
    }
  };
  App.pages.register = {
    title: "Đăng ký",
    render({ query, svc }) {
      if (svc.session) return '<div class="wrap page">' + UI.alertBox("info", "Bạn đã đăng nhập.") + '<a class="btn" href="#/account">Vào tài khoản</a></div>';
      return authShell("Tạo tài khoản", "Đăng ký để mua vé và quản lý vé của bạn.", '<form id="f" novalidate>' + field("n", "Họ tên", "text", 'autocomplete="name" maxlength="80"') + field("e", "Email", "email", 'autocomplete="email" inputmode="email"') + field("p", "Mật khẩu", "password", 'autocomplete="new-password" aria-describedby="ph"') + '<div class="hint" id="ph" style="margin:-8px 0 14px">Tối thiểu 6 ký tự, gồm cả chữ và số.</div>' + field("p2", "Nhập lại mật khẩu", "password", 'autocomplete="new-password"') + '<button class="btn" style="width:100%" type="submit">Tạo tài khoản</button></form><p style="margin-top:16px">Đã có tài khoản? <a href="#/login' + (query.next ? "?next=" + encodeURIComponent(query.next) : "") + '">Đăng nhập</a></p>');
    },
    mount(root, { app, svc, query }) {
      const f = root.querySelector("#f"); if (!f) return;
      f.onsubmit = (e) => { e.preventDefault(); [f.n, f.e, f.p, f.p2].forEach((i) => UI.setErr(i, ""));
        if (f.p.value !== f.p2.value) return UI.setErr(f.p2, "Mật khẩu nhập lại không khớp"), f.p2.focus();
        try { svc.register({ name: f.n.value, email: f.e.value, password: f.p.value }); svc.login(f.e.value, f.p.value); app.save(); app.setSession(); UI.toast("Tạo tài khoản thành công"); app.go(nextUrl(query) || "account"); }
        catch (x) { const map = { BAD_NAME: f.n, BAD_EMAIL: f.e, EMAIL_EXISTS: f.e, BAD_PASSWORD: f.p }; if (map[x.code]) { UI.setErr(map[x.code], x.message); map[x.code].focus(); } else formErr(f, x.message); } };
    }
  };
  App.pages.forgot = {
    title: "Quên mật khẩu",
    render() { return authShell("Quên mật khẩu", "Nhập email đã đăng ký để nhận mã đặt lại mật khẩu.", '<form id="f" novalidate>' + field("e", "Email", "email", 'autocomplete="email"') + '<button class="btn" style="width:100%" type="submit">Gửi mã đặt lại</button></form><div id="out" aria-live="polite"></div><p style="margin-top:16px"><a href="#/login">‹ Quay lại đăng nhập</a></p>'); },
    mount(root, { svc, app }) {
      const f = root.querySelector("#f"); f.onsubmit = (e) => { e.preventDefault(); UI.setErr(f.e, "");
        try { const tok = svc.requestReset(f.e.value); app.save();
          root.querySelector("#out").innerHTML = UI.alertBox("ok", "Nếu email tồn tại, mã đặt lại đã được tạo (hiệu lực 15 phút).") + (tok ? '<div class="alert warn"><div><b>Chế độ demo:</b> hệ thống không gửi email thật, nên mã được hiển thị tại đây: <b class="tk-code">' + tok + '</b></div></div><a class="btn acc" href="#/reset?token=' + tok + '">Đặt lại mật khẩu</a>' : ""); }
        catch (x) { UI.setErr(f.e, x.message); f.e.focus(); } };
    }
  };
  App.pages.reset = {
    title: "Đặt lại mật khẩu",
    render({ query }) { return authShell("Đặt lại mật khẩu", "Nhập mã đặt lại và mật khẩu mới.", '<form id="f" novalidate>' + field("t", "Mã đặt lại", "text", 'autocomplete="off" value="' + esc(query.token || "") + '" style="text-transform:uppercase"') + field("p", "Mật khẩu mới", "password", 'autocomplete="new-password"') + '<div class="hint" style="margin:-8px 0 14px">Tối thiểu 6 ký tự, gồm cả chữ và số.</div><button class="btn" style="width:100%" type="submit">Đổi mật khẩu</button></form>'); },
    mount(root, { svc, app }) {
      const f = root.querySelector("#f"); f.onsubmit = (e) => { e.preventDefault(); UI.setErr(f.t, ""); UI.setErr(f.p, "");
        try { svc.resetPassword(f.t.value, f.p.value); app.save(); UI.toast("Đã đổi mật khẩu, vui lòng đăng nhập"); app.go("login"); }
        catch (x) { const el = x.code === "BAD_TOKEN" ? f.t : f.p; UI.setErr(el, x.message); el.focus(); } };
    }
  };

  /* ---------- Bảng điều khiển hành khách ---------- */
  const TABS = [["", "Tổng quan"], ["tickets", "Vé của tôi"], ["orders", "Lịch sử đặt vé"], ["payments", "Thanh toán"], ["profile", "Hồ sơ & cài đặt"]];
  App.pages.account = {
    title: (c) => (TABS.find((t) => t[0] === (c.parts[1] || "")) || TABS[0])[1],
    render(ctx) {
      const tab = ctx.parts[1] || "", { svc, user } = ctx, tk = svc.myTickets();
      const side = '<nav class="side" aria-label="Tài khoản">' + TABS.map(([k, t]) => '<a href="#/account' + (k ? "/" + k : "") + '"' + (k === tab ? ' aria-current="page"' : "") + ">" + t + "</a>").join("") + "<hr>" + (user.role === "admin" ? '<a href="#/admin">Quản trị hệ thống</a>' : "") + "</nav>";
      let body = "";
      if (tab === "") {
        const up = tk.filter((t) => t.status === "ACTIVE").sort((a, b) => a.travelDate - b.travelDate), spent = svc.myTransactions().filter((t) => t.status === "SUCCESS" || t.status === "REFUNDED").reduce((a, t) => a + t.amount, 0);
        body = '<h2>Xin chào, ' + esc(user.name) + '</h2><div class="grid g3"><div class="stat"><small>Vé đang hiệu lực</small><b>' + up.length + '</b></div><div class="stat"><small>Tổng số vé</small><b>' + tk.length + '</b></div><div class="stat"><small>Đã chi (sau hoàn tiền)</small><b>' + fmt(spent) + '</b></div></div><div class="card" style="margin-top:18px"><div class="row between"><h3 style="margin:0">Hành trình sắp tới</h3><a class="btn acc sm" href="#/booking">Mua vé mới</a></div><div class="stack" style="margin-top:14px">' + (up.length ? up.slice(0, 3).map((t) => TicketCard.html(t)).join("") : UI.empty("Chưa có hành trình nào sắp tới", "Mua vé để bắt đầu chuyến đi tiếp theo của bạn.", '<a class="btn" href="#/booking">Mua vé</a>')) + "</div></div>";
      } else if (tab === "tickets") body = '<h2>Vé của tôi</h2><div id="tt"></div>';
      else if (tab === "orders") body = '<h2>Lịch sử đặt vé</h2><div id="tt"></div>';
      else if (tab === "payments") body = '<h2>Lịch sử thanh toán</h2><p class="mut">Mọi giao dịch ở bản demo đều là mô phỏng.</p><div id="tt"></div>';
      else if (tab === "profile") body = '<h2>Hồ sơ & cài đặt</h2><div class="card"><h3>Thông tin cá nhân</h3><form id="pf" novalidate style="max-width:420px">' + field("n", "Họ tên", "text", 'value="' + esc(user.name) + '" maxlength="80"') + field("em", "Email", "email", 'value="' + esc(user.email) + '" disabled') + field("ph", "Số điện thoại", "tel", 'value="' + esc(user.phone) + '" placeholder="09xx xxx xxx" autocomplete="tel"') + '<button class="btn" type="submit">Lưu thay đổi</button></form></div><div class="card"><h3>Đổi mật khẩu</h3><form id="pw" novalidate style="max-width:420px">' + field("o", "Mật khẩu hiện tại", "password", 'autocomplete="current-password"') + field("n1", "Mật khẩu mới", "password", 'autocomplete="new-password"') + '<button class="btn" type="submit">Đổi mật khẩu</button></form></div><div class="card"><h3>Phiên đăng nhập</h3><p class="mut">Đăng xuất khỏi thiết bị này.</p><button class="btn danger" id="lo2">Đăng xuất</button></div>';
      else body = UI.empty("Không tìm thấy mục này", "", '<a class="btn" href="#/account">Về tổng quan</a>');
      return '<div class="pagehead"><div class="wrap"><h1>Tài khoản của tôi</h1><p>' + esc(user.email) + '</p></div></div><div class="wrap page"><div class="dash">' + side + "<div>" + body + "</div></div></div>";
    },
    mount(root, ctx) {
      const { svc, app } = ctx, tab = ctx.parts[1] || "", tt = root.querySelector("#tt");
      if (tab === "tickets") {
        const cancelFn = async (code) => { const t = svc.myTicket(code);
          if (!(await UI.confirmDialog({ title: "Hủy vé " + code + "?", body: "<p>" + (t.price ? "Số tiền " + fmt(t.price) + " được hoàn (mô phỏng)." : "Vé miễn phí.") + " Không thể hoàn tác.</p>", ok: "Hủy vé", cancel: "Giữ vé", danger: true }))) return;
          try { svc.cancel(code); app.save(); UI.toast("Đã hủy vé " + code); } catch (e) { UI.toast(e.message, "err"); } app.rerender(); };
        UI.dataTable(tt, { rows: svc.myTickets(), cols: [{ key: "code", label: "Mã vé", sort: true, render: (r) => '<a href="#/ticket/' + r.code + '"><b class="num">' + r.code + "</b></a>" }, { label: "Hành trình", value: (r) => r.from + " → " + r.to, render: (r) => esc(r.from) + " → " + esc(r.to) }, { key: "travelDate", label: "Ngày đi", sort: true, render: (r) => UI.fmtDate(r.travelDate) }, { label: "Loại", value: (r) => (r.type === "DAY" ? "Vé ngày" : "Vé lượt") }, { key: "price", label: "Giá", sort: true, render: (r) => fmt(r.price), cls: "num" }, { key: "status", label: "Trạng thái", render: (r) => UI.badge(r.status) }, { label: "", noCsv: true, render: (r) => '<a class="btn ghost sm" href="#/ticket/' + r.code + '">Xem</a> ' + (r.status === "ACTIVE" ? '<button class="btn danger sm" data-act="cancel" data-id="' + r.code + '">Hủy</button>' : "") }],
          search: ["code", "from", "to", "passengerName"], filters: [{ label: "Trạng thái", get: (r) => r.status, options: Object.entries(UI.LABELS).slice(0, 4) }], pageSize: 8, empty: "Bạn chưa có vé nào.", actions: (a, id) => a === "cancel" && cancelFn(id) });
      } else if (tab === "orders") {
        UI.dataTable(tt, { rows: svc.myOrders(), cols: [{ key: "id", label: "Đơn", sort: true, render: (r) => "#" + r.id }, { key: "createdAt", label: "Ngày đặt", sort: true, render: (r) => UI.fmtDateTime(r.createdAt) }, { key: "ticketCount", label: "Số vé", sort: true, cls: "num" }, { key: "total", label: "Tổng tiền", sort: true, cls: "num", render: (r) => fmt(r.total) }, { key: "bookingStatus", label: "Đặt vé", render: (r) => UI.badge(r.bookingStatus) }, { key: "paymentStatus", label: "Thanh toán", render: (r) => UI.badge(r.paymentStatus) }, { key: "ref", label: "Mã giao dịch" }],
          search: ["ref", (r) => "#" + r.id], pageSize: 8, empty: "Chưa có đơn hàng nào." });
      } else if (tab === "payments") {
        UI.dataTable(tt, { rows: svc.myTransactions(), cols: [{ key: "ref", label: "Mã giao dịch", sort: true }, { key: "createdAt", label: "Thời gian", sort: true, render: (r) => UI.fmtDateTime(r.createdAt) }, { key: "amount", label: "Số tiền", sort: true, cls: "num", render: (r) => fmt(r.amount) }, { label: "Phương thức", value: (r) => C.PAY_METHODS[r.method] || r.method }, { key: "status", label: "Trạng thái", render: (r) => UI.badge(r.status) }, { key: "note", label: "Ghi chú" }],
          search: ["ref", "note"], filters: [{ label: "Trạng thái", get: (r) => r.status, options: [["SUCCESS", "Thành công"], ["FAILED", "Thất bại"], ["REFUNDED", "Hoàn tiền"], ["FREE", "Miễn phí"]] }], pageSize: 8, empty: "Chưa có giao dịch nào.", csv: "giao-dich.csv" });
      } else if (tab === "profile") {
        const pf = root.querySelector("#pf"), pw = root.querySelector("#pw");
        pf.onsubmit = (e) => { e.preventDefault(); UI.setErr(pf.n, ""); UI.setErr(pf.ph, ""); try { svc.updateProfile({ name: pf.n.value, phone: pf.ph.value }); app.save(); UI.toast("Đã lưu thông tin"); app.rerender(); } catch (x) { const el = x.code === "BAD_PHONE" ? pf.ph : pf.n; UI.setErr(el, x.message); el.focus(); } };
        pw.onsubmit = (e) => { e.preventDefault(); UI.setErr(pw.o, ""); UI.setErr(pw.n1, ""); try { svc.changePassword(pw.o.value, pw.n1.value); app.save(); pw.reset(); UI.toast("Đã đổi mật khẩu"); } catch (x) { const el = x.code === "BAD_LOGIN" ? pw.o : pw.n1; UI.setErr(el, x.message); el.focus(); } };
        root.querySelector("#lo2").onclick = () => { svc.logout(); app.setSession(); app.draft = null; UI.toast("Đã đăng xuất"); app.go(""); app.rerender(); };
      }
    }
  };
})();
