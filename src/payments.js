/* Bộ mô phỏng cổng thanh toán (sandbox). TÁCH BIỆT với nghiệp vụ đặt vé:
   chỉ nhận trạng thái thanh toán + hành động của người dùng và trả về trạng thái mới.
   Có thể thay bằng tích hợp sandbox chính thức của nhà cung cấp mà không đổi nghiệp vụ đặt vé.
   KHÔNG bao giờ nhận CVV; số thẻ chỉ được dùng tạm để đối chiếu danh sách THẺ THỬ NGHIỆM, không lưu lại. */
(function (root) {
  const METHODS = {
    BANK_QR: { name: "Chuyển khoản QR (VietQR)", short: "QR", desc: "Quét mã bằng ứng dụng ngân hàng, chuyển khoản đúng số tiền và nội dung.", kind: "qr", color: "#0d9488", needsGateway: true },
    NAPAS: { name: "Thẻ ATM nội địa (NAPAS)", short: "ATM", desc: "Thẻ ghi nợ nội địa của các ngân hàng trong nước, xác thực bằng OTP.", kind: "card", color: "#0f4c9c", needsGateway: true },
    CARD_INTL: { name: "Thẻ quốc tế (Visa, Mastercard, JCB, Amex)", short: "CARD", desc: "Thẻ tín dụng hoặc ghi nợ quốc tế, xác thực 3-D Secure.", kind: "card", color: "#5b3fd1", needsGateway: true },
    INTERNET_BANKING: { name: "Internet Banking", short: "iBank", desc: "Chuyển sang trang ngân hàng để đăng nhập và xác nhận thanh toán.", kind: "bank", color: "#b45309", needsGateway: true },
    MOMO: { name: "Ví MoMo", short: "MoMo", desc: "Quét mã hoặc mở ứng dụng ví để xác nhận.", kind: "qr", color: "#a50064", needsGateway: true },
    ZALOPAY: { name: "Ví ZaloPay", short: "ZaloPay", desc: "Quét mã hoặc mở ứng dụng ví để xác nhận.", kind: "qr", color: "#0068ff", needsGateway: true },
    VNPAY: { name: "VNPAY-QR", short: "VNPAY", desc: "Quét mã bằng ứng dụng ngân hàng hỗ trợ VNPAY-QR.", kind: "qr", color: "#0a3d91", needsGateway: true },
    PAY_LATER: { name: "Thanh toán sau", short: "Sau", desc: "Giữ chỗ và thanh toán trước hạn; quá hạn đơn tự hết hiệu lực.", kind: "later", color: "#475569", needsGateway: false }
  };
  const METHOD_ORDER = Object.keys(METHODS);
  const DEFAULT_BANKS = [["VCB", "Vietcombank"], ["CTG", "VietinBank"], ["BIDV", "BIDV"], ["AGR", "Agribank"], ["TCB", "Techcombank"], ["MB", "MB Bank"], ["ACB", "ACB"], ["VPB", "VPBank"], ["TPB", "TPBank"], ["STB", "Sacombank"]].map(([code, name]) => ({ code, name }));
  const SCENARIOS = { success: "Thành công", failed: "Thất bại", pending: "Đang chờ xử lý", expired: "Hết hạn", cancelled: "Người dùng hủy", auth_failed: "Xác thực thất bại" };
  const SANDBOX_OTP = "123456";
  /* Danh sách THẺ THỬ NGHIỆM duy nhất được chấp nhận */
  const TEST_CARDS = {
    "9704000000000018": { type: "napas", result: "ok", note: "Thẻ NAPAS thử nghiệm – thành công" },
    "9704000000000026": { type: "napas", result: "insufficient", note: "Thẻ NAPAS thử nghiệm – không đủ số dư" },
    "9704000000000034": { type: "napas", result: "locked", note: "Thẻ NAPAS thử nghiệm – thẻ bị khóa" },
    "4111111111111111": { type: "visa", result: "ok", note: "Visa thử nghiệm – thành công" },
    "4000000000000002": { type: "visa", result: "declined", note: "Visa thử nghiệm – bị từ chối" },
    "5555555555554444": { type: "mastercard", result: "ok", note: "Mastercard thử nghiệm – thành công" },
    "3530111333300000": { type: "jcb", result: "ok", note: "JCB thử nghiệm – thành công" },
    "378282246310005": { type: "amex", result: "ok", note: "American Express thử nghiệm – thành công" }
  };
  const digits = (s) => String(s || "").replace(/\D/g, "");
  function detectBrand(n) {
    n = digits(n);
    if (/^9704/.test(n)) return "napas"; if (/^4/.test(n)) return "visa"; if (/^(5[1-5]|2[2-7])/.test(n)) return "mastercard";
    if (/^35(2[89]|[3-8])/.test(n)) return "jcb"; if (/^3[47]/.test(n)) return "amex"; return "unknown";
  }
  function luhn(n) { n = digits(n); let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return n.length >= 12 && s % 10 === 0; }
  function formatCard(n) { n = digits(n); return detectBrand(n) === "amex" ? n.slice(0, 15).replace(/^(\d{1,4})(\d{1,6})?(\d{1,5})?/, (m, a, b, c) => [a, b, c].filter(Boolean).join(" ")) : n.slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 "); }
  function validateExpiry(v, now = new Date()) {
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(v || "").trim()); if (!m) return "Nhập ngày hết hạn dạng MM/YY";
    const mm = +m[1], yy = 2000 + +m[2]; if (mm < 1 || mm > 12) return "Tháng không hợp lệ";
    if (yy < now.getFullYear() || (yy === now.getFullYear() && mm < now.getMonth() + 1)) return "Thẻ đã hết hạn"; return "";
  }
  const fail = (reason) => ({ status: "FAILED", step: "done", reason });
  const REASONS = { insufficient: "Số dư tài khoản không đủ", locked: "Thẻ đang bị khóa", declined: "Thẻ bị từ chối bởi ngân hàng phát hành", auth: "Xác thực thất bại", notfound: "Không tìm thấy giao dịch khớp nội dung chuyển khoản", threeds: "Xác thực 3-D Secure không thành công", otp: "Nhập sai OTP quá số lần cho phép" };

  /* Trạng thái khởi tạo của một lần thanh toán */
  function initial(method) {
    const k = METHODS[method].kind;
    if (k === "qr") return { status: "PENDING", step: "awaiting" };
    if (k === "later") return { status: "PENDING", step: "later" };
    if (k === "bank") return { status: "CREATED", step: "bank" };
    return { status: "CREATED", step: "card" };
  }
  /* Xử lý một hành động; trả về { status, step, reason?, ...trường bổ sung } hoặc ném lỗi cho hành động không hợp lệ */
  function process(p, action, data = {}) {
    const err = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
    const term = ["SUCCESS", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED"];
    if (term.includes(p.status)) err("PAYMENT_FINAL", "Giao dịch đã kết thúc");
    if (action === "cancel") return { status: "CANCELLED", step: "done", reason: "Người dùng hủy thanh toán" };
    const sc = p.scenario || "success", k = METHODS[p.method].kind, s = p.step;
    const finish = () => {
      if (sc === "failed") return fail(REASONS.declined);
      if (sc === "cancelled") return { status: "CANCELLED", step: "done", reason: "Giao dịch bị hủy" };
      if (sc === "expired") return { status: "EXPIRED", step: "done", reason: "Giao dịch hết hạn" };
      if (sc === "pending") return { status: "PROCESSING", step: "verifying" };
      return { status: "SUCCESS", step: "done" };
    };
    if (k === "qr") {
      if (action === "confirm" && s === "awaiting") return { status: "PROCESSING", step: "verifying", checks: 0 };
      if (action === "check" && s === "verifying") {
        const checks = (p.checks || 0) + 1;
        if (sc === "success") return checks >= 1 ? { status: "SUCCESS", step: "done", checks } : { checks };
        if (sc === "pending") return { status: "PROCESSING", step: "verifying", checks };
        if (sc === "failed") return { ...fail(REASONS.notfound), checks };
        return { ...finish(), checks };
      }
      err("BAD_ACTION", "Hành động không hợp lệ ở bước hiện tại");
    }
    if (k === "card" || k === "bank") {
      if (k === "bank" && action === "select_bank" && s === "bank") { if (!data.bank) err("BAD_INPUT", "Vui lòng chọn ngân hàng"); return { status: "CREATED", step: "bank_login", bank: String(data.bank) }; }
      if (k === "bank" && action === "bank_login" && s === "bank_login") return { status: "PROCESSING", step: "bank_confirm" };
      if (k === "bank" && action === "bank_confirm" && s === "bank_confirm") return { status: "PROCESSING", step: "otp", otpAttempts: 0 };
      if (k === "card" && action === "submit_card" && s === "card") {
        const num = digits(data.number), t = TEST_CARDS[num];
        if (!t) err("ONLY_TEST_CARDS", "Chế độ thử nghiệm chỉ chấp nhận thẻ thử nghiệm được liệt kê");
        if (p.method === "NAPAS" && t.type !== "napas") err("BAD_INPUT", "Đây không phải thẻ nội địa NAPAS");
        if (p.method === "CARD_INTL" && t.type === "napas") err("BAD_INPUT", "Vui lòng dùng thẻ quốc tế cho hình thức này");
        const meta = { last4: num.slice(-4), brand: t.type, bank: data.bank ? String(data.bank) : p.bank };
        if (t.result === "insufficient") return { ...fail(REASONS.insufficient), ...meta };
        if (t.result === "locked") return { ...fail(REASONS.locked), ...meta };
        if (t.result === "declined") return { ...fail(REASONS.declined), ...meta };
        return { status: "PROCESSING", step: p.method === "NAPAS" ? "otp" : "3ds", otpAttempts: 0, ...meta };
      }
      if (action === "otp" && s === "otp") {
        const tries = (p.otpAttempts || 0) + 1;
        if (String(data.code) !== SANDBOX_OTP || sc === "auth_failed") return tries >= 3 ? { ...fail(REASONS.otp), otpAttempts: tries } : { otpAttempts: tries, error: "OTP không đúng" };
        return finish();
      }
      if (action === "3ds" && s === "3ds") {
        if (!data.approve) return fail(REASONS.threeds);
        if (sc === "auth_failed") return fail(REASONS.threeds);
        return finish();
      }
      if (action === "check" && s === "verifying") return sc === "pending" ? { status: "PROCESSING", step: "verifying", checks: (p.checks || 0) + 1 } : { status: "SUCCESS", step: "done" };
      err("BAD_ACTION", "Hành động không hợp lệ ở bước hiện tại");
    }
    err("BAD_ACTION", "Hình thức này không có thao tác");
  }
  const api = { METHODS, METHOD_ORDER, DEFAULT_BANKS, SCENARIOS, SANDBOX_OTP, TEST_CARDS, REASONS, detectBrand, luhn, formatCard, validateExpiry, digits, initial, process };
  if (typeof module !== "undefined") module.exports = api; else root.MetroPay = api;
})(typeof window !== "undefined" ? window : globalThis);
