/* Thanh toán: chọn phương thức, màn hình riêng của từng cổng (mô phỏng, tách khỏi nghiệp vụ đặt vé) và các trang kết quả */
(function () {
  const { esc, fmt } = UI, C = MetroCore, M = C.Pay, { TicketCard } = Parts;
  const TERMINAL = ["SUCCESS", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED"];
  const TEST_NOTE = "";
  const mm = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const chip = (k) => { const m = M.METHODS[k]; return '<span class="pchip" style="--c:' + m.color + '">' + esc(m.short) + "</span>"; };
  const copy = (txt) => { try { navigator.clipboard.writeText(txt); } catch (e) { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (x) {} t.remove(); } UI.toast("Đã sao chép"); };
  const row = (l, v, c) => '<div class="sum-row"><span>' + l + "</span><b" + (c ? ' data-copy="' + esc(c) + '"' : "") + ">" + v + "</b>" + (c ? '<button class="btn ghost sm" data-copy-btn="' + esc(c) + '" aria-label="Sao chép ' + esc(l) + '">Sao chép</button>' : "") + "</div>";
  const orderBox = (o) => '<aside class="aside"><div class="card"><h3>Đơn đặt chỗ</h3><div class="sum-row"><span>Mã đặt chỗ</span><b>' + esc(o.bookRef) + '</b></div><div class="sum-row"><span>Hành trình</span><b>' + esc(o.from) + " → " + esc(o.to) + (o.returnDate ? " ⇄" : "") + '</b></div><div class="sum-row"><span>Ngày đi</span><b>' + UI.fmtDate(o.travelDate) + '</b></div><div class="sum-row"><span>Số vé</span><b>' + o.ticketCount + '</b></div><div class="sum-row sum-total"><span>Cần thanh toán</span><span class="num">' + fmt(o.total) + "</span></div></div></aside>";

  App.pages.pay = {
    title: "Thanh toán",
    render() { return '<div class="pagehead"><div class="wrap"><h1>Thanh toán</h1></div></div><div class="wrap page"><div id="pp"></div></div>'; },
    mount(root, ctx) {
      const { svc, app, parts } = ctx, oid = Number(parts[1]), pid = parts[2] ? Number(parts[2]) : null, box = root.querySelector("#pp");
      let scenario = "success", timer = null, busy = false;
      const stop = () => { if (timer) { clearInterval(timer); timer = null; } }; app.onLeave(stop);
      const act = (action, data, after) => { if (busy) return; busy = true;
        try { const v = svc.payAction(pid, action, data || {}); app.save(); if (v.error) UI.toast(v.error, "err"); if (after) after(v); } catch (e) { app.save(); UI.toast(e.message, "err"); } busy = false; paint(); };
      const countdown = (until, onEnd) => { stop(); const el = box.querySelector("[data-cd]"); if (!el) return; const t = () => { const s = Math.max(0, Math.ceil((until - Date.now()) / 1000)); el.textContent = mm(s); if (s <= 0) { stop(); onEnd(); } }; t(); timer = setInterval(t, 1000); };
      const steps = (n) => Parts.stepper(n);

      function select(o) {
        const cfg = svc.payConfig(), methods = svc.availableMethods(oid), ap = o.activePayment;
        box.innerHTML = steps(4) + '<div class="layout"><div><div class="card step-body"><div class="row between"><h2 style="margin:0">Chọn phương thức thanh toán</h2><span class="badge PENDING">Còn lại <span data-cd class="num"></span></span></div>' + TEST_NOTE +
          (ap ? '<div class="alert warn" style="margin-top:12px"><div>Bạn đang có một giao dịch chưa hoàn tất (' + esc(ap.methodName) + '). <a href="#/pay/' + o.id + "/" + ap.id + '"><b>Tiếp tục giao dịch đó</b></a> hoặc chọn phương thức khác bên dưới.</div></div>' : "") +
          '<div class="pm-grid" role="radiogroup" aria-label="Phương thức thanh toán" style="margin-top:14px">' + methods.map((m) => '<button type="button" class="pm" data-m="' + m.id + '">' + chip(m.id) + "<span><b>" + esc(m.name) + "</b><small>" + esc(m.desc) + "</small></span></button>").join("") + "</div>" +
          (cfg.sandbox ? '<div class="sandbox"><label for="sc"><b>Công cụ kiểm thử</b> – kịch bản thanh toán mô phỏng</label><select class="input" id="sc">' + Object.entries(M.SCENARIOS).map(([k, l]) => '<option value="' + k + '"' + (k === scenario ? " selected" : "") + ">" + esc(l) + "</option>").join("") + '</select><div class="hint">Chọn kết quả bạn muốn mô phỏng để thử các luồng thành công, thất bại, chờ xử lý, hết hạn, hủy hoặc lỗi xác thực.</div></div>' : "") +
          '<div class="row between no-print" style="margin-top:18px"><button class="btn ghost" id="cb">Hủy đơn</button><span class="mut">Chọn một phương thức để tiếp tục</span></div></div></div>' + orderBox(o) + "</div>";
        countdown(o.expiresAt, () => { app.rerender(); });
        const sc = box.querySelector("#sc"); if (sc) sc.onchange = () => { scenario = sc.value; };
        box.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { try { const p = svc.startPayment(oid, b.dataset.m, { scenario }); app.save(); app.go("pay/" + oid + "/" + p.id); } catch (e) { app.save(); UI.toast(e.message, "err"); app.rerender(); } });
        box.querySelector("#cb").onclick = async () => { if (!(await UI.confirmDialog({ title: "Hủy đơn đặt chỗ?", body: "<p>Đơn chưa thanh toán sẽ bị hủy.</p>", ok: "Hủy đơn", cancel: "Giữ đơn", danger: true }))) return; try { svc.cancelBooking(oid); app.save(); app.go("order/" + oid); } catch (e) { UI.toast(e.message, "err"); } };
      }

      /* ---- Màn hình từng cổng ---- */
      function qrScreen(o, p) {
        const m = M.METHODS[p.method], bank = p.method === "BANK_QR", cfg = svc.payConfig().qrBank;
        const info = bank ? row("Ngân hàng", esc(cfg.bank)) + row("Số tài khoản", esc(cfg.accountNo), cfg.accountNo) + row("Chủ tài khoản", esc(cfg.accountName)) + row("Số tiền", fmt(p.amount), String(p.amount)) + row("Nội dung chuyển khoản", esc(p.ref), p.ref) : row("Ví", esc(m.name)) + row("Số tiền", fmt(p.amount), String(p.amount)) + row("Mã giao dịch", esc(p.ref), p.ref);
        const waiting = p.step === "verifying";
        return '<h2 style="margin:0 0 4px">' + chip(p.method) + " " + esc(m.name) + "</h2>" + TEST_NOTE + '<div class="qrpay"><div class="qrbox" role="img" aria-label="Mã QR thanh toán ' + esc(p.ref) + '">' + MetroQR.svg(p.qrPayload, { px: 5, margin: 2 }) + "</div><div>" + (bank ? "<p>Mở ứng dụng ngân hàng, quét mã QR hoặc chuyển khoản đúng số tiền và nội dung bên dưới.</p>" : "<p>Mở ứng dụng " + esc(m.name) + ", chọn quét mã QR để thanh toán.</p>") + info + '<div class="row" style="margin-top:10px">Mã hết hạn sau <b data-cd class="num"></b></div></div></div>' +
          (waiting ? '<div class="alert info" aria-live="polite" style="margin-top:14px"><div><span class="spin" aria-hidden="true"></span> Đang kiểm tra giao dịch… Vui lòng không đóng trang.</div></div>' : '<div class="row no-print" style="margin-top:16px"><button class="btn acc" data-a="confirm">' + (bank ? "Tôi đã chuyển khoản" : "Tôi đã thanh toán") + '</button><button class="btn ghost" data-a="cancel">Hủy giao dịch</button><a class="btn ghost" href="#/pay/' + o.id + '">Đổi phương thức</a></div>');
      }
      function laterScreen(o, p) {
        return '<h2 style="margin:0 0 4px">' + chip(p.method) + " Thanh toán sau</h2>" + UI.alertBox("ok", "Chỗ của bạn đã được giữ. Vé sẽ được phát hành sau khi bạn thanh toán.") + '<div class="sum-row"><span>Hạn thanh toán</span><b>' + UI.fmtDateTime(p.expiresAt) + '</b></div><div class="sum-row"><span>Còn lại</span><b data-cd class="num"></b></div><div class="sum-row"><span>Số tiền</span><b>' + fmt(p.amount) + '</b></div><p class="mut">Quá hạn đơn sẽ tự động hết hiệu lực và không có vé nào được phát hành.</p><div class="row no-print"><a class="btn acc" href="#/pay/' + o.id + '">Thanh toán ngay bằng phương thức khác</a><button class="btn ghost" data-a="cancel">Hủy giữ chỗ</button><a class="btn ghost" href="#/account/bookings">Xem đặt chỗ của tôi</a></div>';
      }
      function cardScreen(o, p) {
        const napas = p.method === "NAPAS", banks = svc.payConfig().banks;
        if (p.step === "card") return '<h2 style="margin:0 0 4px">' + chip(p.method) + " " + esc(M.METHODS[p.method].name) + "</h2>" + TEST_NOTE + '<form id="cf" novalidate style="max-width:460px;margin-top:12px">' + (napas ? '<div class="field"><label for="bk">Ngân hàng phát hành</label><select class="input" id="bk">' + banks.map((b) => '<option value="' + b.code + '">' + esc(b.name) + "</option>").join("") + "</select></div>" : "") +
          '<div class="field"><label for="cn">Số thẻ</label><div class="cardin"><input class="input" id="cn" inputmode="numeric" autocomplete="off" maxlength="23" placeholder="0000 0000 0000 0000"><span id="brand" class="mut"></span></div></div><div class="field"><label for="ch">Tên in trên thẻ</label><input class="input" id="ch" autocomplete="off" style="text-transform:uppercase"></div><div class="grid g2"><div class="field"><label for="ex">Ngày hết hạn (MM/YY)</label><input class="input" id="ex" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="MM/YY"></div><div class="field"><label for="cv">Mã bảo mật (CVV)</label><input class="input" id="cv" type="password" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="•••"><div class="hint">CVV chỉ để kiểm tra định dạng, không được lưu hay gửi đi.</div></div></div><div id="cerr" aria-live="polite"></div>' +
          '<div class="row"><button class="btn acc" type="submit">Thanh toán ' + fmt(p.amount) + '</button><button class="btn ghost" type="button" data-a="cancel">Hủy</button></div></form><details class="faq" style="margin-top:14px"><summary>Thẻ thử nghiệm được chấp nhận</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Số thẻ</th><th>Loại</th><th>Kết quả</th></tr></thead><tbody>' +
          Object.entries(M.TEST_CARDS).filter(([, t]) => (napas ? t.type === "napas" : t.type !== "napas")).map(([n, t]) => "<tr><td class=\"num\">" + M.formatCard(n) + "</td><td>" + esc(t.note.split(" – ")[0]) + "</td><td>" + esc({ ok: "Thành công", insufficient: "Không đủ số dư", locked: "Thẻ bị khóa", declined: "Bị từ chối" }[t.result] || t.result) + "</td></tr>").join("") + "</tbody></table></div><p class=\"hint\">Ngày hết hạn: bất kỳ tháng/năm trong tương lai · CVV: 3–4 chữ số bất kỳ.</p></details>";
        if (p.step === "3ds") return "<h2 style=\"margin:0 0 4px\">Xác thực 3-D Secure</h2>" + TEST_NOTE + '<div class="card" style="margin:14px 0"><p><b>Ngân hàng phát hành (mô phỏng)</b> yêu cầu xác nhận giao dịch ' + fmt(p.amount) + " bằng thẻ " + esc((p.brand || "").toUpperCase()) + " •••• " + esc(p.last4 || "") + '.</p><div class="row"><button class="btn acc" data-a="3ds" data-approve="1">Xác nhận thanh toán</button><button class="btn danger" data-a="3ds" data-approve="0">Từ chối</button></div></div>';
        return otpScreen(p);
      }
      function otpScreen(p) {
        return "<h2 style=\"margin:0 0 4px\">Nhập mã OTP</h2>" + TEST_NOTE + '<form id="of" novalidate style="max-width:360px;margin-top:12px"><p class="mut">Ngân hàng (mô phỏng) đã gửi mã OTP gồm 6 chữ số để xác nhận giao dịch ' + fmt(p.amount) + '.</p><div class="field"><label for="oc">Mã OTP</label><input class="input" id="oc" inputmode="numeric" maxlength="6" autocomplete="off"></div><div id="oerr" aria-live="polite">' + (p.otpAttempts ? UI.alertBox("err", "Mã OTP không đúng. Bạn đã nhập sai " + p.otpAttempts + "/3 lần.") : "") + '</div><div class="sandbox" style="margin:0 0 12px"><b>Khung thử nghiệm:</b> mã OTP của môi trường thử nghiệm là <b class="num">' + M.SANDBOX_OTP + '</b>.</div><div class="row"><button class="btn acc" type="submit">Xác nhận</button><button class="btn ghost" type="button" data-a="cancel">Hủy giao dịch</button></div></form>';
      }
      function bankScreen(o, p) {
        const banks = svc.payConfig().banks, name = (banks.find((b) => b.code === p.bank) || {}).name || "";
        if (p.step === "bank") return "<h2 style=\"margin:0 0 4px\">" + chip(p.method) + " Internet Banking</h2>" + TEST_NOTE + '<p>Chọn ngân hàng của bạn:</p><div class="pm-grid">' + banks.map((b) => '<button type="button" class="pm" data-bank="' + b.code + '"><span class="pchip" style="--c:#0f2d5e">' + esc(b.code) + "</span><span><b>" + esc(b.name) + "</b></span></button>").join("") + '</div><div class="row no-print" style="margin-top:14px"><button class="btn ghost" data-a="cancel">Hủy giao dịch</button></div>';
        if (p.step === "bank_login") return "<h2 style=\"margin:0 0 4px\">Đăng nhập " + esc(name) + " (mô phỏng)</h2>" + TEST_NOTE + '<div class="alert warn" style="margin:12px 0"><div>Đây là trang đăng nhập thử nghiệm. <b>Không nhập tên đăng nhập hoặc mật khẩu ngân hàng thật</b> – thông tin nhập tại đây không được kiểm tra, lưu hay gửi đi.</div></div><form id="bl" novalidate style="max-width:360px"><div class="field"><label for="bu">Tên đăng nhập (thử nghiệm)</label><input class="input" id="bu" autocomplete="off" value="test_user"></div><div class="field"><label for="bw">Mật khẩu (thử nghiệm)</label><input class="input" id="bw" type="password" autocomplete="off" value="not-a-real-password"></div><div class="row"><button class="btn acc" type="submit">Đăng nhập</button><button class="btn ghost" type="button" data-a="cancel">Hủy</button></div></form>';
        if (p.step === "bank_confirm") return "<h2 style=\"margin:0 0 4px\">Xác nhận thanh toán – " + esc(name) + "</h2>" + TEST_NOTE + '<div class="card" style="margin:14px 0">' + row("Đơn vị nhận", "MetroGo Hà Nội") + row("Mã đặt chỗ", esc(o.bookRef)) + row("Số tiền", fmt(p.amount)) + '</div><div class="row"><button class="btn acc" data-a="bank_confirm">Xác nhận</button><button class="btn ghost" data-a="cancel">Hủy</button></div>';
        return otpScreen(p);
      }
      function verifying() { return '<div class="center" style="padding:30px 0" aria-live="polite"><span class="spin big" aria-hidden="true"></span><h2>Đang xử lý giao dịch…</h2><p class="mut">Vui lòng không đóng hoặc tải lại trang.</p></div>'; }

      /* ---- Trang kết quả ---- */
      function result(o, p) {
        const bkConfirmed = o.bookingStatus === "CONFIRMED", okLine = '<div class="row between no-print" style="margin-top:6px"><span class="mut">Mã giao dịch ' + esc(p.ref) + "</span></div>";
        if (p.status === "SUCCESS") return steps(5) + '<div class="card step-body"><div class="alert ok" style="margin-top:0"><div><b style="font-size:1.2rem">Thanh toán thành công</b><div>Mã đặt chỗ <b>' + esc(o.bookRef) + "</b> · " + esc(p.methodName) + " · " + fmt(p.amount) + "</div></div></div>" + okLine + '<h3>Vé điện tử của bạn</h3><div class="stack">' + o.tickets.map((t) => TicketCard.html(t)).join("") + '</div><div class="row no-print" style="margin-top:18px"><a class="btn" href="#/order/' + o.id + '">Xem chi tiết đặt chỗ</a><button class="btn ghost" data-print="1">In vé</button><a class="btn ghost" href="#/account/tickets">Ví vé</a><a class="btn ghost" href="#/booking">Mua thêm vé</a></div></div>';
        const cfg = { FAILED: ["err", "Thanh toán không thành công", p.reason || "Giao dịch bị từ chối."], EXPIRED: ["warn", "Giao dịch đã hết hạn", "Thời gian thanh toán đã kết thúc."], CANCELLED: ["info", "Giao dịch đã bị hủy", p.reason || "Bạn đã hủy giao dịch này."] }[p.status] || ["info", p.status, ""];
        const canRetry = o.bookingStatus === "PENDING_PAYMENT";
        return steps(5) + '<div class="card step-body"><div class="alert ' + cfg[0] + '" style="margin-top:0"><div><b style="font-size:1.2rem">' + cfg[1] + "</b><div>" + esc(cfg[2]) + "</div></div></div>" + okLine + "<p>" + (canRetry ? "Chưa có vé nào được phát hành và bạn chưa bị tính phí. Bạn có thể thử lại bằng phương thức khác." : o.bookingStatus === "EXPIRED" ? "Đơn đặt chỗ đã hết hạn thanh toán. Vui lòng đặt vé lại." : "Vui lòng đặt vé lại nếu bạn vẫn muốn đi.") + '</p><div class="row no-print">' + (canRetry ? '<a class="btn acc" href="#/pay/' + o.id + '">Thử lại / đổi phương thức</a>' : '<a class="btn acc" href="#/booking">Đặt vé mới</a>') + '<a class="btn ghost" href="#/order/' + o.id + '">Xem đặt chỗ</a></div></div>';
      }
      function pendingResult(o, p) {
        return steps(5) + '<div class="card step-body"><div class="alert warn" style="margin-top:0" aria-live="polite"><div><b style="font-size:1.2rem">Giao dịch đang chờ xác nhận</b><div>Chúng tôi chưa nhận được kết quả cuối cùng từ cổng thanh toán. Vé sẽ được phát hành ngay khi thanh toán được xác nhận.</div></div></div><p class="mut">Mã giao dịch ' + esc(p.ref) + ' · hạn xử lý ' + UI.fmtDateTime(p.expiresAt) + '</p><div class="row no-print"><button class="btn acc" data-a="check">Kiểm tra lại trạng thái</button><button class="btn ghost" data-a="cancel">Hủy giao dịch</button><a class="btn ghost" href="#/order/' + o.id + '">Xem đặt chỗ</a></div></div>';
      }

      function wire(o, p) {
        box.querySelectorAll("[data-print]").forEach((b) => b.onclick = () => Parts.print());
        box.querySelectorAll("[data-copy-btn]").forEach((b) => b.onclick = () => copy(b.dataset.copyBtn));
        box.querySelectorAll("[data-a]").forEach((b) => b.onclick = () => { const a = b.dataset.a; if (a === "cancel") { UI.confirmDialog({ title: "Hủy giao dịch?", body: "<p>Giao dịch thanh toán này sẽ bị hủy. Bạn có thể chọn phương thức khác trong thời hạn của đơn.</p>", ok: "Hủy giao dịch", cancel: "Tiếp tục thanh toán", danger: true }).then((y) => y && act("cancel")); } else if (a === "3ds") act("3ds", { approve: b.dataset.approve === "1" }); else act(a); });
        box.querySelectorAll("[data-bank]").forEach((b) => b.onclick = () => act("select_bank", { bank: b.dataset.bank }));
        const cf = box.querySelector("#cf");
        if (cf) { const cn = cf.cn, ex = cf.ex, br = box.querySelector("#brand");
          cn.oninput = () => { const d = M.digits(cn.value).slice(0, 19); cn.value = M.formatCard(d); const b = M.detectBrand(d); br.textContent = b && b !== "unknown" ? b.toUpperCase() : ""; };
          ex.oninput = () => { let d = ex.value.replace(/\D/g, "").slice(0, 4); ex.value = d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d; };
          cf.onsubmit = (e) => { e.preventDefault(); const eb = box.querySelector("#cerr"); eb.innerHTML = ""; [cn, cf.ch, ex, cf.cv].forEach((i) => UI.setErr(i, ""));
            const d = M.digits(cn.value); let bad = null;
            if (d.length < 13 || !M.luhn(d)) bad = [cn, "Số thẻ không hợp lệ"]; else if (!cf.ch.value.trim()) bad = [cf.ch, "Vui lòng nhập tên in trên thẻ"]; else if (M.validateExpiry(ex.value)) bad = [ex, M.validateExpiry(ex.value)]; else if (!/^\d{3,4}$/.test(cf.cv.value)) bad = [cf.cv, "CVV gồm 3–4 chữ số"];
            if (bad) { UI.setErr(bad[0], bad[1]); bad[0].focus(); return; }
            const bank = cf.bk ? cf.bk.value : undefined, num = d; cf.cv.value = ""; /* CVV bị xóa, không bao giờ được gửi đi */
            act("submit_card", { number: num, bank }); };
        }
        const of = box.querySelector("#of"); if (of) { of.oc.focus(); of.onsubmit = (e) => { e.preventDefault(); const c = of.oc.value.trim(); if (!/^\d{6}$/.test(c)) { box.querySelector("#oerr").innerHTML = UI.alertBox("err", "Mã OTP gồm 6 chữ số."); return; } act("otp", { code: c }); }; }
        const bl = box.querySelector("#bl"); if (bl) bl.onsubmit = (e) => { e.preventDefault(); act("bank_login"); };
      }

      function paint() {
        stop(); let o; try { o = svc.myOrder(oid); } catch (e) { box.innerHTML = UI.empty("Không tìm thấy đơn", e.message, '<a class="btn" href="#/account/bookings">Về Đặt chỗ</a>'); return; }
        if (!pid) { if (o.bookingStatus !== "PENDING_PAYMENT") return app.go("order/" + oid); return select(o); }
        let p; try { p = svc.getPayment(pid); } catch (e) { box.innerHTML = UI.empty("Không tìm thấy giao dịch", e.message, '<a class="btn" href="#/pay/' + oid + '">Chọn lại phương thức</a>'); return; }
        if (p.orderId !== oid) { box.innerHTML = UI.empty("Giao dịch không thuộc đơn này", "", '<a class="btn" href="#/account/bookings">Về Đặt chỗ</a>'); return; }
        if (p.status === "PROCESSING" && p.step === "verifying" && (p.checks || 0) >= 1) { box.innerHTML = pendingResult(o, p); wire(o, p); return; }
        if (TERMINAL.includes(p.status)) { box.innerHTML = result(o, p); wire(o, p); return; }
        const kind = M.METHODS[p.method].kind; let body;
        if (p.step === "verifying" && kind !== "qr") body = verifying();
        else body = kind === "qr" ? qrScreen(o, p) : kind === "later" ? laterScreen(o, p) : kind === "card" ? cardScreen(o, p) : bankScreen(o, p);
        box.innerHTML = steps(4) + '<div class="layout"><div><div class="card step-body">' + body + "</div></div>" + orderBox(o) + "</div>"; wire(o, p);
        if (kind === "qr" || kind === "later") countdown(p.expiresAt, () => { paint(); });
        if (p.step === "verifying") { let n = 0; setTimeout(() => { if (!document.body.contains(box)) return; act("check"); }, kind === "qr" ? 1800 : 1500); n++; }
      }
      paint();
    }
  };
})();
