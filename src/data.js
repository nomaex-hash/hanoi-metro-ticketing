/* Dữ liệu trình bày: mã ga, địa chỉ (theo trang tham chiếu motre-hanoi-web.vercel.app/lines), câu hỏi thường gặp. */
(function () {
  const ADDR = {
    "2A": ["167 Hào Nam, Đống Đa", "Đường Hoàng Cầu, Đống Đa", "Đường Láng, Đống Đa", "Đường Láng, Đống Đa", "Nguyễn Trãi, Thanh Xuân", "Nguyễn Trãi, Thanh Xuân", "Trần Phú, Hà Đông", "Trần Phú, Hà Đông", "Quang Trung, Hà Đông", "Quang Trung, Hà Đông", "Quang Trung, Hà Đông", "Bến xe Yên Nghĩa, Hà Đông"],
    "3": ["Quốc lộ 32, Bắc Từ Liêm", "Quốc lộ 32, Bắc Từ Liêm", "Hồ Tùng Mậu, Bắc Từ Liêm", "Hồ Tùng Mậu, Nam Từ Liêm", "Hồ Tùng Mậu, Cầu Giấy", "Xuân Thủy, Cầu Giấy", "Cầu Giấy, Cầu Giấy", "Đường Cầu Giấy, Ba Đình"]
  };
  const LINE_IDS = ["2A", "3"]; /* thứ tự hiển thị cố định (khóa số "3" luôn đứng trước trong object) */
  const PREFIX = { "2A": "2A", "3": "03" };
  const LINE_META = {
    "2A": { short: "Tuyến 2A", route: "Cát Linh – Hà Đông", color: "#c8321f", headway: "6 – 10 phút" },
    "3": { short: "Tuyến 3", route: "Nhổn – Cầu Giấy", color: "#0b5cad", headway: "6 – 10 phút" }
  };
  function stations() {
    const out = [];
    for (const id of LINE_IDS) MetroCore.LINES[id].stations.forEach((name, i) => out.push({
      lineId: id, order: i + 1, name, code: PREFIX[id] + "-" + String(i + 1).padStart(2, "0"), address: ADDR[id][i] + ", Hà Nội",
      terminal: i === 0 || i === MetroCore.LINES[id].stations.length - 1 }));
    return out;
  }
  const FAQ = [
    ["Tôi có thể mua vé trước bao nhiêu ngày?", "Tối đa 7 ngày kể từ hôm nay, và không thể chọn ngày trong quá khứ."],
    ["Trẻ em được tính vé như thế nào?", "Trẻ em dưới 6 tuổi được miễn phí vé lượt. Vẫn cần khai báo họ tên và tuổi để phát hành vé."],
    ["Vé lượt khác vé ngày ở điểm nào?", "Vé lượt dùng cho một hành trình giữa hai ga và chuyển sang “Đã sử dụng” sau lần quét hợp lệ. Vé ngày đi không giới hạn số lượt trong ngày, trên một tuyến."],
    ["Có thể hủy vé không?", "Có, với vé còn hiệu lực. Vé đã sử dụng, đã hết hạn hoặc đã hủy không thể hủy. Trong bản demo, tiền hoàn là mô phỏng."],
    ["Tôi đi giữa hai tuyến thì sao?", "Hệ thống hiện bán vé theo từng tuyến (2A hoặc 3). Hành trình liên tuyến cần mua vé riêng cho mỗi tuyến."],
    ["Thanh toán có thu tiền thật không?", "Không. Đây là bản demo học tập: thanh toán, hoàn tiền và cổng soát vé đều là mô phỏng; dữ liệu chỉ lưu trong trình duyệt của bạn."]
  ];
  window.MetroData = { LINE_IDS, lineList: () => LINE_IDS.map((id) => MetroCore.LINES[id]), stations, LINE_META, FAQ, HOTLINE: "1900 636 535" };
})();
