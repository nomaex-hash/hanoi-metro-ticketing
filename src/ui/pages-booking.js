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

  /* ---------- Đặt vé: chuyến đi → hành khách → xem lại (thanh toán ở trang riêng #/pay/<đơn>) ---------- */
  const STEPS = ["Chuyến đi", "Hành khách", "Xem lại", "Thanh toán", "Hoàn tất"];
  function stepper(n) { return '<ol class="stepper" aria-label="Các bước đặt vé">' + STEPS.map((s, i) => '<li data-n="' + (i + 1) + '" class="' + (i + 1 < n ? "done" : i + 1 === n ? "cur" : "") + '"' + (i + 1 === n ? ' aria-current="step"' : "") + ">" + s + "</li>").join("") + "</ol>"; }
  Parts.stepper = stepper;
  const slotsOf = (line, from, to, iso) => { try { return C.journeys({ lineId: line, from, to, date: UI.parseIso(iso), now: new Date() }); } catch (e) { return []; } };
  const period = (m) => (m < 720 ? "AM" : m < 1080 ? "PM" : "EVE");
  function summary(d, st) {
    let rows = "", total = 0, bad = false;
    try { const q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: st.pax, returnDate: st.round ? st.retDate : null }); total = q.total;
      rows = q.lines.map((l, i) => '<div class="sum-row"><span>' + esc(l.name || "Hành khách " + (i + 1)) + (l.age != null && l.age === l.age ? " (" + l.age + ")" : "") + '</span><span class="num">' + fmt(l.price) + (q.legs > 1 ? " × 2" : "") + "</span></div>").join(""); } catch (e) { bad = true; rows = '<div class="mut">Hoàn tất thông tin hành khách để xem giá.</div>'; }
    return '<aside class="aside"><div class="card"><h3>Tóm tắt đơn</h3><div class="sum-row"><span>Hành trình</span><b>' + esc(d.from) + " → " + esc(d.to) + '</b></div><div class="sum-row"><span>Loại vé</span><b>' + (d.type === "DAY" ? "Vé ngày" : st.round ? "Vé lượt khứ hồi" : "Vé lượt một chiều") + '</b></div><div class="sum-row"><span>Ngày đi</span><b>' + UI.fmtDate(UI.parseIso(d.date)) + (st.outTime ? " · " + st.outTime : "") + "</b></div>" +
      (st.round ? '<div class="sum-row"><span>Ngày về</span><b>' + UI.fmtDate(UI.parseIso(st.retDate)) + (st.retTime ? " · " + st.retTime : "") + "</b></div>" : "") + "<hr style='border:0;border-top:1px solid var(--line)'>" + rows +
      '<div class="sum-row sum-total"><span>Tổng cộng</span><span class="num">' + (bad ? "—" : fmt(total)) + '</span></div><p class="mut" style="margin:6px 0 0">Giờ tàu là dự kiến. Số tiền được hệ thống tính lại khi tạo đơn.</p></div></aside>';
  }
  App.pages.checkout = {
    title: "Đặt vé",
    render({ app, user }) {
      const d = app.draft;
      if (!d) return '<div class="wrap page">' + UI.empty("Chưa có hành trình nào được chọn", "Hãy tìm vé để bắt đầu.", '<a class="btn" href="#/booking">Tìm vé</a>') + "</div>";
      if (!app.checkout || app.checkout.key !== d.key) app.checkout = { key: d.key, step: 1, round: false, retDate: d.date, outTime: "", retTime: "", period: "ALL", sort: "asc", more: false, pax: Array.from({ length: d.qty }, (_, i) => ({ name: i === 0 ? user.name : "", age: i === 0 ? 30 : "" })), contact: { name: user.name, phone: user.phone || "", email: user.email }, agree: false, error: "" };
      return '<div class="pagehead"><div class="wrap"><h1>Đặt vé</h1></div></div><div class="wrap page has-mbar"><div class="layout"><div id="stp"></div><div id="sum"></div></div></div>';
    },
    mount(root, ctx) {
      const { app, svc } = ctx, d = app.draft; if (!d) return; const st = app.checkout, $ = (s) => root.querySelector(s);
      let lastStep = 0;
      const paxList = () => st.pax.map((p) => ({ name: p.name, age: p.age === "" ? NaN : Number(p.age) }));
      const total = () => { try { return C.orderTotal({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: paxList(), returnDate: st.round ? st.retDate : null }); } catch (e) { return null; } };
      const nav = (back, next, nextLabel = "Tiếp tục", nextCls = "acc") => '<div class="row between no-print" style="margin-top:22px">' + (back ? '<button class="btn ghost" data-back>‹ Quay lại</button>' : "<span></span>") + (next ? '<button class="btn ' + nextCls + '" data-next>' + nextLabel + "</button>" : "") + "</div>";
      const slotList = (label, line, from, to, iso, key) => {
        let list = slotsOf(line, from, to, iso).filter((j) => st.period === "ALL" || period(j.depMin) === st.period); if (st.sort === "desc") list = list.slice().reverse();
        const shown = st.more ? list : list.slice(0, 8);
        return '<h3 style="margin:18px 0 6px">' + label + '</h3><div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + [["ALL", "Cả ngày"], ["AM", "Sáng"], ["PM", "Chiều"], ["EVE", "Tối"]].map(([k, t]) => '<button type="button" class="chip' + (st.period === k ? " on" : "") + '" data-period="' + k + '" aria-pressed="' + (st.period === k) + '">' + t + "</button>").join("") +
          '<button type="button" class="chip" data-sort>Sắp xếp: ' + (st.sort === "asc" ? "giờ sớm nhất" : "giờ muộn nhất") + "</button></div>" +
          (shown.length ? '<div class="grid g3 slots" role="radiogroup" aria-label="' + label + '">' + shown.map((j) => '<label class="slot' + (st[key] === j.depart ? " sel" : "") + '"><input type="radio" name="' + key + '" value="' + j.depart + '"' + (st[key] === j.depart ? " checked" : "") + "><b>" + j.depart + " → " + j.arrive + "</b><small>~" + j.minutes + " phút · " + j.stops + " trạm</small></label>").join("") + "</div>" + (list.length > shown.length ? '<button type="button" class="btn ghost sm" data-more style="margin-top:8px">Xem thêm ' + (list.length - shown.length) + " chuyến</button>" : "")
            : '<div class="mut">Không còn chuyến phù hợp trong khung giờ này.</div>');
      };
      function paint() {
        $("#sum").innerHTML = summary(d, { pax: paxList(), round: st.round, retDate: st.retDate, outTime: st.outTime, retTime: st.retTime });
        const body = $("#stp"), s = st.step, y = window.scrollY, enter = s !== lastStep; lastStep = s; let h = stepper(s) + '<div class="card step-body' + (enter ? " enter" : "") + '">';
        if (s === 1) {
          const a = C.LINES[d.line].stations.indexOf(d.from), b = C.LINES[d.line].stations.indexOf(d.to), q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, qty: 1, age: 30 });
          let warn = ""; try { svc.assertTravelable(d.line, d.from, d.to); C.validateTravelDate(UI.parseIso(d.date), new Date()); } catch (e) { warn = UI.alertBox("err", e.message + ". Vui lòng chọn lại hành trình."); }
          h += "<h2>1. Chuyến đi</h2>" + warn + '<dl class="kv"><dt>Tuyến</dt><dd>' + esc(C.LINES[d.line].name) + "</dd><dt>Ga đi</dt><dd>" + esc(d.from) + "</dd><dt>Ga đến</dt><dd>" + esc(d.to) + "</dd><dt>Số trạm</dt><dd>" + q.stops + " (~" + q.minutes + " phút, ước tính)</dd><dt>Ngày đi</dt><dd>" + UI.fmtDate(UI.parseIso(d.date)) + "</dd><dt>Loại vé</dt><dd>" + (d.type === "DAY" ? "Vé ngày" : "Vé lượt") + "</dd></dl>" + Diagram.html(d.line, { range: [a, b], interactive: false }) +
            (d.type === "SINGLE" ? '<div class="seg" role="radiogroup" aria-label="Loại hành trình" style="margin-top:16px"><label class="opt"><input type="radio" name="rt" value="0"' + (!st.round ? " checked" : "") + '><span><b>Một chiều</b><small>Chỉ chiều đi</small></span></label><label class="opt"><input type="radio" name="rt" value="1"' + (st.round ? " checked" : "") + '><span><b>Khứ hồi</b><small>Có thêm chiều về (giá × 2)</small></span></label></div>' : "") +
            (st.round ? '<div class="field" style="max-width:240px;margin-top:12px"><label for="rd">Ngày về</label><input class="input" id="rd" type="date" value="' + esc(st.retDate) + '" min="' + esc(d.date) + '"></div><div id="rerr"></div>' : "") +
            slotList("Giờ khởi hành dự kiến – chiều đi", d.line, d.from, d.to, d.date, "outTime") + (st.round ? slotList("Giờ khởi hành dự kiến – chiều về", d.line, d.to, d.from, st.retDate, "retTime") : "") +
            '<p class="mut" style="margin-top:10px">Giờ tàu là dự kiến (mở cửa 05:30, giãn cách ' + C.HEADWAY_MIN + " phút, ~" + C.EST_MIN_PER_STOP + ' phút/trạm), không phải lịch chạy chính thức. Vé metro không có số ghế.</p><div id="terr"></div>' +
            '<div class="row between no-print" style="margin-top:18px"><a class="btn ghost" href="#/' + bookUrl(d) + '">‹ Sửa hành trình</a><button class="btn acc" data-next' + (warn ? " disabled" : "") + ">Tiếp tục</button></div>";
        } else if (s === 2) {
          const saved = svc.savedPassengers(), opts = '<option value="">Chọn hành khách đã lưu…</option>' + saved.map((p) => '<option value="' + p.id + '">' + esc(p.name) + "</option>").join("");
          h += "<h2>2. Thông tin hành khách</h2><p class=\"mut\">Mỗi vé gắn với một hành khách (có thể đặt hộ người khác). Trẻ em dưới " + C.FREE_AGE + " tuổi được miễn phí.</p>" + st.pax.map((p, i) => '<div class="grid g3" style="margin-bottom:6px;align-items:end"><div class="field"><label for="pn' + i + '">Họ tên hành khách ' + (i + 1) + '</label><input class="input" id="pn' + i + '" data-i="' + i + '" data-k="name" value="' + esc(p.name) + '" autocomplete="' + (i === 0 ? "name" : "off") + '" maxlength="80"></div><div class="field"><label for="pa' + i + '">Tuổi</label><input class="input" id="pa' + i + '" data-i="' + i + '" data-k="age" type="number" inputmode="numeric" min="0" max="120" value="' + esc(p.age) + '"></div>' +
            (saved.length ? '<div class="field"><label for="ps' + i + '">Hành khách đã lưu</label><select class="input" id="ps' + i + '" data-saved="' + i + '">' + opts + "</select></div>" : "<span></span>") + "</div>").join("") + '<div id="perr" aria-live="polite"></div>' +
            '<h3 style="margin-top:18px">Thông tin liên hệ nhận vé</h3><div class="grid g3"><div class="field"><label for="cn">Họ tên</label><input class="input" id="cn" data-c="name" value="' + esc(st.contact.name) + '"></div><div class="field"><label for="cp">Số điện thoại</label><input class="input" id="cp" data-c="phone" type="tel" value="' + esc(st.contact.phone) + '"></div><div class="field"><label for="ce">Email</label><input class="input" id="ce" data-c="email" type="email" value="' + esc(st.contact.email) + '"></div></div>' + nav(true, true);
        } else {
          const q = C.quote({ lineId: d.line, from: d.from, to: d.to, type: d.type, passengers: paxList(), returnDate: st.round ? st.retDate : null }), t = q.total;
          h += "<h2>3. Xem lại đơn đặt vé</h2>" + (st.error ? UI.alertBox("err", st.error) : "") + '<dl class="kv"><dt>Hành trình</dt><dd>' + esc(d.from) + " → " + esc(d.to) + "</dd><dt>Chiều đi</dt><dd>" + UI.fmtDate(UI.parseIso(d.date)) + (st.outTime ? " · " + st.outTime : "") + "</dd>" + (st.round ? "<dt>Chiều về</dt><dd>" + UI.fmtDate(UI.parseIso(st.retDate)) + (st.retTime ? " · " + st.retTime : "") + "</dd>" : "") + "<dt>Liên hệ</dt><dd>" + esc(st.contact.name) + " · " + esc(st.contact.phone || "—") + " · " + esc(st.contact.email || "—") + "</dd></dl>" +
            '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hành khách</th><th>Tuổi</th><th>Loại vé</th><th class="right">Giá' + (q.legs > 1 ? " (2 chiều)" : "") + '</th></tr></thead><tbody>' + q.lines.map((l) => "<tr><td>" + esc(l.name) + "</td><td>" + l.age + "</td><td>" + (d.type === "DAY" ? "Vé ngày" : "Vé lượt") + '</td><td class="right num">' + fmt(l.price * q.legs) + "</td></tr>").join("") + '</tbody></table></div><div class="sum-row sum-total"><span>Tổng cộng</span><span class="num">' + fmt(t) + "</span></div>" +
            '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:16px"><input type="checkbox" id="ag"' + (st.agree ? " checked" : "") + ' style="margin-top:5px"> Tôi đã kiểm tra thông tin và đồng ý với <a href="#/terms" target="_blank" rel="noopener">Điều khoản sử dụng vé</a> (vé chỉ có hiệu lực đúng ngày và tuyến đã chọn, và chỉ sau khi thanh toán thành công).</label><div id="aerr" aria-live="polite"></div>' +
            nav(true, true, t === 0 ? "Xác nhận đặt vé" : "Xác nhận và chọn cách thanh toán");
        }
        body.innerHTML = h + "</div>"; window.scrollTo(0, y);
      }
      function validatePax() {
        const errs = []; st.pax.forEach((p, i) => { const n = (p.name || "").trim(), a = Number(p.age);
          if (!n) errs.push([i, "name", "Vui lòng nhập họ tên"]); else if (n.length < 2) errs.push([i, "name", "Họ tên quá ngắn"]);
          if (p.age === "" || !Number.isInteger(a) || a < 0 || a > 120) errs.push([i, "age", "Tuổi từ 0 đến 120"]); });
        return errs;
      }
      function submit(btn) {
        if (!st.agree) { $("#aerr").innerHTML = UI.alertBox("err", "Vui lòng đồng ý điều khoản sử dụng vé để tiếp tục."); return; }
        UI.withLoading(btn, 700, () => {
          try {
            const r = svc.createBooking({ lineId: d.line, from: d.from, to: d.to, type: d.type, travelDate: UI.parseIso(d.date), returnDate: st.round ? UI.parseIso(st.retDate) : null, outTime: st.outTime, retTime: st.retTime, contact: st.contact, idempotencyKey: d.key, passengers: paxList().map((p) => ({ name: p.name, age: p.age })) });
            app.save(); app.checkout = null; app.draft = null; app.go(r.total > 0 ? "pay/" + r.orderId : "order/" + r.orderId);
          } catch (e) { st.error = e.message; app.save(); UI.toast(e.message, "err"); paint(); window.scrollTo(0, 0); }
        });
      }
      root.onclick = (e) => {
        if (e.target.closest("[data-back]")) { st.step--; st.error = ""; paint(); window.scrollTo(0, 0); return; }
        const pe = e.target.closest("[data-period]"); if (pe) { st.period = pe.dataset.period; paint(); return; }
        if (e.target.closest("[data-sort]")) { st.sort = st.sort === "asc" ? "desc" : "asc"; paint(); return; }
        if (e.target.closest("[data-more]")) { st.more = true; paint(); return; }
        const nx = e.target.closest("[data-next]"); if (!nx) return;
        if (st.step === 1) {
          if (st.round) { if (!st.retDate || st.retDate < d.date) { $("#rerr").innerHTML = UI.alertBox("err", "Ngày về phải sau hoặc bằng ngày đi."); return; } }
          if (!st.outTime || (st.round && !st.retTime)) { $("#terr").innerHTML = UI.alertBox("err", "Vui lòng chọn giờ khởi hành dự kiến" + (st.round ? " cho cả hai chiều." : ".")); return; }
        }
        if (st.step === 2) {
          const errs = validatePax(); $("#perr").innerHTML = errs.length ? UI.alertBox("err", "Vui lòng kiểm tra lại thông tin hành khách.") : ""; root.querySelectorAll("[data-k]").forEach((el) => UI.setErr(el, "")); errs.forEach(([i, k, m]) => UI.setErr(root.querySelector('[data-i="' + i + '"][data-k="' + k + '"]'), m));
          const c = st.contact; [["#ce", c.email && !C.validateEmail(c.email), "Email không hợp lệ"], ["#cp", c.phone && !C.validatePhone(c.phone), "Số điện thoại không hợp lệ"]].forEach(([sel, bad, m]) => { UI.setErr($(sel), ""); if (bad) { UI.setErr($(sel), m); errs.push(1); } });
          if (errs.length) { const f = root.querySelector('[aria-invalid="true"]'); if (f) f.focus(); return; }
        }
        if (st.step === 3) return submit(nx);
        st.step++; paint(); window.scrollTo(0, 0);
      };
      root.oninput = (e) => { const el = e.target;
        if (el.dataset && el.dataset.k) { st.pax[el.dataset.i][el.dataset.k] = el.value; UI.setErr(el, ""); $("#sum").innerHTML = summary(d, { pax: paxList(), round: st.round, retDate: st.retDate, outTime: st.outTime, retTime: st.retTime }); }
        if (el.dataset && el.dataset.c) st.contact[el.dataset.c] = el.value; };
      root.onchange = (e) => { const el = e.target;
        if (el.name === "rt") { st.round = el.value === "1"; if (!st.round) st.retTime = ""; paint(); }
        else if (el.id === "rd") { st.retDate = el.value; st.retTime = ""; paint(); }
        else if (el.name === "outTime" || el.name === "retTime") { st[el.name] = el.value; root.querySelectorAll('input[name="' + el.name + '"]').forEach((i) => i.parentElement.classList.toggle("sel", i.checked)); $("#sum").innerHTML = summary(d, { pax: paxList(), round: st.round, retDate: st.retDate, outTime: st.outTime, retTime: st.retTime }); const te = $("#terr"); if (te) te.innerHTML = ""; }
        else if (el.dataset && el.dataset.saved !== undefined) { const p = svc.savedPassengers().find((x) => x.id === Number(el.value)); if (p) { st.pax[el.dataset.saved] = { name: p.name, age: Math.max(0, C.ageOn(p.dob, UI.parseIso(d.date))) }; paint(); } }
        else if (el.id === "ag") { st.agree = el.checked; $("#aerr").innerHTML = ""; } };
      paint();
    }
  };

  /* ---------- Chi tiết vé ---------- */
  App.pages.ticket = {
    title: (c) => "Vé " + (c.parts[1] || ""),
    render({ parts, svc }) {
      let t; try { t = svc.myTicket(parts[1]); } catch (e) { return '<div class="wrap page">' + UI.empty("Không xem được vé", e.message, '<a class="btn" href="#/account/tickets">Về Vé của tôi</a>') + "</div>"; }
      let o = null; try { o = svc.myOrder(t.orderId); } catch (e) {} const valid = t.status === "ACTIVE", pend = t.status === "PENDING";
      const ds = t.displayStatus || t.status, note = { REFUND_REQUESTED: "Vé đã hủy. Yêu cầu hoàn tiền đang chờ xử lý, trạng thái sẽ được cập nhật khi quản trị viên duyệt.", REFUNDED: "Vé đã hủy và tiền đã được hoàn lại.", REFUND_REJECTED: "Vé đã hủy. Yêu cầu hoàn tiền bị từ chối" + (t.refund && t.refund.rejectReason ? ": " + t.refund.rejectReason : "") + ".", PENDING: "Vé đang chờ thanh toán. Vé chỉ có hiệu lực sau khi thanh toán thành công.", ACTIVE: "Vé còn hiệu lực. Quét mã QR tại cổng soát vé trong ngày đi (05:30 – 22:00).", USED: "Vé lượt này đã được sử dụng.", CANCELLED: "Vé đã hủy" + (t.price ? "." : "."), EXPIRED: "Vé đã quá ngày đi và không còn hiệu lực." }[ds];
      return '<div class="pagehead no-print"><div class="wrap"><a href="#/account/tickets" class="mut">‹ Vé của tôi</a><h1>Chi tiết vé</h1></div></div><div class="wrap page"><div class="print-only">MetroGo Hà Nội – Vé điện tử</div><div class="layout"><div>' + TicketCard.html(t, { actions: false }) +
        '<div class="card"><h3>Hiệu lực</h3>' + UI.alertBox(valid ? "ok" : "warn", note) + (pend ? '<a class="btn acc" href="#/pay/' + t.orderId + '">Tiếp tục thanh toán</a>' : "") + '<dl class="kv"><dt>Ngày đi</dt><dd>' + UI.fmtDate(t.travelDate) + "</dd><dt>Phạm vi</dt><dd>" + (t.type === "DAY" ? "Không giới hạn lượt trên " : "Một lượt trên ") + esc(LM[t.lineId].short) + "</dd><dt>Giờ vận hành</dt><dd>05:30 – 22:00</dd></dl></div></div>" +
        '<aside class="aside"><div class="card"><h3>Đơn hàng</h3><dl class="kv"><dt>Mã đơn</dt><dd>#' + t.orderId + "</dd><dt>Mã đặt chỗ</dt><dd><a href=\"#/order/" + t.orderId + "\">" + esc(o ? o.bookRef : "—") + "</a></dd><dt>Ngày đặt</dt><dd>" + UI.fmtDateTime(t.createdAt) + "</dd><dt>Thanh toán</dt><dd>" + esc(o ? (C.PAY_METHODS[o.method] || o.method) : "—") + '</dd></dl><div class="stack no-print" style="margin-top:14px"><button class="btn" id="pr" style="width:100%">In vé</button>' + (valid ? '<button class="btn ghost" id="dl" style="width:100%">Tải vé về (SVG)</button>' : '') + '' + (valid || pend ? '<button class="btn danger" id="cn" style="width:100%">' + (pend ? "Hủy đơn" : "Hủy vé") + "</button>" : "") + "</div></div></aside></div></div>";
    },
    mount(root, ctx) {
      const pr = root.querySelector("#pr"); if (pr) pr.onclick = () => Parts.print();
      const dl = root.querySelector("#dl"); if (dl) dl.onclick = () => { const t = ctx.svc.myTicket(ctx.parts[1]); const q = MetroQR.svg(t.qr, { px: 6, margin: 2 }), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([q], { type: "image/svg+xml" })); a.download = "ve-" + t.code + ".svg"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
      const cn = root.querySelector("#cn"); if (!cn) return;
      cn.onclick = async () => {
        const t = ctx.svc.myTicket(ctx.parts[1]);
        if (!(await UI.confirmDialog({ title: "Hủy vé " + t.code + "?", body: "<p>" + (t.status === "PENDING" ? "Toàn bộ đơn chờ thanh toán này sẽ bị hủy. Nếu bạn đã chuyển khoản, vui lòng liên hệ hotline." : "Vé sẽ không còn hiệu lực." + (t.price ? " Số tiền " + fmt(t.price) + " được hoàn về phương thức thanh toán ban đầu." : "")) + "</p><p>Thao tác này không thể hoàn tác.</p>", ok: "Hủy vé", cancel: "Giữ vé", danger: true }))) return;
        try { ctx.svc.cancel(t.code); ctx.app.save(); UI.toast("Đã hủy vé " + t.code); } catch (e) { UI.toast(e.message, "err"); }
        ctx.app.rerender();
      };
    }
  };
})();
