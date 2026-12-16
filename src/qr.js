/* Bộ sinh mã QR (ISO/IEC 18004): chế độ byte, mức sửa lỗi M, phiên bản 1–6 (tối đa 106 byte).
   Dùng cho QR vé và QR thanh toán; kết quả quét được bằng ứng dụng đọc QR thông thường. */
(function (root) {
  const V = [null, { ec: 10, n: 1, d: 16 }, { ec: 16, n: 1, d: 28 }, { ec: 26, n: 1, d: 44 }, { ec: 18, n: 2, d: 32 }, { ec: 24, n: 2, d: 43 }, { ec: 16, n: 4, d: 27 }];
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function rsGen(deg) { let p = [1]; for (let i = 0; i < deg; i++) { const q = new Array(p.length + 1).fill(0); p.forEach((c, j) => { q[j] ^= c; q[j + 1] ^= mul(c, EXP[i]); }); p = q; } return p; }
  function rsEc(data, deg) { const g = rsGen(deg), r = new Array(deg).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); if (f) g.slice(1).forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; }
  const utf8 = (s) => (typeof TextEncoder !== "undefined" ? Array.from(new TextEncoder().encode(s)) : unescape(encodeURIComponent(s)).split("").map((c) => c.charCodeAt(0)));
  const bit = (x, i) => ((x >>> i) & 1) !== 0;

  function build(bytes) {
    const ver = [1, 2, 3, 4, 5, 6].find((v) => bytes.length <= V[v].n * V[v].d - 2);
    if (!ver) throw new Error("Nội dung QR quá dài");
    const { ec, n, d } = V[ver], cap = n * d, bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (let p = 0xec; cw.length < cap; p ^= 0xec ^ 0x11) cw.push(p);
    const blocks = [], ecs = [];
    for (let i = 0; i < n; i++) { const b = cw.slice(i * d, (i + 1) * d); blocks.push(b); ecs.push(rsEc(b, ec)); }
    const out = [];
    for (let i = 0; i < d; i++) blocks.forEach((b) => out.push(b[i]));
    for (let i = 0; i < ec; i++) ecs.forEach((e) => out.push(e[i]));
    return { ver, out };
  }
  function matrix(text) {
    const { ver, out } = build(utf8(String(text))), size = 17 + 4 * ver;
    const m = Array.from({ length: size }, () => new Array(size).fill(false)), fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, v) => { m[y][x] = v; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue; const dist = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, dist !== 2 && dist !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver >= 2) { const c = size - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
    const drawFormat = (mask) => {
      const data = (0 << 3) | mask; let r = data; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const f = ((data << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) set(8, i, bit(f, i)); set(8, 7, bit(f, 6)); set(8, 8, bit(f, 7)); set(7, 8, bit(f, 8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(f, i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(f, i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(f, i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x] && i < out.length * 8) { m[y][x] = bit(out[i >>> 3], 7 - (i & 7)); i++; }
      }
    }
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0, (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0];
    const apply = (k) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[k](x, y)) m[y][x] = !m[y][x]; };
    const penalty = () => {
      let p = 0;
      const runs = (get) => { for (let a = 0; a < size; a++) { let run = 1; for (let b = 1; b < size; b++) { if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } } };
      runs((a, b) => m[a][b]); runs((a, b) => m[b][a]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
      const pat = [true, false, true, true, true, false, true, false, false, false, false];
      const find = (get) => { for (let a = 0; a < size; a++) for (let b = 0; b <= size - 11; b++) { let f1 = true, f2 = true; for (let k = 0; k < 11; k++) { if (get(a, b + k) !== pat[k]) f1 = false; if (get(a, b + k) !== pat[10 - k]) f2 = false; } if (f1) p += 40; if (f2) p += 40; } };
      find((a, b) => m[a][b]); find((a, b) => m[b][a]);
      const dark = m.flat().filter(Boolean).length, k = Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1; p += Math.max(0, k) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let k = 0; k < 8; k++) { apply(k); drawFormat(k); const p = penalty(); if (p < bestP) { bestP = p; best = k; } apply(k); }
    apply(best); drawFormat(best);
    return m;
  }
  const cache = new Map();
  function svg(text, opt = {}) { const k = text + "|" + JSON.stringify(opt); let v = cache.get(k); if (!v) { v = svgRaw(text, opt); if (cache.size > 200) cache.clear(); cache.set(k, v); } return v; }
  function svgRaw(text, { px = 4, margin = 4, cls = "qr", label = "Mã QR" } = {}) {
    const m = matrix(text), n = m.length + margin * 2; let d = "";
    m.forEach((row, y) => row.forEach((v, x) => { if (v) d += "M" + (x + margin) + " " + (y + margin) + "h1v1h-1z"; }));
    return '<svg class="' + cls + '" viewBox="0 0 ' + n + " " + n + '" width="' + n * px + '" height="' + n * px + '" role="img" aria-label="' + label + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  const api = { matrix, svg };
  if (typeof module !== "undefined") module.exports = api; else root.MetroQR = api;
})(typeof window !== "undefined" ? window : globalThis);
