/* Đặt vé: tìm vé & chọn hành trình, thanh toán nhiều bước, chi tiết vé */
(function () {
  const { esc, fmt } = UI, C = MetroCore, { Diagram, Search, TicketCard } = Parts, LM = MetroData.LINE_META;
  const bookUrl = (v) => "booking?" + new URLSearchParams({ line: v.line, from: v.from, to: v.to, date: v.date, type: v.type, qty: v.qty, go: 1 });
  const fromQuery = (q) => { const d = Search.defaults(), v = { ...d };
    if (C.LINES[q.line]) { v.line = q.line; v.from = C.LINES[q.line].stations[0]; v.to = C.LINES[q.line].stations.slice(-1)[0]; }
    if (q.from && C.LINES[v.line].stations.includes(q.from)) v.from = q.from; if (q.to && C.LINES[v.line].stations.includes(q.to)) v.to = q.to;
    if (/^\d{4}-\d{2}-\d{2}$/.test(q.date || "")) v.date = q.date; if (q.type === "DAY" || q.type === "SINGLE") v.type = q.type;
    const n = Number(q.qty); if (Number.isInteger(n) && n >= 1 && n <= C.MAX_QTY) v.qty = n; return v; };

  /* ---------- Tìm vé & hành trình ---------- */
  App.pages.booking = {
    title: "Mua vé",
    render({ query, app }) {
      const v = fromQuery(query), go = query.go === "1", err = go ? Search.validate(app, v) : "";
      let res = "";
      if (go && err) res = UI.alertBox("err", err);
      else if (go) {
        const q = C.quote({ lineId: v.line, from: v.from, to: v.to, type: "SINGLE", qty: 1, age: 30 }), a = C.LINES[v.line].stations.indexOf(v.from), b = C.LINES[v.line].stations.indexOf(v.to);
        const opt = (type, title, desc, price, best) => '<div class="jopt' + (v.type === type ? " best" : "") + '"><div><div class="row"><h3 style="margin:0">' + title + "</h3>" + (v.type === type ? '<span class="badge ok">Bạn đã chọn</span>' : "") + '</div><p class="mut" style="margin:4px 0 0">' + desc + '</p><div class="chips"><span class="chip">' + q.stops + " trạm</span><span class=\"chip\">~" + q.minutes + ' phút (ước tính)</span><span class="chip">Giãn cách ' + LM[v.line].headway + '</span></div></div><div class="right"><div class="price big num">' + fmt(price) + '</div><div class="mut">/ người lớn</div><button class="btn acc" style="margin-top:8px" data-pick="' + type + '">Chọn vé này</button></div></div>';
        res = '<div class="card" style="margin-top:20px"><h2>' + esc(v.from) + " → " + esc(v.to) + '</h2><p class="mut">' + esc(C.LINES[v.line].name) + " · ngày " + UI.fmtDate(UI.parseIso(v.date)) + " · " + v.qty + " hành khách</p>" + Diagram.html(v.line, { range: [a, b], interactive: false }) +
          '<h3 style="margin-top:18px">Chọn loại vé</h3>' + opt("SINGLE", "Vé lượt", "Một hành trình giữa hai ga. Trẻ em dưới " + C.FREE_AGE + " tuổi miễn phí.", q.lines[0].price) + opt("DAY", "Vé ngày", "Đi không giới hạn lượt trong ngày trên " + LM[v.line].short + ".", C.DAY_PASS) +
          '<p class="mut">Thời gian di chuyển là ước tính (khoảng ' + C.EST_MIN_PER_STOP + ' phút/trạm), không phải lịch chạy chính thức. Giá cuối cùng do hệ thống tính lại khi đặt vé.</p></div>';
      }
      return '<div class="pagehead"><div class="wrap"><h1>Mua vé tàu điện</h1><p>Chọn hành trình để xem giá và tiếp tục thanh toán.</p></div></div><div class="wrap page">' + Search.html(app, v, "sb") + '<div id="res" aria-live="polite">' + res + "</div></div>";
    },
    mount(root, ctx) {
      const { app, query } = ctx, v = fromQuery(query);
      Search.mount(root, app, "sb", (nv) => app.go(bookUrl(nv)));
      root.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => {
        app.draft = { ...v, type: b.dataset.pick, key: "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) }; app.checkout = null; app.go("checkout");
      });
    }
  };

  /* ---------- Thanh toán ---------- */
  const STEPS = ["Hành trình", "Hành khách", "Tổng tiền", "Thanh toán", "Xác nhận", "Kết quả"];
  function stepper(n) { return '<ol class="stepper" aria-label="Các bước đặt vé">' + STEPS.map((s, i) => '<li data-n="' + (i + 1) + '" class="' + (i + 1 < n ? "done" : i + 1 === n ? "cur" : "") + '"' + (i + 1 === n ? ' aria-current="step"' : "") + ">" + s + "</li>").join("") + "</ol>"; }
  function summary(d, st) {
    let rows = "", total = 0, bad = false;
    try { const q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: st.pax }); total = q.total;
      rows = q.lines.map((l, i) => '<div class="sum-row"><span>' + esc(l.name || "Hành khách " + (i + 1)) + (l.age === l.age && l.age != null ? " (" + l.age + ")" : "") + '</span><span class="num">' + fmt(l.price) + "</span></div>").join(""); } catch (e) { bad = true; rows = '<div class="mut">Hoàn tất thông tin hành khách để xem giá.</div>'; }
    return '<aside class="aside"><div class="card"><h3>Tóm tắt đơn</h3><div class="sum-row"><span>Hành trình</span><b>' + esc(d.from) + " → " + esc(d.to) + '</b></div><div class="sum-row"><span>Loại vé</span><b>' + (d.type === "DAY" ? "Vé ngày" : "Vé lượt") + '</b></div><div class="sum-row"><span>Ngày đi</span><b>' + UI.fmtDate(UI.parseIso(d.date)) + "</b></div><hr style='border:0;border-top:1px solid var(--line)'>" + rows +
      '<div class="sum-row sum-total"><span>Tổng cộng</span><span class="num">' + (bad ? "—" : fmt(total)) + '</span></div><p class="mut" style="margin:6px 0 0">Số tiền chỉ để tham khảo; hệ thống tính lại khi xác nhận.</p></div></aside>';
  }
  App.pages.checkout = {
    title: "Thanh toán",
    render({ app, user }) {
      const d = app.draft;
      if (!d) return '<div class="wrap page">' + UI.empty("Chưa có hành trình nào được chọn", "Hãy tìm vé để bắt đầu.", '<a class="btn" href="#/booking">Tìm vé</a>') + "</div>";
      if (!app.checkout || app.checkout.key !== d.key) app.checkout = { key: d.key, step: 1, pax: Array.from({ length: d.qty }, (_, i) => ({ name: i === 0 ? user.name : "", age: i === 0 ? 30 : "" })), method: "EWALLET", simFail: false, agree: false, result: null, error: "" };
      return '<div class="pagehead"><div class="wrap"><h1>Đặt vé</h1></div></div><div class="wrap page has-mbar"><div class="layout"><div id="stp"></div><div id="sum"></div></div></div>';
    },
    mount(root, ctx) {
      const { app, svc } = ctx, d = app.draft; if (!d) return; const st = app.checkout, $ = (s) => root.querySelector(s);
      const total = () => { try { return C.orderTotal({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: st.pax.map((p) => ({ name: p.name, age: Number(p.age) })) }); } catch (e) { return null; } };
      const nav = (back, next, nextLabel = "Tiếp tục", nextCls = "acc") => '<div class="row between no-print" style="margin-top:22px">' + (back ? '<button class="btn ghost" data-back>‹ Quay lại</button>' : "<span></span>") + (next ? '<button class="btn ' + nextCls + '" data-next>' + nextLabel + "</button>" : "") + "</div>";
      function paint() {
        $("#sum").innerHTML = summary(d, { pax: st.pax.map((p) => ({ name: p.name, age: p.age === "" ? NaN : Number(p.age) })) });
        const body = $("#stp"), s = st.step; let h = stepper(s) + '<div class="card step-body">';
        if (s === 1) {
          const a = C.LINES[d.line].stations.indexOf(d.from), b = C.LINES[d.line].stations.indexOf(d.to), q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, qty: 1, age: 30 });
          let warn = ""; try { svc.assertTravelable(d.line, d.from, d.to); C.validateTravelDate(UI.parseIso(d.date), new Date()); } catch (e) { warn = UI.alertBox("err", e.message + ". Vui lòng chọn lại hành trình."); }
          h += "<h2>1. Kiểm tra hành trình</h2>" + warn + '<dl class="kv"><dt>Tuyến</dt><dd>' + esc(C.LINES[d.line].name) + "</dd><dt>Ga đi</dt><dd>" + esc(d.from) + "</dd><dt>Ga đến</dt><dd>" + esc(d.to) + "</dd><dt>Số trạm</dt><dd>" + q.stops + " (~" + q.minutes + " phút, ước tính)</dd><dt>Ngày đi</dt><dd>" + UI.fmtDate(UI.parseIso(d.date)) + "</dd><dt>Loại vé</dt><dd>" + (d.type === "DAY" ? "Vé ngày" : "Vé lượt") + "</dd><dt>Số hành khách</dt><dd>" + d.qty + "</dd></dl>" + Diagram.html(d.line, { range: [a, b], interactive: false }) +
            '<div class="row between no-print" style="margin-top:18px"><a class="btn ghost" href="#/' + bookUrl(d) + '">‹ Sửa hành trình</a><button class="btn acc" data-next' + (warn ? " disabled" : "") + ">Tiếp tục</button></div>";
        } else if (s === 2) {
          h += "<h2>2. Thông tin hành khách</h2><p class=\"mut\">Mỗi vé gắn với một hành khách. Trẻ em dưới " + C.FREE_AGE + " tuổi được miễn phí.</p>" + st.pax.map((p, i) => '<div class="grid g2" style="margin-bottom:6px"><div class="field"><label for="pn' + i + '">Họ tên hành khách ' + (i + 1) + '</label><input class="input" id="pn' + i + '" data-i="' + i + '" data-k="name" value="' + esc(p.name) + '" autocomplete="' + (i === 0 ? "name" : "off") + '" maxlength="80"></div><div class="field"><label for="pa' + i + '">Tuổi</label><input class="input" id="pa' + i + '" data-i="' + i + '" data-k="age" type="number" inputmode="numeric" min="0" max="120" value="' + esc(p.age) + '"></div></div>').join("") + '<div id="perr" aria-live="polite"></div>' + nav(true, true);
        } else if (s === 3) {
          const q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: st.pax.map((p) => ({ name: p.name, age: Number(p.age) })) });
          h += "<h2>3. Số vé và tổng tiền</h2>" + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hành khách</th><th>Tuổi</th><th>Loại vé</th><th class="right">Giá</th></tr></thead><tbody>' + q.lines.map((l) => "<tr><td>" + esc(l.name) + "</td><td>" + l.age + "</td><td>" + (d.type === "DAY" ? "Vé ngày" : "Vé lượt") + '</td><td class="right num">' + fmt(l.price) + "</td></tr>").join("") + '</tbody></table></div><div class="sum-row sum-total"><span>Tổng cộng (' + q.lines.length + ' vé)</span><span class="num">' + fmt(q.total) + "</span></div>" + nav(true, true);
        } else if (s === 4) {
          const t = total();
          h += "<h2>4. Phương thức thanh toán</h2>" + (t === 0 ? UI.alertBox("ok", "Đơn hàng miễn phí, không cần thanh toán.") : '<div class="alert warn">Đây là thanh toán <b>mô phỏng</b>, không có khoản tiền thật nào bị trừ.</div><div class="seg" role="radiogroup" aria-label="Phương thức thanh toán">' + Object.entries(C.PAY_METHODS).map(([k, l]) => '<label class="opt"><input type="radio" name="pm" value="' + k + '"' + (st.method === k ? " checked" : "") + "><span><b>" + l.replace(" (mô phỏng)", "") + "</b><small>Mô phỏng</small></span></label>").join("") + '</div><label style="display:flex;gap:8px;align-items:center;margin-top:16px;font-size:.9rem"><input type="checkbox" id="sf"' + (st.simFail ? " checked" : "") + '> Công cụ kiểm thử: giả lập thanh toán thất bại (để thử luồng báo lỗi và thử lại)</label>') + nav(true, true);
        } else if (s === 5) {
          const t = total();
          h += "<h2>5. Xác nhận giao dịch</h2>" + (st.error ? '<div class="alert err" role="alert"><div><b>' + esc(st.error) + '</b><div class="mut" style="color:inherit">Chưa có vé nào được phát hành và bạn chưa bị tính phí. Bạn có thể thử lại.</div></div></div>' : "") + '<dl class="kv"><dt>Hành trình</dt><dd>' + esc(d.from) + " → " + esc(d.to) + "</dd><dt>Ngày đi</dt><dd>" + UI.fmtDate(UI.parseIso(d.date)) + "</dd><dt>Số vé</dt><dd>" + st.pax.length + "</dd><dt>Thanh toán</dt><dd>" + (t === 0 ? "Miễn phí" : esc(C.PAY_METHODS[st.method])) + "</dd><dt>Tổng tiền</dt><dd>" + fmt(t) + '</dd></dl><label style="display:flex;gap:8px;align-items:flex-start;margin-top:16px"><input type="checkbox" id="ag"' + (st.agree ? " checked" : "") + ' style="margin-top:5px"> Tôi đã kiểm tra thông tin và đồng ý với điều kiện sử dụng vé (vé chỉ có hiệu lực đúng ngày và tuyến đã chọn).</label><div id="aerr" aria-live="polite"></div>' +
            nav(true, true, st.error ? "Thử lại thanh toán" : "Xác nhận và thanh toán");
        } else {
          const r = st.result;
          h += '<div class="alert ok" style="margin-top:0"><div><b style="font-size:1.15rem">Đặt vé thành công</b><div>Đơn #' + r.orderId + " · Mã giao dịch <b>" + esc(r.ref) + "</b></div></div></div>" + '<div class="row" style="margin-bottom:16px"><span>Trạng thái đặt vé:</span>' + UI.badge("CONFIRMED") + "<span>Thanh toán:</span>" + UI.badge(r.total > 0 ? "PAID" : "FREE") + "</div>" + (r.total > 0 ? '<p class="mut">Thanh toán mô phỏng, không có tiền thật được thu.</p>' : "") + '<div class="stack">' + r.tickets.map((t) => TicketCard.html({ ...t, status: svc.effectiveStatus(t) })).join("") + '</div><div class="row no-print" style="margin-top:20px"><a class="btn" href="#/account/tickets">Xem Vé của tôi</a><button class="btn ghost" onclick="window.print()">In vé</button><a class="btn ghost" href="#/booking">Mua thêm vé</a></div>';
        }
        body.innerHTML = h + "</div>";
        if (s === 5 && st.error === "") { /* focus sau khi vẽ */ }
      }
      function validatePax() {
        const errs = []; st.pax.forEach((p, i) => { const n = (p.name || "").trim(), a = Number(p.age);
          if (!n) errs.push([i, "name", "Vui lòng nhập họ tên"]); else if (n.length < 2) errs.push([i, "name", "Họ tên quá ngắn"]);
          if (p.age === "" || !Number.isInteger(a) || a < 0 || a > 120) errs.push([i, "age", "Tuổi từ 0 đến 120"]); });
        return errs;
      }
      function pay(btn) {
        const t = total(); if (!st.agree) { $("#aerr").innerHTML = UI.alertBox("err", "Vui lòng đồng ý điều kiện sử dụng vé để tiếp tục."); return; }
        UI.withLoading(btn, 900, () => {
          try {
            const r = svc.purchase({ lineId: d.line, from: d.from, to: d.to, type: d.type, travelDate: UI.parseIso(d.date), idempotencyKey: d.key, passengers: st.pax.map((p) => ({ name: p.name, age: Number(p.age) })) },
              new Date(), { ok: !(st.simFail && t > 0), method: st.method });
            app.save(); st.result = r; st.error = ""; st.step = 6; app.draft = { ...d }; UI.toast("Đặt vé thành công");
          } catch (e) { st.error = e.message; app.save(); UI.toast(e.message, "err"); }
          paint(); window.scrollTo(0, 0);
        });
      }
      root.onclick = (e) => {
        if (e.target.closest("[data-back]")) { st.step--; st.error = ""; paint(); window.scrollTo(0, 0); }
        const nx = e.target.closest("[data-next]"); if (!nx) return;
        if (st.step === 2) { const errs = validatePax(); $("#perr").innerHTML = errs.length ? UI.alertBox("err", "Vui lòng kiểm tra lại thông tin hành khách.") : ""; root.querySelectorAll("[data-k]").forEach((el) => UI.setErr(el, "")); errs.forEach(([i, k, m]) => UI.setErr(root.querySelector('[data-i="' + i + '"][data-k="' + k + '"]'), m)); if (errs.length) { const f = root.querySelector('[aria-invalid="true"]'); if (f) f.focus(); return; } }
        if (st.step === 4 && total() === null) return;
        if (st.step === 5) return pay(nx);
        st.step++; paint(); window.scrollTo(0, 0);
      };
      root.oninput = (e) => { const el = e.target; if (el.dataset && el.dataset.k) { st.pax[el.dataset.i][el.dataset.k] = el.value; UI.setErr(el, ""); $("#sum").innerHTML = summary(d, { pax: st.pax.map((p) => ({ name: p.name, age: p.age === "" ? NaN : Number(p.age) })) }); } };
      root.onchange = (e) => { if (e.target.name === "pm") st.method = e.target.value; if (e.target.id === "sf") st.simFail = e.target.checked; if (e.target.id === "ag") { st.agree = e.target.checked; $("#aerr").innerHTML = ""; } };
      paint();
    }
  };

  /* ---------- Chi tiết vé ---------- */
  App.pages.ticket = {
    title: (c) => "Vé " + (c.parts[1] || ""),
    render({ parts, svc }) {
      let t; try { t = svc.myTicket(parts[1]); } catch (e) { return '<div class="wrap page">' + UI.empty("Không xem được vé", e.message, '<a class="btn" href="#/account/tickets">Về Vé của tôi</a>') + "</div>"; }
      const o = svc.s.orders.find((x) => x.id === t.orderId), valid = t.status === "ACTIVE";
      const note = { ACTIVE: "Vé còn hiệu lực. Đưa mã vé tại cổng soát vé trong ngày đi (05:30 – 22:00).", USED: "Vé lượt này đã được sử dụng.", CANCELLED: "Vé đã hủy" + (t.price ? "; tiền hoàn là mô phỏng." : "."), EXPIRED: "Vé đã quá ngày đi và không còn hiệu lực." }[t.status];
      return '<div class="pagehead no-print"><div class="wrap"><a href="#/account/tickets" class="mut">‹ Vé của tôi</a><h1>Chi tiết vé</h1></div></div><div class="wrap page"><div class="layout"><div>' + TicketCard.html(t, { actions: false }) +
        '<div class="card"><h3>Hiệu lực</h3>' + UI.alertBox(valid ? "ok" : "warn", note) + '<dl class="kv"><dt>Ngày đi</dt><dd>' + UI.fmtDate(t.travelDate) + "</dd><dt>Phạm vi</dt><dd>" + (t.type === "DAY" ? "Không giới hạn lượt trên " : "Một lượt trên ") + esc(LM[t.lineId].short) + "</dd><dt>Giờ vận hành</dt><dd>05:30 – 22:00</dd></dl></div></div>" +
        '<aside class="aside"><div class="card"><h3>Đơn hàng</h3><dl class="kv"><dt>Mã đơn</dt><dd>#' + t.orderId + "</dd><dt>Mã giao dịch</dt><dd>" + esc(o ? o.ref : "—") + "</dd><dt>Ngày đặt</dt><dd>" + UI.fmtDateTime(t.createdAt) + "</dd><dt>Thanh toán</dt><dd>" + esc(o ? (C.PAY_METHODS[o.method] || o.method) : "—") + '</dd></dl><div class="stack no-print" style="margin-top:14px"><button class="btn" id="pr" style="width:100%">In / lưu PDF</button>' + (valid ? '<button class="btn danger" id="cn" style="width:100%">Hủy vé</button>' : "") + "</div></div></aside></div></div>";
    },
    mount(root, ctx) {
      const pr = root.querySelector("#pr"); if (pr) pr.onclick = () => window.print();
      const cn = root.querySelector("#cn"); if (!cn) return;
      cn.onclick = async () => {
        const t = ctx.svc.myTicket(ctx.parts[1]);
        if (!(await UI.confirmDialog({ title: "Hủy vé " + t.code + "?", body: "<p>Vé sẽ không còn hiệu lực." + (t.price ? " Số tiền " + fmt(t.price) + " được hoàn (mô phỏng) về phương thức thanh toán ban đầu." : "") + "</p><p>Thao tác này không thể hoàn tác.</p>", ok: "Hủy vé", cancel: "Giữ vé", danger: true }))) return;
        try { ctx.svc.cancel(t.code); ctx.app.save(); UI.toast("Đã hủy vé " + t.code); } catch (e) { UI.toast(e.message, "err"); }
        ctx.app.rerender();
      };
    }
  };
})();
