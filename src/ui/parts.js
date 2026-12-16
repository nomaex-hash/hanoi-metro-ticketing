/* Thành phần dùng lại: bảng tìm vé (Search), sơ đồ tuyến (Diagram), thẻ vé (TicketCard) */
(function () {
  const { esc, fmt, icon } = UI, C = MetroCore;
  const color = (id) => MetroData.LINE_META[id].color;
  const today = () => new Date();

  const Diagram = {
    html(lineId, { range, sel, closedFn, interactive = true } = {}) {
      const L = C.LINES[lineId], [a, b] = range || [-1, -1];
      return '<div class="diagram"><div class="dg" style="--c:' + color(lineId) + '" role="list" aria-label="Sơ đồ ' + esc(MetroData.LINE_META[lineId].short) + '">' +
        L.stations.map((n, i) => {
          const cls = ["dg-st"]; if (i === 0 || i === L.stations.length - 1) cls.push("term");
          if (sel === n) cls.push("sel"); if (a >= 0 && i >= Math.min(a, b) && i <= Math.max(a, b)) cls.push("range");
          if (closedFn && closedFn(n)) cls.push("closed");
          return "<" + (interactive ? "button" : "div") + ' class="' + cls.join(" ") + '" role="listitem" data-st="' + esc(n) + '"' + (interactive ? ' aria-label="Ga ' + esc(n) + ', xem chi tiết"' : "") + "><i></i><span>" + esc(n) + "</span><small>" + String(i + 1).padStart(2, "0") + "</small></" + (interactive ? "button" : "div") + ">";
        }).join("") + "</div></div>";
    }
  };

  /* Bảng tìm vé. v = {line, from, to, date, type, qty} */
  const Search = {
    defaults() { return { line: "2A", from: "Cát Linh", to: "Yên Nghĩa", date: UI.isoDate(today()), type: "SINGLE", qty: 1 }; },
    maxDate() { const d = today(); d.setDate(d.getDate() + C.MAX_ADVANCE_DAYS); return UI.isoDate(d); },
    stationOpts(app, line, sel) {
      return C.LINES[line].stations.map((s) => { const open = app.svc.isStationOpen(line, s);
        return '<option value="' + esc(s) + '"' + (s === sel ? " selected" : "") + (open ? "" : " disabled") + ">" + esc(s) + (open ? "" : " (tạm đóng)") + "</option>"; }).join("");
    },
    html(app, v, id = "sp") {
      const L = C.LINES;
      return '<form class="card" id="' + id + '" novalidate aria-label="Tìm vé"><div class="sgrid">' +
        '<div class="field"><label for="' + id + '-line">Tuyến</label><select class="input" id="' + id + '-line">' + MetroData.lineList().map((l) => '<option value="' + l.id + '"' + (l.id === v.line ? " selected" : "") + ">" + esc(l.name.replace("Tuyến ", "")) + "</option>").join("") + "</select></div>" +
        '<div class="field"><label for="' + id + '-from">Ga đi</label><select class="input" id="' + id + '-from">' + Search.stationOpts(app, v.line, v.from) + "</select></div>" +
        '<button type="button" class="swap" id="' + id + '-swap" aria-label="Đổi chiều ga đi và ga đến">' + icon("swap", 20) + "</button>" +
        '<div class="field"><label for="' + id + '-to">Ga đến</label><select class="input" id="' + id + '-to">' + Search.stationOpts(app, v.line, v.to) + "</select></div>" +
        '<div class="field"><label for="' + id + '-date">Ngày đi</label><input class="input" type="date" id="' + id + '-date" value="' + esc(v.date) + '" min="' + UI.isoDate(today()) + '" max="' + Search.maxDate() + '"></div></div>' +
        '<div class="sfoot"><div class="field" style="flex:1;min-width:260px"><span class="lbl">Loại vé</span><div class="seg" role="radiogroup" aria-label="Loại vé">' +
        [["SINGLE", "Vé lượt", "Một hành trình"], ["DAY", "Vé ngày", fmt(C.DAY_PASS) + " · không giới hạn lượt"]].map(([k, t, s]) => '<label class="opt"><input type="radio" name="' + id + '-type" value="' + k + '"' + (v.type === k ? " checked" : "") + "><span><b>" + t + "</b><small>" + s + "</small></span></label>").join("") + "</div></div>" +
        '<div class="field" style="width:130px"><label for="' + id + '-qty">Hành khách</label><select class="input" id="' + id + '-qty">' + Array.from({ length: C.MAX_QTY }, (_, i) => '<option value="' + (i + 1) + '"' + (v.qty === i + 1 ? " selected" : "") + ">" + (i + 1) + "</option>").join("") + '</select></div>' +
        '<button class="btn acc lg" type="submit">Tìm vé</button></div><div id="' + id + '-err" aria-live="polite"></div></form>';
    },
    /* Trả về lỗi (chuỗi) hoặc "" nếu hợp lệ */
    validate(app, v) {
      try {
        if (!v.date) return "Vui lòng chọn ngày đi";
        C.validateTravelDate(UI.parseIso(v.date), today());
        app.svc.assertTravelable(v.line, v.from, v.to);
        if (!Number.isInteger(v.qty) || v.qty < 1 || v.qty > C.MAX_QTY) return "Số hành khách từ 1 đến " + C.MAX_QTY;
        return "";
      } catch (e) { return e.message; }
    },
    read(root, id) {
      const g = (s) => root.querySelector("#" + id + "-" + s);
      return { line: g("line").value, from: g("from").value, to: g("to").value, date: g("date").value, qty: Number(g("qty").value), type: (root.querySelector("[name=" + id + "-type]:checked") || {}).value || "SINGLE" };
    },
    mount(root, app, id, onSubmit) {
      const f = root.querySelector("#" + id), g = (s) => f.querySelector("#" + id + "-" + s), errBox = f.querySelector("#" + id + "-err");
      const show = (m) => { errBox.innerHTML = m ? UI.alertBox("err", m) : ""; };
      g("line").onchange = () => { const L = C.LINES[g("line").value], open = L.stations.filter((s) => app.svc.isStationOpen(L.id, s));
        const fill = (el, val) => { el.innerHTML = Search.stationOpts(app, L.id, val); }; fill(g("from"), open[0]); fill(g("to"), open[open.length - 1]); show(""); };
      g("swap").onclick = () => { const a = g("from").value, b = g("to").value; g("from").value = b; g("to").value = a; g("swap").classList.toggle("spin"); show(""); };
      for (const s of ["from", "to", "date"]) g(s).onchange = () => { const v = Search.read(f, id); show(v.from === v.to ? "Ga đi và ga đến phải khác nhau" : ""); };
      f.onsubmit = (e) => { e.preventDefault(); const v = Search.read(f, id), m = Search.validate(app, v); show(m); if (!m) onSubmit(v); };
    }
  };

  const TicketCard = {
    html(t, { actions = true } = {}) {
      const L = C.LINES[t.lineId];
      return '<article class="tk" style="--c:' + color(t.lineId) + '"><div class="bar"></div><div class="main"><div class="row between"><span class="mut">' + esc(MetroData.LINE_META[t.lineId].short + " · " + (t.type === "DAY" ? "Vé ngày" : "Vé lượt") + (t.leg === "RETURN" ? " · Chiều về" : t.leg === "OUT" ? " · Chiều đi" : "")) + "</span>" + UI.badge(t.status) + "</div>" +
        '<div class="tk-route">' + esc(t.from) + ' <span aria-label="đến">→</span> ' + esc(t.to) + "</div>" +
        '<dl class="kv"><dt>Hành khách</dt><dd>' + esc(t.passengerName || "—") + (t.age != null ? " (" + t.age + " tuổi)" : "") + "</dd><dt>Ngày đi</dt><dd>" + UI.fmtDate(t.travelDate) + "</dd><dt>Giá vé</dt><dd>" + fmt(t.price) + "</dd><dt>Số trạm</dt><dd>" + C.countStops(t.lineId, t.from, t.to) + "</dd></dl>" +
        (actions ? '<div class="row no-print" style="margin-top:14px"><a class="btn sm" href="#/ticket/' + t.code + '">Chi tiết</a></div>' : "") + '</div><div class="stub"><div class="mut">Mã vé</div><div class="tk-code">' + esc(t.code) + '</div>' + (t.qr ? '<div class="qr" role="img" aria-label="Mã QR của vé ' + esc(t.code) + '">' + MetroQR.svg(t.qr, { px: 4, margin: 2 }) + '</div><div class="noqr">Quét mã QR tại cổng soát vé</div>' : '<div class="noqr">' + (t.status === "PENDING" ? "Chưa thanh toán – chưa có mã QR" : t.status === "ACTIVE" ? "" : "Mã QR không còn hiệu lực") + '</div>') + '</div></article>';
    }
  };
  const bankBox = (info, ref, amount) => info
    ? '<div class="bank"><h3 style="margin-top:0">Thông tin chuyển khoản</h3><dl class="kv"><dt>Ngân hàng</dt><dd>' + esc(info.bank) + '</dd><dt>Số tài khoản</dt><dd class="copy">' + esc(info.accountNo) + '</dd><dt>Chủ tài khoản</dt><dd>' + esc(info.accountName) + '</dd><dt>Số tiền</dt><dd>' + fmt(amount) + '</dd><dt>Nội dung</dt><dd class="copy">' + esc(ref) + '</dd></dl><p class="mut" style="margin:10px 0 0">Vui lòng nhập đúng nội dung chuyển khoản để được xác nhận nhanh. Vé có hiệu lực sau khi chúng tôi nhận được tiền.</p></div>'
    : UI.alertBox("warn", "Thông tin chuyển khoản chưa sẵn sàng. Vui lòng liên hệ hotline " + MetroData.HOTLINE + ".");
  /* In: chờ trình duyệt vẽ xong khung hình hiện tại rồi mới mở hộp thoại in để không bị giật */
  // In qua iframe ẩn chỉ chứa vé → không phải dựng lại cả trang (nhanh, không giật)
  const print = () => {
    const parts = Array.from(document.querySelectorAll("main .print-only, main .tk"));
    if (!parts.length) { window.print(); return; }
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    const done = () => setTimeout(() => f.remove(), 500);
    f.onload = () => {
      const w = f.contentWindow; if (!w) return;
      w.onafterprint = done;
      setTimeout(() => { w.focus(); w.print(); setTimeout(done, 60000); }, 50);
    };
    f.srcdoc = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="css/app.css"></head><body style="background:#fff"><div class="wrap page" style="padding:0">' + parts.map((p) => p.outerHTML).join("") + "</div></body></html>";
    document.body.appendChild(f);
  };
  window.Parts = { print, bankBox, Diagram, Search, TicketCard, color };
})();
