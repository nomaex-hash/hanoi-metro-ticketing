/* Trang công khai: Trang chủ, Tuyến & ga, Bảng giá, Hỗ trợ */
(function () {
  const { esc, fmt, icon } = UI, C = MetroCore, { Diagram, Search } = Parts, LM = MetroData.LINE_META;
  const bookUrl = (v) => "booking?" + new URLSearchParams({ line: v.line, from: v.from, to: v.to, date: v.date, type: v.type, qty: v.qty, go: 1 });
  const faqHtml = (n) => MetroData.FAQ.slice(0, n).map(([q, a]) => '<details class="faq"><summary>' + esc(q) + "</summary><p>" + esc(a) + "</p></details>").join("");
  const fareBandText = (b) => b.max === Infinity ? "từ " + b.min + " trạm" : b.min === b.max ? b.min + " trạm" : b.min + " – " + b.max + " trạm";

  /* ---------- Trang chủ ---------- */
  const SUGGEST = [["2A", "Cát Linh", "Hà Đông"], ["2A", "Cát Linh", "Thượng Đình"], ["2A", "Hà Đông", "Yên Nghĩa"], ["3", "Nhổn", "Cầu Giấy"], ["3", "Cầu Diễn", "Chùa Hà"], ["3", "Nhổn", "Phú Diễn"]];
  App.pages.home = {
    title: "Đặt vé tàu điện Hà Nội",
    render({ app }) {
      const v = Search.defaults(), nSt = MetroData.lineList().reduce((a, l) => a + l.stations.length, 0);
      return '<section class="hero"><div class="wrap"><div class="kicker" style="color:#5eead4">Tuyến 2A · Tuyến 3</div><h1>Đi tàu điện Hà Nội, đặt vé trong vài bước</h1><p>Chọn ga đi, ga đến và ngày đi để xem giá vé theo số trạm, rồi nhận mã vé điện tử ngay trên tài khoản của bạn.</p>' +
        '<div class="stats"><div><b>2</b><span>tuyến khai thác</span></div><div><b>' + nSt + '</b><span>nhà ga</span></div><div><b>6 – 10 phút</b><span>giãn cách chạy tàu</span></div></div></div></section>' +
        '<div class="search"><div class="wrap">' + Search.html(app, v, "sp") + "</div></div>" +
        '<section class="sec"><div class="wrap"><div class="sec-h"><div class="kicker">Gợi ý hành trình</div><h2>Hành trình thường gặp</h2><p>Chọn nhanh một hành trình; giá tính theo số trạm theo biểu giá hiện hành.</p></div><div class="grid g3">' +
        SUGGEST.map(([l, a, b], i) => { const q = C.quote({ lineId: l, from: a, to: b, type: "SINGLE", qty: 1, age: 30 });
          return '<button class="route" data-sg="' + i + '"><span><b><span class="dot" style="background:' + LM[l].color + '"></span>' + esc(a) + " → " + esc(b) + '</b><span class="mut">' + LM[l].short + " · " + q.stops + " trạm · ~" + q.minutes + ' phút</span></span><span class="p num">' + fmt(q.lines[0].price) + "</span></button>"; }).join("") + "</div></div></section>" +
        '<section class="sec" style="background:#fff"><div class="wrap"><div class="sec-h"><div class="kicker">Mạng lưới</div><h2>Tuyến và nhà ga</h2></div><div class="grid g2">' +
        MetroData.lineList().map((l) => '<div class="card flat"><h3><span class="dot" style="background:' + LM[l.id].color + '"></span>' + esc(l.name) + '</h3><p class="mut">' + l.stations.length + " ga · " + l.km + " km · 05:30 – 22:00</p>" + Diagram.html(l.id, { interactive: false }) + '<a class="btn ghost sm" href="#/lines?line=' + l.id + '">Xem chi tiết tuyến</a></div>').join("") + "</div></div></section>" +
        '<section class="sec"><div class="wrap"><div class="sec-h"><div class="kicker">Giá vé</div><h2>Biểu giá theo số trạm</h2></div><div class="grid g4">' +
        C.FARE_BANDS.map((b) => '<div class="card flat"><div class="mut">Vé lượt · ' + fareBandText(b) + '</div><div class="price big num">' + fmt(b.price) + "</div></div>").join("") +
        '<div class="card flat"><div class="mut">Vé ngày · không giới hạn lượt</div><div class="price big num">' + fmt(C.DAY_PASS) + '</div></div></div><p class="mut" style="margin-top:12px">Trẻ em dưới ' + C.FREE_AGE + ' tuổi được miễn phí vé lượt. <a href="#/pricing">Xem quy tắc tính giá</a></p></div></section>' +
        '<section class="sec" style="background:#fff"><div class="wrap"><div class="sec-h"><div class="kicker">Vì sao chọn đặt vé trực tuyến</div><h2>Tiện lợi, rõ ràng</h2></div><div class="grid g4">' +
        [["ticket", "Mã vé điện tử", "Nhận mã vé HNM-XXXXXX ngay sau khi đặt, xem lại bất cứ lúc nào trong tài khoản."], ["clock", "Giá minh bạch", "Giá tính tự động theo số trạm; xem tổng tiền trước khi thanh toán."], ["shield", "Hủy vé linh hoạt", "Hủy vé còn hiệu lực ngay trên tài khoản."], ["wallet", "Theo dõi giao dịch", "Lịch sử đơn hàng và giao dịch rõ ràng, tách biệt trạng thái đặt vé và thanh toán."]]
          .map(([i, t, d]) => '<div><div class="ico">' + icon(i) + "</div><h3>" + t + "</h3><p class=\"mut\">" + d + "</p></div>").join("") + "</div></div></section>" +
        '<section class="sec"><div class="wrap"><div class="sec-h"><div class="kicker">Hướng dẫn</div><h2>Đặt vé trong 4 bước</h2></div><ol class="steps">' +
        [["Tìm vé", "Chọn tuyến, ga đi, ga đến và ngày đi."], ["Chọn loại vé", "So sánh vé lượt và vé ngày, xem giá và thời gian ước tính."], ["Điền thông tin & thanh toán", "Nhập họ tên, tuổi từng hành khách; thanh toán."], ["Nhận vé", "Xem, in vé hoặc hủy trong mục Vé của tôi."]].map(([t, d]) => "<li><h3>" + t + '</h3><p class="mut">' + d + "</p></li>").join("") + "</ol></div></section>" +
        '<section class="sec" style="background:#fff"><div class="wrap" style="max-width:820px"><div class="sec-h"><div class="kicker">Câu hỏi thường gặp</div><h2>Bạn cần biết</h2></div>' + faqHtml(4) + '<a href="#/support">Xem tất cả câu hỏi →</a></div></section>' +
        '<section class="sec"><div class="wrap"><div class="cta"><div><h3>Cần hỗ trợ?</h3><p>Hotline ' + MetroData.HOTLINE + " · 05:30 – 22:00 hằng ngày</p></div><a class=\"btn acc\" href=\"#/support\">Trung tâm hỗ trợ</a></div></div></section>";
    },
    mount(root, ctx) {
      Search.mount(root, ctx.app, "sp", (v) => ctx.app.go(bookUrl(v)));
      root.querySelectorAll("[data-sg]").forEach((b) => b.onclick = () => { const [l, a, z] = SUGGEST[b.dataset.sg]; ctx.app.go(bookUrl({ ...Search.defaults(), line: l, from: a, to: z })); });
    }
  };

  /* ---------- Tuyến & ga ---------- */
  App.pages.lines = {
    title: "Tuyến & nhà ga",
    render({ query, app }) {
      const id = C.LINES[query.line] ? query.line : "2A", L = C.LINES[id], open = !app.svc.publicConfig().closedLines[id];
      return '<div class="pagehead"><div class="wrap"><h1>Tuyến & nhà ga</h1><p>Sơ đồ tuyến, danh sách ga, mã ga và địa chỉ. Chọn một ga để xem chi tiết.</p></div></div><div class="wrap page">' +
        '<div class="tabs" role="tablist" aria-label="Chọn tuyến">' + MetroData.lineList().map((l) => '<button role="tab" aria-selected="' + (l.id === id) + '" data-line="' + l.id + '"><span class="dot" style="background:' + LM[l.id].color + '"></span>' + esc(l.name) + "</button>").join("") + "</div>" +
        '<div class="card"><div class="row between"><div><h2 style="margin:0">' + esc(l_name(L)) + '</h2><p class="mut" style="margin:4px 0 0">' + L.stations.length + " ga · " + L.km + " km · 05:30 – 22:00 · giãn cách " + LM[id].headway + "</p></div>" + UI.badge(open ? "open" : "closed") + "</div>" +
        '<div id="dg">' + Diagram.html(id, { closedFn: (n) => !app.svc.isStationOpen(id, n) }) + '</div><div id="sd" aria-live="polite"><p class="mut">Chọn một ga trên sơ đồ để xem chi tiết.</p></div></div>' +
        '<h2 style="margin-top:34px">Danh bạ nhà ga</h2><div id="dir"></div></div>';
    },
    mount(root, ctx) {
      const { app, query } = ctx, id = C.LINES[query.line] ? query.line : "2A";
      root.querySelectorAll("[data-line]").forEach((b) => b.onclick = () => app.go("lines?line=" + b.dataset.line));
      const sd = root.querySelector("#sd"), all = MetroData.stations();
      const show = (name) => {
        const s = all.find((x) => x.lineId === id && x.name === name), L = C.LINES[id], i = s.order - 1, st = app.svc.isStationOpen(id, name);
        root.querySelectorAll(".dg-st").forEach((b) => b.classList.toggle("sel", b.dataset.st === name));
        const q = (k, n) => "booking?" + new URLSearchParams({ line: id, [k]: n });
        sd.innerHTML = '<div class="card flat" style="margin-top:14px;background:var(--pri-soft);border-color:#c9d8ef"><div class="row between"><h3 style="margin:0">Ga ' + esc(name) + "</h3>" + UI.badge(st ? "open" : "closed") + '</div><dl class="kv" style="margin-top:10px"><dt>Mã ga</dt><dd>' + s.code + "</dd><dt>Địa chỉ</dt><dd>" + esc(s.address) + "</dd><dt>Thứ tự</dt><dd>" + s.order + "/" + L.stations.length + (s.terminal ? " · ga đầu/cuối" : "") + "</dd><dt>Ga kế tiếp</dt><dd>" +
          (i > 0 ? "← " + esc(L.stations[i - 1]) : "") + (i > 0 && i < L.stations.length - 1 ? " · " : "") + (i < L.stations.length - 1 ? esc(L.stations[i + 1]) + " →" : "") + '</dd></dl><div class="row" style="margin-top:12px"><a class="btn sm" href="#/' + q("from", name) + '">Đi từ ga này</a><a class="btn ghost sm" href="#/' + q("to", name) + '">Đến ga này</a></div></div>';
      };
      root.querySelector("#dg").onclick = (e) => { const b = e.target.closest("[data-st]"); if (b) show(b.dataset.st); };
      UI.dataTable(root.querySelector("#dir"), {
        rows: all.map((s) => ({ ...s, status: app.svc.isStationOpen(s.lineId, s.name) ? "open" : "closed" })),
        cols: [{ key: "lineId", label: "Tuyến", sort: true, render: (r) => '<span class="dot" style="background:' + LM[r.lineId].color + '"></span>' + LM[r.lineId].short }, { key: "order", label: "STT", sort: true, cls: "num" }, { key: "code", label: "Mã ga", sort: true }, { key: "name", label: "Tên ga", sort: true, render: (r) => "<b>Ga " + esc(r.name) + "</b>" }, { key: "address", label: "Địa chỉ" }, { key: "status", label: "Trạng thái", render: (r) => UI.badge(r.status) }],
        search: ["name", "code", "address"], filters: [{ label: "Tuyến", get: (r) => r.lineId, options: MetroData.LINE_IDS.map((k) => [k, LM[k].short]) }, { label: "Trạng thái", get: (r) => r.status, options: [["open", "Hoạt động"], ["closed", "Tạm đóng"]] }], pageSize: 10, empty: "Không có ga nào khớp bộ lọc."
      });
    }
  };
  const l_name = (L) => L.name;

  /* ---------- Bảng giá ---------- */
  App.pages.pricing = {
    title: "Bảng giá vé",
    render({ app }) {
      const v = Search.defaults();
      return '<div class="pagehead"><div class="wrap"><h1>Bảng giá vé</h1><p>Giá vé lượt tính theo số trạm giữa hai ga; vé ngày dùng không giới hạn lượt trong ngày trên một tuyến.</p></div></div><div class="wrap page"><div class="layout"><div>' +
        '<div class="card"><h2>Loại vé</h2><div class="grid g2"><div class="card flat"><h3>Vé lượt</h3><p class="mut">Một hành trình giữa hai ga cùng tuyến. Chuyển sang “Đã sử dụng” sau lần quét hợp lệ tại cổng.</p></div><div class="card flat"><h3>Vé ngày</h3><p class="mut">Đi không giới hạn số lượt trong ngày đi đã chọn, trên một tuyến. Giá cố định ' + fmt(C.DAY_PASS) + ".</p></div></div></div>" +
        '<div class="card"><h2>Biểu giá vé lượt</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Số trạm</th><th>Ví dụ (Tuyến 2A)</th><th class="right">Giá</th></tr></thead><tbody>' +
        C.FARE_BANDS.map((b) => "<tr><td>" + fareBandText(b) + "</td><td>" + EXAMPLE(b) + '</td><td class="right price num">' + fmt(b.price) + "</td></tr>").join("") +
        '<tr><td>Vé ngày</td><td>Không giới hạn lượt, một tuyến</td><td class="right price num">' + fmt(C.DAY_PASS) + "</td></tr><tr><td>Trẻ em dưới " + C.FREE_AGE + ' tuổi</td><td>Vé lượt và vé ngày</td><td class="right price num">' + fmt(0) + "</td></tr></tbody></table></div>" +
        '<p class="mut" style="margin-top:10px">“Số trạm” là số khoảng giữa hai ga (Cát Linh → La Thành = 1 trạm). </p></div>' +
        '<div class="card"><h2>So sánh vé lượt và vé ngày</h2><div id="cmp"></div></div>' +
        '<div class="card"><h2>Điều kiện áp dụng</h2><ul style="margin:0;padding-left:20px;color:var(--ink-2)"><li>Mua vé trước tối đa ' + C.MAX_ADVANCE_DAYS + " ngày; mỗi đơn tối đa " + C.MAX_QTY + " vé.</li><li>Vé chỉ có giá trị trong ngày đi đã chọn và trên tuyến đã mua.</li><li>Vé còn hiệu lực có thể hủy; vé đã dùng, hết hạn hoặc đã hủy thì không.</li><li>Giá được máy chủ dịch vụ tính lại khi đặt vé, không dựa vào số tiền hiển thị trên trình duyệt.</li></ul></div></div>" +
        '<aside class="aside"><div class="card"><h3>Tính giá nhanh</h3>' + calcHtml(app, v) + '<div id="calc-out" aria-live="polite" style="margin-top:12px"></div></div></aside></div></div>';
    },
    mount(root, ctx) {
      const svcApp = ctx.app, $ = (s) => root.querySelector(s);
      const out = () => {
        const line = $("#c-line").value, from = $("#c-from").value, to = $("#c-to").value;
        if (from === to) { $("#calc-out").innerHTML = UI.alertBox("err", "Ga đi và ga đến phải khác nhau"); $("#cmp").innerHTML = '<p class="mut">Chọn hai ga khác nhau ở khung “Tính giá nhanh”.</p>'; return; }
        const s = C.quote({ lineId: line, from, to, type: "SINGLE", qty: 1, age: 30 }), d = C.DAY_PASS, be = s.lines[0].price ? Math.ceil(d / s.lines[0].price) : 0;
        $("#calc-out").innerHTML = '<div class="sum-row"><span>Số trạm</span><b>' + s.stops + '</b></div><div class="sum-row"><span>Vé lượt</span><b class="num">' + fmt(s.lines[0].price) + '</b></div><div class="sum-row"><span>Vé ngày</span><b class="num">' + fmt(d) + '</b></div><div class="sum-row"><span>Ước tính</span><b>~' + s.minutes + ' phút</b></div><a class="btn acc" style="width:100%;margin-top:10px" href="#/booking?' + new URLSearchParams({ line, from, to, go: 1, date: UI.isoDate(new Date()), type: "SINGLE", qty: 1 }) + '">Đặt vé hành trình này</a>';
        $("#cmp").innerHTML = '<p>Với hành trình <b>' + esc(from) + " → " + esc(to) + "</b> (" + s.stops + " trạm), một lượt giá <b>" + fmt(s.lines[0].price) + "</b>. " + (be && be <= 20 ? "Vé ngày (" + fmt(d) + ") có lợi hơn khi bạn đi từ <b>" + be + " lượt</b> trở lên trong ngày." : "Vé ngày chỉ có lợi khi bạn đi rất nhiều lượt trong ngày.") + '</p><div class="hbar"><span>1 lượt</span><span class="tr"><i style="width:' + Math.min(100, s.lines[0].price / d * 100) + '%"></i></span><b class="num">' + fmt(s.lines[0].price) + '</b></div><div class="hbar"><span>2 lượt (khứ hồi)</span><span class="tr"><i style="width:' + Math.min(100, s.lines[0].price * 2 / d * 100) + '%"></i></span><b class="num">' + fmt(s.lines[0].price * 2) + '</b></div><div class="hbar"><span>Vé ngày</span><span class="tr"><i style="width:100%"></i></span><b class="num">' + fmt(d) + "</b></div>";
      };
      $("#c-line").onchange = () => { const s = C.LINES[$("#c-line").value].stations, o = (v) => s.map((n) => "<option" + (n === v ? " selected" : "") + ">" + esc(n) + "</option>").join(""); $("#c-from").innerHTML = o(s[0]); $("#c-to").innerHTML = o(s[s.length - 1]); out(); };
      $("#c-from").onchange = $("#c-to").onchange = out; out();
    }
  };
  function EXAMPLE(b) { const s = C.LINES["2A"].stations, n = Math.min(b.min, 11); return esc(s[0] + " → " + s[Math.min(n, s.length - 1)]) + " (" + Math.min(n, 11) + " trạm)"; }
  function calcHtml(app, v) {
    const o = (arr, sel) => arr.map((n) => "<option" + (n === sel ? " selected" : "") + ">" + esc(n) + "</option>").join(""), s = C.LINES["2A"].stations;
    return '<div class="field"><label for="c-line">Tuyến</label><select class="input" id="c-line">' + MetroData.lineList().map((l) => '<option value="' + l.id + '">' + esc(l.name.replace("Tuyến ", "")) + "</option>").join("") + '</select></div><div class="field"><label for="c-from">Ga đi</label><select class="input" id="c-from">' + o(s, s[0]) + '</select></div><div class="field"><label for="c-to">Ga đến</label><select class="input" id="c-to">' + o(s, s[s.length - 1]) + "</select></div>";
  }

  /* ---------- Điều khoản & Chính sách bảo mật ---------- */
  const doc = (title, sub, body) => '<div class="pagehead"><div class="wrap"><h1>' + title + "</h1><p>" + sub + '</p></div></div><div class="wrap page"><article class="card legal">' + body + '<p class="mut" style="margin-top:24px">Cập nhật lần cuối: 12/2026. Cần hỗ trợ, gọi <b>' + MetroData.HOTLINE + "</b> (05:30 – 22:00 hằng ngày).</p></article></div>";
  const sec = (h, items) => "<h2>" + h + "</h2>" + (Array.isArray(items) ? "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>" : "<p>" + items + "</p>");
  App.pages.terms = {
    title: "Điều khoản sử dụng",
    render() {
      const R = C.REFUND_REJECT_REASONS, low = (x) => x.charAt(0).toLowerCase() + x.slice(1);
      return doc("Điều khoản sử dụng", "Áp dụng khi bạn đăng ký tài khoản và mua vé trên Hanoi Metro.",
        sec("1. Tài khoản", ["Bạn cung cấp thông tin đúng sự thật và chịu trách nhiệm về hoạt động trong tài khoản của mình.", "Giữ bí mật mật khẩu và mã OTP; không chia sẻ cho bất kỳ ai, kể cả người tự xưng là nhân viên.", "Tài khoản có thể bị tạm khóa khi đăng nhập sai nhiều lần hoặc khi có dấu hiệu sử dụng bất thường."]) +
        sec("2. Đặt vé và thanh toán", ["Vé chỉ có hiệu lực (có mã QR) sau khi giao dịch thanh toán được xác nhận thành công.", "Đơn chưa thanh toán được giữ trong thời hạn thanh toán hiển thị trên màn hình; quá hạn đơn tự động hết hiệu lực và không có vé nào được phát hành.", "Với hình thức thanh toán sau, chỗ được giữ đến hạn ghi trên đơn; quá hạn đơn tự hết hiệu lực.", "Giá vé theo biểu giá đang áp dụng tại thời điểm đặt; trẻ em dưới " + C.FREE_AGE + " tuổi được miễn phí."]) +
        sec("3. Sử dụng vé", ["Vé chỉ dùng đúng ngày đi và đúng tuyến đã chọn; vé lượt chỉ dùng một lần, vé ngày dùng không giới hạn lượt trong ngày.", "Vé đã sử dụng, đã hủy hoặc quá ngày đi không còn hiệu lực. Mỗi mã QR gắn với một vé; mã bị sao chép hoặc làm giả sẽ bị từ chối ở cổng soát vé.", "Giờ tàu hiển thị là dự kiến và có thể thay đổi theo điều kiện vận hành."]) +
        sec("4. Hủy vé và hoàn tiền", ["Đơn chưa thanh toán có thể hủy miễn phí.", "Vé đã thanh toán được gửi yêu cầu hoàn tiền khi hủy; yêu cầu được quản trị viên xem xét và hoàn về phương thức thanh toán ban đầu.", "Yêu cầu hoàn tiền có thể bị từ chối khi: " + Object.entries(R).filter(([k]) => k !== "OTHER").map(([, v]) => low(v)).join("; ") + ". Lý do cụ thể được hiển thị trong chi tiết đặt chỗ của bạn."]) +
        sec("5. Trách nhiệm", "Hanoi Metro không chịu trách nhiệm về thiệt hại phát sinh do bạn để lộ thông tin đăng nhập, mã OTP hoặc mã QR của vé. Chúng tôi có thể cập nhật điều khoản này và sẽ thông báo trên website khi có thay đổi quan trọng."));
    }
  };
  App.pages.privacy = {
    title: "Chính sách bảo mật",
    render() {
      return doc("Chính sách bảo mật", "Cách chúng tôi thu thập, sử dụng và bảo vệ thông tin cá nhân của bạn.",
        sec("1. Thông tin chúng tôi thu thập", ["Thông tin tài khoản: họ tên, tên đăng nhập, email, số điện thoại, ngày sinh, giới tính, giấy tờ tùy thân (nếu bạn tự nhập).", "Thông tin đặt vé: hành trình, ngày giờ, danh sách hành khách và thông tin liên hệ.", "Thông tin giao dịch: mã giao dịch, phương thức, số tiền và trạng thái. Chúng tôi không lưu số thẻ đầy đủ, mã CVV hay mật khẩu ngân hàng của bạn."]) +
        sec("2. Mục đích sử dụng", ["Tạo và quản lý tài khoản, xác minh danh tính bằng mã OTP.", "Xử lý đơn đặt vé, thanh toán, hoàn tiền và phát hành vé điện tử.", "Hỗ trợ khách hàng, phát hiện và ngăn chặn gian lận."]) +
        sec("3. Bảo vệ thông tin", ["Mật khẩu được băm kèm muối, không lưu dạng gốc; mã OTP chỉ lưu dạng băm, có hiệu lực ngắn và giới hạn số lần nhập sai.", "Thao tác quản trị được ghi nhật ký; chỉ quản trị viên được phép xem dữ liệu khách hàng."]) +
        sec("4. Chia sẻ thông tin", "Chúng tôi không bán thông tin cá nhân. Thông tin chỉ được chia sẻ với đơn vị thanh toán để xử lý giao dịch, hoặc khi cơ quan có thẩm quyền yêu cầu theo quy định pháp luật.") +
        sec("5. Quyền của bạn", ["Xem và cập nhật thông tin tại Tài khoản → Thông tin cá nhân.", "Đổi mật khẩu tại Tài khoản → Bảo mật.", "Yêu cầu xóa tài khoản hoặc giải đáp thắc mắc qua hotline."]));
    }
  };

  /* Bấm liên kết Điều khoản / Chính sách → mở popup, không chuyển trang hay mở tab mới */
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href="#/terms"],a[href="#/privacy"]'); if (!a || e.defaultPrevented) return;
    e.preventDefault();
    const pg = App.pages[a.getAttribute("href").slice(2)], prev = document.activeElement;
    const art = new DOMParser().parseFromString(pg.render(), "text/html").querySelector(".legal");
    const scrim = document.createElement("div"); scrim.className = "scrim";
    scrim.innerHTML = '<div class="modal wide" role="dialog" aria-modal="true" aria-label="' + UI.esc(pg.title) + '" style="max-height:86vh;overflow:auto"><h2>' + UI.esc(pg.title) + '</h2><div class="legal">' + (art ? art.innerHTML : "") + '</div><div class="row" style="margin-top:16px"><button class="btn" data-x>Đóng</button></div></div>';
    const close = () => { document.removeEventListener("keydown", key, true); scrim.remove(); if (prev && prev.focus) prev.focus(); };
    const key = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } };
    scrim.addEventListener("click", (ev) => { if (ev.target === scrim || ev.target.closest("[data-x]")) close(); });
    document.addEventListener("keydown", key, true); document.body.appendChild(scrim); scrim.querySelector("[data-x]").focus();
  });

  /* ---------- Hỗ trợ ---------- */
  App.pages.support = {
    title: "Hỗ trợ",
    render() {
      return '<div class="pagehead"><div class="wrap"><h1>Trung tâm hỗ trợ</h1><p>Câu hỏi thường gặp và thông tin liên hệ.</p></div></div><div class="wrap page"><div class="layout"><div>' + faqHtml(MetroData.FAQ.length) + '</div><aside class="aside"><div class="card"><h3>Liên hệ</h3><div class="sum-row"><span>Hotline</span><b>' + MetroData.HOTLINE + '</b></div><div class="sum-row"><span>Giờ làm việc</span><b>05:30 – 22:00</b></div></div><div class="card"><h3>Thông báo vận hành</h3><p class="mut">Giờ chạy tàu 05:30 – 22:00 hằng ngày; giãn cách 6 – 10 phút/chuyến. Không có thông báo đặc biệt.</p></div></aside></div></div>';
    }
  };
})();
