/* Khu quản trị: tổng quan, hành khách, vé, giao dịch, mạng lưới, biểu giá, báo cáo, cổng soát vé (mô phỏng) */
(function () {
  const { esc, fmt } = UI, C = MetroCore, LM = MetroData.LINE_META;
  const TABS = [["", "Tổng quan"], ["users", "Hành khách"], ["tickets", "Vé"], ["transactions", "Giao dịch"], ["network", "Tuyến & ga"], ["fares", "Biểu giá"], ["reports", "Báo cáo"], ["gate", "Cổng soát vé"]];
  const guard = (fn) => { try { return fn(); } catch (e) { UI.toast(e.message, "err"); return null; } };

  function bars(map, n = 7) {
    const keys = Object.keys(map).sort().slice(-n); if (!keys.length) return UI.empty("Chưa có dữ liệu doanh thu", "Doanh thu sẽ hiển thị khi có vé được bán.");
    const max = Math.max(...keys.map((k) => map[k]), 1);
    return '<div class="bars" role="img" aria-label="Doanh thu theo ngày">' + keys.map((k) => '<div title="' + fmt(map[k]) + '"><span class="num">' + (map[k] / 1000).toFixed(0) + 'k</span><i style="height:' + Math.max(2, map[k] / max * 110) + 'px"></i><span>' + k.slice(8) + "/" + k.slice(5, 7) + "</span></div>").join("") + "</div>";
  }
  const hbars = (obj, labels, fmtv) => { const max = Math.max(...Object.values(obj), 1), ks = Object.keys(obj); return ks.length ? ks.map((k) => '<div class="hbar"><span>' + esc(labels[k] || k) + '</span><span class="tr"><i style="width:' + obj[k] / max * 100 + '%"></i></span><b class="num">' + fmtv(obj[k]) + "</b></div>").join("") : '<p class="mut">Chưa có dữ liệu.</p>'; };

  function page() {
    return {
      title: "Quản trị",
      render(ctx) {
        const tab = ctx.parts[0] === "gate" ? "gate" : ctx.parts[1] || "";
        const side = '<nav class="side" aria-label="Quản trị">' + TABS.map(([k, t]) => '<a href="#/' + (k === "gate" ? "gate" : "admin" + (k ? "/" + k : "")) + '"' + (k === tab ? ' aria-current="page"' : "") + ">" + t + "</a>").join("") + '<hr><a href="#/account">Tài khoản của tôi</a></nav>';
        const titles = Object.fromEntries(TABS); const o = ctx.svc.adminOverview();
        let body;
        if (!(tab in titles)) body = UI.empty("Không tìm thấy mục này", "", '<a class="btn" href="#/admin">Về tổng quan</a>');
        else if (tab === "") {
          const st = o.byStatus;
          body = '<h2>Tổng quan</h2><div class="grid g4"><div class="stat"><small>Doanh thu thuần (mô phỏng)</small><b>' + fmt(o.net) + "</b><span>Thu " + fmt(o.gross) + " − hoàn " + fmt(o.refunds) + '</span></div><div class="stat"><small>Đơn hàng</small><b>' + o.orders + '</b></div><div class="stat"><small>Vé đã phát hành</small><b>' + o.tickets + '</b></div><div class="stat"><small>Hành khách</small><b>' + o.users + '</b><span>' + o.failedPayments + ' thanh toán thất bại</span></div></div>' +
            '<div class="grid g2" style="margin-top:18px"><div class="card"><h3>Doanh thu theo ngày đặt (7 ngày gần nhất)</h3>' + bars(o.byDay) + '</div><div class="card"><h3>Vé theo trạng thái</h3>' + hbars(st, UI.LABELS, String) + "<h3 style=\"margin-top:18px\">Doanh thu theo tuyến</h3>" + hbars(Object.fromEntries(Object.entries(o.byLine).map(([k, v]) => [k, v.revenue])), Object.fromEntries(MetroData.LINE_IDS.map((k) => [k, LM[k].short])), fmt) + "</div></div>";
        } else body = "<h2>" + titles[tab] + '</h2><div id="tb"></div>' + (tab === "fares" ? '<div id="fares"></div>' : "");
        return '<div class="pagehead"><div class="wrap"><h1>Quản trị hệ thống</h1><p>Dữ liệu demo lưu trong trình duyệt; mọi thao tác đều được kiểm tra quyền quản trị ở lớp dịch vụ.</p></div></div><div class="wrap page"><div class="dash">' + side + "<div>" + body + "</div></div></div>";
      },
      mount(root, ctx) {
        const { svc, app } = ctx, tab = ctx.parts[0] === "gate" ? "gate" : ctx.parts[1] || "", tb = root.querySelector("#tb"); if (!tb) return;
        const done = (m) => { app.save(); if (m) UI.toast(m); app.rerender(); };
        if (tab === "users") {
          UI.dataTable(tb, { rows: svc.adminUsers(), cols: [{ key: "name", label: "Họ tên", sort: true }, { key: "email", label: "Email", sort: true }, { key: "role", label: "Vai trò", render: (r) => (r.role === "admin" ? "Quản trị" : "Hành khách") }, { key: "createdAt", label: "Ngày tạo", sort: true, render: (r) => (r.createdAt ? UI.fmtDate(r.createdAt) : "—") }, { key: "tickets", label: "Vé", sort: true, cls: "num" }, { key: "spent", label: "Đã chi", sort: true, cls: "num", render: (r) => fmt(r.spent) }, { label: "Trạng thái", value: (r) => (r.disabled ? "Khóa" : "Hoạt động"), render: (r) => UI.badge(r.disabled ? "closed" : "open") }, { label: "", noCsv: true, render: (r) => r.role === "admin" ? "" : '<button class="btn ghost sm" data-act="lock" data-id="' + r.id + '">' + (r.disabled ? "Mở khóa" : "Khóa") + "</button>" }],
            search: ["name", "email"], filters: [{ label: "Vai trò", get: (r) => r.role, options: [["passenger", "Hành khách"], ["admin", "Quản trị"]] }], pageSize: 10, csv: "hanh-khach.csv",
            actions: async (a, id) => { const u = svc.adminUsers().find((x) => x.id === +id); if (!(await UI.confirmDialog({ title: (u.disabled ? "Mở khóa " : "Khóa ") + u.email + "?", body: "<p>" + (u.disabled ? "Người dùng sẽ đăng nhập lại được." : "Người dùng sẽ không thể đăng nhập. Vé đã mua vẫn được giữ nguyên.") + "</p>", ok: u.disabled ? "Mở khóa" : "Khóa tài khoản", danger: !u.disabled }))) return; if (guard(() => svc.adminSetUserDisabled(+id, !u.disabled)) !== undefined) done("Đã cập nhật tài khoản"); } });
        } else if (tab === "tickets") {
          UI.dataTable(tb, { rows: svc.adminTickets(), cols: [{ key: "code", label: "Mã vé", sort: true, cls: "num", render: (r) => "<b>" + r.code + "</b>" }, { key: "owner", label: "Chủ vé", sort: true }, { key: "passengerName", label: "Hành khách" }, { label: "Hành trình", value: (r) => r.lineId + ": " + r.from + " → " + r.to }, { key: "travelDate", label: "Ngày đi", sort: true, render: (r) => UI.fmtDate(r.travelDate) }, { key: "price", label: "Giá", sort: true, cls: "num", render: (r) => fmt(r.price) }, { key: "status", label: "Trạng thái", sort: true, render: (r) => UI.badge(r.status) }, { label: "", noCsv: true, render: (r) => (r.status === "ACTIVE" ? '<button class="btn danger sm" data-act="cancel" data-id="' + r.code + '">Hủy vé</button>' : "") }],
            search: ["code", "owner", "passengerName", "from", "to"], filters: [{ label: "Trạng thái", get: (r) => r.status, options: Object.entries(UI.LABELS).slice(0, 4) }, { label: "Tuyến", get: (r) => r.lineId, options: MetroData.LINE_IDS.map((k) => [k, LM[k].short]) }], pageSize: 10, csv: "ve.csv",
            actions: async (a, id) => { if (!(await UI.confirmDialog({ title: "Hủy vé " + id + "?", body: "<p>Vé sẽ bị hủy và hoàn tiền mô phỏng cho chủ vé.</p>", ok: "Hủy vé", danger: true }))) return; if (guard(() => svc.adminCancelTicket(id))) done("Đã hủy vé " + id); } });
        } else if (tab === "transactions") {
          UI.dataTable(tb, { rows: svc.adminTransactions(), cols: [{ key: "ref", label: "Mã giao dịch", sort: true }, { key: "createdAt", label: "Thời gian", sort: true, render: (r) => UI.fmtDateTime(r.createdAt) }, { key: "owner", label: "Người dùng", sort: true }, { key: "orderId", label: "Đơn", render: (r) => (r.orderId ? "#" + r.orderId : "—") }, { key: "amount", label: "Số tiền", sort: true, cls: "num", render: (r) => fmt(r.amount) }, { label: "Phương thức", value: (r) => C.PAY_METHODS[r.method] || r.method }, { key: "status", label: "Trạng thái", sort: true, render: (r) => UI.badge(r.status) }],
            search: ["ref", "owner"], filters: [{ label: "Trạng thái", get: (r) => r.status, options: [["SUCCESS", "Thành công"], ["FAILED", "Thất bại"], ["REFUNDED", "Hoàn tiền"], ["FREE", "Miễn phí"]] }], pageSize: 10, csv: "giao-dich.csv" });
        } else if (tab === "network") {
          tb.innerHTML = MetroData.lineList().map((l) => { const open = !svc.s.config.closedLines[l.id];
            return '<div class="card"><div class="row between"><h3 style="margin:0"><span class="dot" style="background:' + LM[l.id].color + '"></span>' + esc(l.name) + "</h3><span class=\"row\">" + UI.badge(open ? "open" : "closed") + '<button class="btn ghost sm" data-line="' + l.id + '">' + (open ? "Tạm ngừng tuyến" : "Mở lại tuyến") + '</button></span></div><div class="tbl-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th>Mã ga</th><th>Tên ga</th><th>Trạng thái</th><th></th></tr></thead><tbody>' +
              MetroData.stations().filter((s) => s.lineId === l.id).map((s) => { const o = svc.s.config.closedStations[l.id + "|" + s.name] ? false : true; return "<tr><td>" + s.code + "</td><td><b>" + esc(s.name) + "</b></td><td>" + UI.badge(o ? "open" : "closed") + '</td><td class="right"><button class="btn ghost sm" data-st="' + esc(s.name) + '" data-ln="' + l.id + '">' + (o ? "Đóng ga" : "Mở ga") + "</button></td></tr>"; }).join("") + "</tbody></table></div></div>"; }).join("") + '<p class="mut" style="margin-top:12px">Ga hoặc tuyến tạm đóng sẽ bị chặn khi đặt vé mới. Việc thêm/xóa tuyến và ga cần mở rộng mô hình dữ liệu (chưa hỗ trợ trong bản demo).</p>';
          tb.onclick = async (e) => {
            const l = e.target.closest("[data-line]"), s = e.target.closest("[data-st]");
            if (l) { const open = !!svc.s.config.closedLines[l.dataset.line]; if (!open && !(await UI.confirmDialog({ title: "Tạm ngừng tuyến " + l.dataset.line + "?", body: "<p>Khách sẽ không đặt được vé mới cho tuyến này. Vé đã bán không bị ảnh hưởng.</p>", ok: "Tạm ngừng", danger: true }))) return; guard(() => svc.adminSetLineOpen(l.dataset.line, open)); done("Đã cập nhật tuyến"); }
            if (s) { const open = !!svc.s.config.closedStations[s.dataset.ln + "|" + s.dataset.st]; guard(() => svc.adminSetStationOpen(s.dataset.ln, s.dataset.st, open)); done("Đã cập nhật ga " + s.dataset.st); }
          };
        } else if (tab === "fares") {
          let f = C.currentFares();
          const draw = () => { tb.innerHTML = '<div class="card"><p class="mut">Biểu giá được dùng cho mọi lần tính giá và đặt vé mới; vé đã bán giữ nguyên giá.</p><form id="ff" novalidate><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Từ trạm</th><th>Đến trạm</th><th>Giá vé lượt (đ)</th></tr></thead><tbody>' + f.bands.map((b, i) => "<tr><td>" + b.min + '</td><td>' + (i === f.bands.length - 1 ? "trở lên" : '<input class="input" style="width:90px" type="number" min="' + b.min + '" data-max="' + i + '" value="' + b.max + '" aria-label="Đến trạm, khung ' + (i + 1) + '">') + '</td><td><input class="input" style="width:130px" type="number" min="0" step="500" data-price="' + i + '" value="' + b.price + '" aria-label="Giá khung ' + (i + 1) + '"></td></tr>').join("") + '</tbody></table></div><div class="field" style="max-width:240px;margin-top:14px"><label for="dp">Giá vé ngày (đ)</label><input class="input" id="dp" type="number" min="0" step="500" value="' + f.dayPass + '"></div><div id="fe" aria-live="polite"></div><div class="row"><button class="btn" type="submit">Lưu biểu giá</button><button type="button" class="btn ghost" data-add>Thêm khung</button><button type="button" class="btn ghost" data-del' + (f.bands.length < 2 ? " disabled" : "") + '>Xóa khung cuối</button><button type="button" class="btn danger" data-reset>Khôi phục mặc định</button></div></form></div>'; };
          const sync = () => { tb.querySelectorAll("[data-max]").forEach((i) => (f.bands[+i.dataset.max].max = i.value === "" ? NaN : +i.value)); tb.querySelectorAll("[data-price]").forEach((i) => (f.bands[+i.dataset.price].price = i.value === "" ? NaN : +i.value)); f.dayPass = +tb.querySelector("#dp").value; };
          draw();
          tb.onclick = async (e) => {
            if (e.target.closest("[data-add]")) { sync(); const l = f.bands[f.bands.length - 1]; l.max = l.min + 2; f.bands.push({ min: l.max + 1, max: null, price: l.price }); draw(); }
            if (e.target.closest("[data-del]")) { sync(); f.bands.pop(); f.bands[f.bands.length - 1].max = null; draw(); }
            if (e.target.closest("[data-reset]")) { if (await UI.confirmDialog({ title: "Khôi phục biểu giá mặc định?", body: "<p>Biểu giá sẽ trở về 8.000 / 10.000 / 15.000 đ và vé ngày 30.000 đ.</p>", ok: "Khôi phục", danger: true })) { svc.adminResetFares(); done("Đã khôi phục biểu giá mặc định"); } }
          };
          tb.onsubmit = (e) => { e.preventDefault(); sync(); for (let i = 0; i < f.bands.length - 1; i++) f.bands[i + 1].min = f.bands[i].max + 1;
            try { svc.adminSetFares(f); done("Đã lưu biểu giá"); } catch (x) { tb.querySelector("#fe").innerHTML = UI.alertBox("err", x.message); } };
        } else if (tab === "reports") {
          const rows = [["Tuyến", o2("byLine", LM)], ["Loại vé", o2("byType", { SINGLE: { short: "Vé lượt" }, DAY: { short: "Vé ngày" } })]];
          function o2(k, names) { const d = svc.adminOverview()[k]; return Object.keys(d).map((x) => ({ name: (names[x] || {}).short || x, tickets: d[x].tickets, revenue: d[x].revenue })); }
          const ov = svc.adminOverview();
          tb.innerHTML = '<p class="mut">Doanh thu tính theo vé chưa hủy (giá vé). Doanh thu thuần theo giao dịch: <b>' + fmt(ov.net) + "</b>.</p>" + rows.map(([t], i) => '<div class="card"><h3>Theo ' + t.toLowerCase() + '</h3><div id="r' + i + '"></div></div>').join("") + '<div class="card"><h3>Theo ngày đặt</h3><div id="r2"></div></div>';
          rows.forEach(([, data], i) => UI.dataTable(root.querySelector("#r" + i), { rows: data, pageSize: 10, csv: "bao-cao-" + (i ? "loai-ve" : "tuyen") + ".csv", cols: [{ key: "name", label: "Nhóm", sort: true }, { key: "tickets", label: "Số vé", sort: true, cls: "num" }, { key: "revenue", label: "Doanh thu", sort: true, cls: "num", render: (r) => fmt(r.revenue) }] }));
          UI.dataTable(root.querySelector("#r2"), { rows: Object.entries(ov.byDay).map(([d, v]) => ({ day: d, revenue: v })), pageSize: 10, csv: "bao-cao-ngay.csv", cols: [{ key: "day", label: "Ngày", sort: true }, { key: "revenue", label: "Doanh thu", sort: true, cls: "num", render: (r) => fmt(r.revenue) }] });
        } else if (tab === "gate") {
          const all = MetroData.lineList().flatMap((l) => l.stations.map((s) => [l.id, s]));
          tb.innerHTML = '<div class="card"><p class="mut">Mô phỏng cổng soát vé tự động: nhập mã vé và chọn ga. Vé lượt chuyển sang “Đã sử dụng” sau lần quét hợp lệ.</p><form id="gf" style="max-width:420px"><div class="field"><label for="gc">Mã vé</label><input class="input" id="gc" placeholder="HNM-XXXXXX" autocomplete="off" style="text-transform:uppercase"></div><div class="field"><label for="gs">Ga</label><select class="input" id="gs">' + all.map(([l, s]) => '<option value="' + esc(s) + '">' + esc(s) + " (" + LM[l].short + ")</option>").join("") + '</select></div><button class="btn" type="submit">Quét vé</button></form><div id="gr" aria-live="polite" style="margin-top:12px"></div></div>';
          tb.querySelector("#gf").onsubmit = (e) => { e.preventDefault(); svc.requireAdmin(); const code = tb.querySelector("#gc").value.trim().toUpperCase(), r = svc.scan(code, tb.querySelector("#gs").value, new Date()); app.save(); tb.querySelector("#gr").innerHTML = UI.alertBox(r.ok ? "ok" : "err", (r.ok ? "Mở cổng – " : "Từ chối – ") + r.reason); };
        }
      }
    };
  }
  App.pages.admin = page();
  App.pages.gate = page();
})();
