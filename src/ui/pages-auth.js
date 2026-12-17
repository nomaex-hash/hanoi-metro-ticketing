/* Xác thực: đăng nhập, đăng ký, xác minh OTP, quên/đặt lại mật khẩu, hộp thư dev (chỉ chế độ phát triển) */
(function () {
  const { esc } = UI, C = MetroCore;
  const field = (id, label, type, extra = "", hint = "") => '<div class="field"><label for="' + id + '">' + label + '</label><input class="input" id="' + id + '" type="' + type + '" ' + extra + ">" + (hint ? '<div class="hint">' + hint + "</div>" : "") + "</div>";
  const authShell = (title, sub, body, cls = "") => '<div class="wrap page"><div class="auth ' + cls + '"><div class="card"><h1 style="font-size:1.6rem">' + title + '</h1><p class="mut">' + sub + "</p>" + body + "</div></div></div>";
  const nextUrl = (q) => { try { const n = decodeURIComponent(q.next || ""); return n && !/^(login|register|verify|forgot|reset)/.test(n) ? n : ""; } catch (e) { return ""; } };
  const nq = (q) => (q.next ? "?next=" + encodeURIComponent(q.next) : "");
  function formErr(form, text) { let b = form.querySelector(".form-err"); if (!b) { b = document.createElement("div"); b.className = "form-err"; b.setAttribute("aria-live", "polite"); form.appendChild(b); } b.innerHTML = text ? UI.alertBox("err", text) : ""; }
  const fmtWait = (s) => (s >= 60 ? Math.ceil(s / 60) + " phút" : s + " giây");

  /* Danh sách yêu cầu mật khẩu + thanh độ mạnh, cập nhật theo chính sách đang cấu hình */
  function pwMeter(root, input, policy) {
    const rules = C.passwordRules(policy), box = root.querySelector("[data-pwhelp]");
    const upd = () => {
      const v = input.value, ok = rules.map((r) => r.test(v)), n = ok.filter(Boolean).length + (v.length >= 12 ? 1 : 0), lvl = !v ? 0 : n <= 2 ? 1 : n < rules.length + 1 ? 2 : 3;
      box.innerHTML = '<div class="meter" aria-hidden="true"><i class="l' + lvl + '"></i></div><div class="hint">Độ mạnh: <b>' + ["—", "Yếu", "Trung bình", "Mạnh"][lvl] + '</b></div><ul class="rules">' + rules.map((r, i) => '<li class="' + (ok[i] ? "ok" : "") + '">' + (ok[i] ? "✓ " : "○ ") + r.label + "</li>").join("") + "</ul>";
    };
    input.addEventListener("input", upd); upd();
  }
  Parts.pwMeter = pwMeter;

  /* ---------- Đăng nhập ---------- */
  App.pages.login = {
    title: "Đăng nhập",
    render({ query, svc }) {
      if (svc.session) return '<div class="wrap page">' + UI.alertBox("info", "Bạn đã đăng nhập.") + '<a class="btn" href="#/account">Vào tài khoản</a></div>';
      return authShell("Đăng nhập", query.next ? "Đăng nhập để tiếp tục." : "Chào mừng bạn quay lại.", '<form id="f" novalidate>' + field("e", "Tên đăng nhập, email hoặc số điện thoại", "text", 'autocomplete="username" autocapitalize="none"') + field("p", "Mật khẩu", "password", 'autocomplete="current-password"') +
        '<div class="row between" style="margin-bottom:14px"><label style="display:flex;gap:8px;align-items:center;font-size:.9rem"><input type="checkbox" id="rm"> Ghi nhớ đăng nhập</label><a href="#/forgot' + nq(query) + '">Quên mật khẩu?</a></div><button class="btn" style="width:100%" type="submit">Đăng nhập</button></form><p style="margin-top:16px">Chưa có tài khoản? <a href="#/register' + nq(query) + '">Đăng ký</a></p>');
    },
    mount(root, { app, svc, query }) {
      const f = root.querySelector("#f"); if (!f) return;
      f.onsubmit = (e) => { e.preventDefault(); const em = f.e, pw = f.p; UI.setErr(em, ""); UI.setErr(pw, ""); formErr(f, "");
        if (!em.value.trim()) return UI.setErr(em, "Vui lòng nhập tên đăng nhập, email hoặc số điện thoại"), em.focus(); if (!pw.value) return UI.setErr(pw, "Vui lòng nhập mật khẩu"), pw.focus();
        try { const u = svc.login(em.value, pw.value, { remember: f.rm.checked }); app.save(); app.setSession(); UI.toast("Xin chào, " + u.name); app.go(nextUrl(query) || (u.role === "admin" ? "admin" : "account")); }
        catch (x) {
          app.save();
          if (x.code === "NOT_VERIFIED") { try { const r = svc.requestVerification(x.userId, "email"); app.save(); UI.toast("Tài khoản chưa xác minh, chúng tôi đã gửi mã xác minh"); app.go("verify/" + r.otpId + "?p=register" + (query.next ? "&next=" + encodeURIComponent(query.next) : "")); } catch (y) { formErr(f, y.code === "OTP_COOLDOWN" ? "Tài khoản chưa xác minh. Vui lòng đợi " + fmtWait(y.retryAfter) + " rồi thử lại." : y.message); } return; }
          formErr(f, x.code === "ACCOUNT_LOCKED" ? x.message + (x.retryAfter ? " (thử lại sau " + fmtWait(x.retryAfter) + ")" : "") : x.message);
        } };
    }
  };

  /* ---------- Đăng ký ---------- */
  App.pages.register = {
    title: "Đăng ký",
    render({ query, svc }) {
      if (svc.session) return '<div class="wrap page">' + UI.alertBox("info", "Bạn đã đăng nhập.") + '<a class="btn" href="#/account">Vào tài khoản</a></div>';
      return authShell("Tạo tài khoản", "Đăng ký để mua vé, thanh toán trực tuyến và quản lý vé điện tử.", '<form id="f" novalidate>' + field("n", "Họ và tên", "text", 'autocomplete="name" maxlength="80"') +
        field("u", "Tên đăng nhập", "text", 'autocomplete="username" autocapitalize="none" maxlength="20" placeholder="vd: nguyen.van.an" aria-describedby="uh"', "3–20 ký tự: chữ thường không dấu, số, dấu . hoặc _. Ví dụ: <b>nguyenvanan</b>, <b>an.nguyen92</b>, <b>tran_thi_b</b>") + '<div class="hint" id="uh" aria-live="polite" style="margin:-8px 0 12px"></div>' +
        field("e", "Email", "email", 'autocomplete="email" inputmode="email"') + field("ph", "Số điện thoại", "tel", 'autocomplete="tel" inputmode="tel" placeholder="09xx xxx xxx"') +
        field("p", "Mật khẩu", "password", 'autocomplete="new-password"') + '<div data-pwhelp style="margin:-8px 0 14px"></div>' + field("p2", "Nhập lại mật khẩu", "password", 'autocomplete="new-password"') +
        '<fieldset class="seg" style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Nhận mã xác minh qua</legend><label class="opt"><input type="radio" name="ch" value="email" checked><span><b>Email</b></span></label><label class="opt"><input type="radio" name="ch" value="sms"><span><b>Tin nhắn SMS</b></span></label></fieldset>' +
        '<label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:6px"><input type="checkbox" id="tm" style="margin-top:5px"> Tôi đồng ý với <a href="#/terms" target="_blank" rel="noopener">Điều khoản sử dụng</a> và <a href="#/privacy" target="_blank" rel="noopener">Chính sách bảo mật</a></label><div class="field" id="tmf"></div>' +
        '<button class="btn" style="width:100%" type="submit">Tạo tài khoản</button></form><p style="margin-top:16px">Đã có tài khoản? <a href="#/login' + nq(query) + '">Đăng nhập</a></p>', "wide");
    },
    mount(root, { app, svc, query }) {
      const f = root.querySelector("#f"); if (!f) return;
      pwMeter(root, f.p, svc.policy());
      let t; f.u.oninput = () => { clearTimeout(t); const h = root.querySelector("#uh"), v = f.u.value.trim().toLowerCase(); UI.setErr(f.u, ""); if (!v) { h.textContent = ""; return; }
        t = setTimeout(() => { if (!C.validateUsername(v)) { h.className = "hint bad"; h.textContent = "✗ Chưa hợp lệ – chỉ dùng chữ thường không dấu, số, . hoặc _ (ví dụ: son.123)"; } else if (svc.usernameAvailable(v)) { h.className = "hint good"; h.textContent = "✓ Có thể sử dụng"; } else { h.className = "hint bad"; h.textContent = "✗ Tên đăng nhập đã được sử dụng"; } }, 250); };
      f.onsubmit = (e) => { e.preventDefault(); [f.n, f.u, f.e, f.ph, f.p, f.p2].forEach((i) => UI.setErr(i, "")); root.querySelector("#tmf").innerHTML = ""; formErr(f, "");
        const data = { name: f.n.value, username: f.u.value, email: f.e.value, phone: f.ph.value, password: f.p.value, confirm: f.p2.value, acceptTerms: f.tm.checked, channel: f.ch.value };
        try { const r = svc.signUp(data); app.save(); UI.toast("Đã gửi mã xác minh"); app.go("verify/" + r.otp.otpId + "?p=register" + (query.next ? "&next=" + encodeURIComponent(query.next) : "")); }
        catch (x) { app.save();
          if (x.fields) { const map = { name: f.n, username: f.u, email: f.e, phone: f.ph, password: f.p, confirm: f.p2 }; let first = null; for (const [k, m] of Object.entries(x.fields)) { if (k === "terms") root.querySelector("#tmf").innerHTML = '<div class="err-msg" role="alert">' + esc(m) + "</div>"; else if (map[k]) { UI.setErr(map[k], m); first = first || map[k]; } } if (first) first.focus(); }
          else formErr(f, x.code === "OTP_RATE_LIMIT" || x.code === "OTP_COOLDOWN" ? x.message + (x.retryAfter ? " (" + fmtWait(x.retryAfter) + ")" : "") : x.message); } };
    }
  };

  /* ---------- Xác minh OTP (đăng ký hoặc đặt lại mật khẩu) ---------- */
  App.pages.verify = {
    title: "Xác minh mã OTP",
    render({ parts, query, svc }) {
      const info = svc.otpInfo(Number(parts[1]));
      if (!info) return '<div class="wrap page">' + UI.empty("Phiên xác minh không còn hiệu lực", "Vui lòng thực hiện lại.", '<a class="btn" href="#/' + (query.p === "reset" ? "forgot" : "login") + '">Quay lại</a>') + "</div>";
      const reg = info.purpose === "register";
      return authShell("Xác minh mã OTP", "Chúng tôi đã gửi mã gồm 6 chữ số " + (info.channel === "sms" ? "qua tin nhắn SMS tới" : "qua email tới") + " <b>" + esc(info.to) + "</b>.",
        '<form id="f" novalidate><div class="otp" role="group" aria-label="Mã xác minh 6 chữ số">' + [0, 1, 2, 3, 4, 5].map((i) => '<input class="input" inputmode="numeric" autocomplete="' + (i ? "off" : "one-time-code") + '" maxlength="1" pattern="[0-9]" aria-label="Chữ số ' + (i + 1) + '" data-o="' + i + '">').join("") + '</div><div id="otperr" aria-live="polite"></div>' +
        '<p class="mut" id="cd" style="margin:10px 0"></p><button class="btn" style="width:100%" type="submit">Xác minh</button></form>' +
        '<div class="row between" style="margin-top:14px;flex-wrap:wrap"><button class="btn ghost sm" id="rs" disabled>Gửi lại mã</button>' + (reg ? '<button class="btn ghost sm" id="ch">Đổi email / số điện thoại</button>' : "") + "</div>" +
        (App.devMode ? '<div id="sim"></div>' : '<p class="hint" style="margin-top:14px">Không nhận được mã? Kiểm tra thư mục spam hoặc bấm "Gửi lại mã".</p>') + '<div id="chbox"></div>');
    },
    mount(root, { app, svc, parts, query }) {
      const f = root.querySelector("#f"); if (!f) return; let id = Number(parts[1]), timer;
      const boxes = [...root.querySelectorAll("[data-o]")], err = root.querySelector("#otperr"), cd = root.querySelector("#cd"), rs = root.querySelector("#rs");
      const code = () => boxes.map((b) => b.value).join("");
      function tick() { const i = svc.otpInfo(id); if (!i) { cd.textContent = ""; return; } const now = Date.now(), left = Math.max(0, Math.ceil((i.expiresAt - now) / 1000)), w = Math.max(0, Math.ceil((i.resendAt - now) / 1000));
        cd.innerHTML = left ? "Mã có hiệu lực trong <b>" + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + "</b>" : '<span class="bad">Mã đã hết hạn. Vui lòng gửi lại mã.</span>'; rs.disabled = w > 0; rs.textContent = w > 0 ? "Gửi lại mã (" + w + "s)" : "Gửi lại mã"; }
      timer = setInterval(tick, 1000); App.onLeave(() => clearInterval(timer)); tick();
      boxes.forEach((b, i) => {
        b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(-1); err.innerHTML = ""; if (b.value && boxes[i + 1]) boxes[i + 1].focus(); if (code().length === 6) f.requestSubmit(); });
        b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && boxes[i - 1]) { boxes[i - 1].focus(); boxes[i - 1].value = ""; } if (e.key === "ArrowLeft" && boxes[i - 1]) boxes[i - 1].focus(); if (e.key === "ArrowRight" && boxes[i + 1]) boxes[i + 1].focus(); });
        b.addEventListener("paste", (e) => { const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6); if (!d) return; e.preventDefault(); d.split("").forEach((c, k) => { boxes[k].value = c; }); (boxes[Math.min(d.length, 5)]).focus(); err.innerHTML = ""; if (d.length === 6) f.requestSubmit(); });
      });
      /* Chế độ mô phỏng: không có dịch vụ gửi thật nên hiển thị "tin nhắn" chứa mã để người dùng nhập vào */
      function showSim() { const s = root.querySelector("#sim"); if (!s) return; let m = null; try { m = JSON.parse(localStorage.getItem(App.outboxKey) || "[]").find((x) => x.otpId === id); } catch (e) {}
        s.innerHTML = m ? '<div class="sim-msg" role="status"><div class="mut">' + (m.channel === "sms" ? "Tin nhắn SMS" : "Email") + " → " + esc(m.to) + '</div><div>Mã xác minh Hanoi Metro của bạn là <b class="tk-code" style="font-size:1.3rem">' + esc(m.code) + '</b></div><button type="button" class="btn sm" id="fill">Tự động điền mã</button></div>' : "";
        const fl = s.querySelector("#fill"); if (fl) fl.onclick = () => { m.code.split("").forEach((c, k) => { boxes[k].value = c; }); f.requestSubmit(); }; }
      showSim();
      boxes[0].focus();
      f.onsubmit = (e) => { e.preventDefault(); const c = code(); if (c.length < 6) { err.innerHTML = UI.alertBox("err", "Vui lòng nhập đủ 6 chữ số."); return; }
        try {
          if (svc.otpInfo(id).purpose === "register") { const u = svc.confirmSignUp(id, c); app.save(); app.setSession(); UI.toast("Xác minh thành công. Xin chào, " + u.name); app.go(nextUrl(query) || "account"); }
          else { const r = svc.verifyResetOtp(id, c); app.save(); App.resetToken = r.resetToken; app.go("reset" + nq(query)); }
        } catch (x) { app.save(); err.innerHTML = UI.alertBox("err", x.message); if (x.code === "OTP_WRONG") { boxes.forEach((b) => (b.value = "")); boxes[0].focus(); } if (x.code === "OTP_INVALID") rs.disabled = true; } };
      rs.onclick = () => { try { const r = svc.resendOtp(id); app.save(); boxes.forEach((b) => (b.value = "")); boxes[0].focus(); err.innerHTML = UI.alertBox("ok", "Đã gửi lại mã mới tới " + r.to + "."); tick(); showSim(); } catch (x) { err.innerHTML = UI.alertBox("err", x.message + (x.retryAfter ? " (" + fmtWait(x.retryAfter) + ")" : "")); } };
      const ch = root.querySelector("#ch");
      if (ch) ch.onclick = () => { const bx = root.querySelector("#chbox"); bx.innerHTML = '<form id="cf" class="card" style="margin-top:14px" novalidate><div class="seg"><label class="opt"><input type="radio" name="cc" value="email" checked><span><b>Email</b></span></label><label class="opt"><input type="radio" name="cc" value="sms"><span><b>SMS</b></span></label></div>' + field("cd2", "Email hoặc số điện thoại mới", "text", 'autocomplete="off"') + '<button class="btn sm" type="submit">Gửi mã tới nơi nhận mới</button></form>';
        bx.querySelector("#cf").onsubmit = (e) => { e.preventDefault(); const fm = e.target; UI.setErr(fm.cd2, ""); try { const r = svc.changeVerifyDestination(id, fm.cc.value, fm.cd2.value); app.save(); app.go("verify/" + r.otpId + "?p=register" + (query.next ? "&next=" + encodeURIComponent(query.next) : "")); app.rerender(); } catch (x) { app.save(); UI.setErr(fm.cd2, x.message); } }; };
    }
  };

  /* ---------- Quên & đặt lại mật khẩu ---------- */
  App.pages.forgot = {
    title: "Quên mật khẩu",
    render({ query }) { return authShell("Quên mật khẩu", "Nhập email, tên đăng nhập hoặc số điện thoại đã đăng ký để nhận mã xác minh.", '<form id="f" novalidate>' + field("e", "Email, tên đăng nhập hoặc số điện thoại", "text", 'autocomplete="username" autocapitalize="none"') +
      '<fieldset class="seg" style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Nhận mã qua</legend><label class="opt"><input type="radio" name="ch" value="email" checked><span><b>Email</b></span></label><label class="opt"><input type="radio" name="ch" value="sms"><span><b>SMS</b></span></label></fieldset><button class="btn" style="width:100%" type="submit">Gửi mã xác minh</button></form><p style="margin-top:16px"><a href="#/login' + nq(query) + '">‹ Quay lại đăng nhập</a></p>'); },
    mount(root, { svc, app, query }) {
      const f = root.querySelector("#f"); f.onsubmit = (e) => { e.preventDefault(); UI.setErr(f.e, "");
        try { const r = svc.requestPasswordReset(f.e.value, f.ch.value); app.save(); UI.toast("Nếu tài khoản tồn tại, mã xác minh đã được gửi"); app.go("verify/" + r.otpId + "?p=reset" + (query.next ? "&next=" + encodeURIComponent(query.next) : "")); }
        catch (x) { app.save(); UI.setErr(f.e, x.message + (x.retryAfter ? " (" + fmtWait(x.retryAfter) + ")" : "")); f.e.focus(); } };
    }
  };
  App.pages.reset = {
    title: "Đặt lại mật khẩu",
    render({ svc }) {
      if (!App.resetToken) return '<div class="wrap page">' + UI.empty("Phiên đặt lại mật khẩu đã hết hạn", "Vui lòng yêu cầu mã xác minh mới.", '<a class="btn" href="#/forgot">Quên mật khẩu</a>') + "</div>";
      return authShell("Đặt mật khẩu mới", "Nhập mật khẩu mới cho tài khoản của bạn.", '<form id="f" novalidate>' + field("p", "Mật khẩu mới", "password", 'autocomplete="new-password"') + '<div data-pwhelp style="margin:-8px 0 14px"></div>' + field("p2", "Nhập lại mật khẩu mới", "password", 'autocomplete="new-password"') + '<button class="btn" style="width:100%" type="submit">Đổi mật khẩu</button></form>');
    },
    mount(root, { svc, app, query }) {
      const f = root.querySelector("#f"); if (!f) return; pwMeter(root, f.p, svc.policy());
      f.onsubmit = (e) => { e.preventDefault(); UI.setErr(f.p, ""); UI.setErr(f.p2, ""); if (f.p.value !== f.p2.value) return UI.setErr(f.p2, "Mật khẩu nhập lại không khớp"), f.p2.focus();
        try { svc.resetPasswordWithToken(App.resetToken, f.p.value); App.resetToken = null; app.save(); UI.toast("Đã đổi mật khẩu, vui lòng đăng nhập"); app.go("login" + nq(query)); }
        catch (x) { UI.setErr(f.p, x.message); f.p.focus(); } };
    }
  };

  /* ---------- Hộp thư dev: thay thế dịch vụ gửi email/SMS khi phát triển. Không có trên môi trường thật. ---------- */
  App.pages.dev = {
    title: "Hộp thư dev",
    render({ parts }) {
      if (!App.devMode) return '<div class="wrap page">' + UI.empty("Không khả dụng", "Hộp thư dev chỉ bật ở chế độ phát triển.", '<a class="btn" href="#/">Về trang chủ</a>') + "</div>";
      let list = []; try { list = JSON.parse(localStorage.getItem(App.outboxKey) || "[]"); } catch (e) {}
      return '<div class="pagehead"><div class="wrap"><h1>Hộp thư dev</h1><p>Mô phỏng email/SMS gửi mã OTP. Chỉ hiển thị khi chạy cục bộ hoặc có ?dev=1; khi tích hợp dịch vụ gửi thật hãy bỏ trang này.</p></div></div><div class="wrap page">' +
        (list.length ? '<div class="row" style="margin-bottom:10px"><button class="btn danger sm" id="clr">Xóa hộp thư</button></div>' + '<div class="stack">' + list.map((m) => '<div class="card"><div class="row between"><b>' + (m.channel === "sms" ? "SMS" : "Email") + " → " + esc(m.to) + '</b><span class="mut">' + UI.fmtDateTime(m.at) + '</span></div><p style="margin:8px 0 0">' + (m.purpose === "reset" ? "Mã đặt lại mật khẩu Hanoi Metro của bạn là" : "Mã xác minh tài khoản Hanoi Metro của bạn là") + ' <b class="tk-code" style="font-size:1.3rem">' + esc(m.code) + "</b>. Mã có hiệu lực 5 phút, không chia sẻ cho bất kỳ ai.</p></div>").join("") + "</div>" : UI.empty("Hộp thư trống", "Các mã OTP được gửi sẽ xuất hiện ở đây.", "")) + "</div>";
    },
    mount(root) { const c = root.querySelector("#clr"); if (c) c.onclick = () => { localStorage.removeItem(App.outboxKey); App.rerender(); }; }
  };
})();
