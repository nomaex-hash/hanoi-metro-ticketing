/* Tiện ích mật mã dùng chung (chạy được trên trình duyệt và Node): SHA-256, băm mật khẩu có muối, sinh số ngẫu nhiên an toàn. */
(function (root) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const utf8 = (s) => (typeof TextEncoder !== "undefined" ? Array.from(new TextEncoder().encode(s)) : unescape(encodeURIComponent(s)).split("").map((c) => c.charCodeAt(0)));
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  function sha256(str) {
    const b = utf8(String(str)), l = b.length * 8;
    b.push(0x80); while (b.length % 64 !== 56) b.push(0);
    for (let i = 7; i >= 0; i--) b.push(i >= 4 ? 0 : (l >>> (i * 8)) & 255);
    let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const w = new Array(64);
    for (let o = 0; o < b.length; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) { const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, bb, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      h = [h[0] + a, h[1] + bb, h[2] + c, h[3] + d, h[4] + e, h[5] + f, h[6] + g, h[7] + hh].map((x) => x | 0);
    }
    return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  /* Băm mật khẩu có muối, lặp nhiều vòng (làm chậm dò mật khẩu). Bản chạy trong trình duyệt vẫn chỉ là biện pháp giảm rủi ro; backend thật nên dùng bcrypt/argon2. */
  function hashPassword(pw, salt, rounds = 3000) { let h = sha256(salt + ":" + pw); for (let i = 1; i < rounds; i++) h = sha256(h + salt); return h; }
  function secureRandom() {
    const c = typeof globalThis !== "undefined" && globalThis.crypto;
    if (c && c.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    return Math.random();
  }
  function randomHex(n, rand = secureRandom) { let s = ""; for (let i = 0; i < n; i++) s += Math.floor(rand() * 16).toString(16); return s; }
  function randomDigits(n, rand = secureRandom) { let s = ""; for (let i = 0; i < n; i++) s += Math.floor(rand() * 10); return s; }
  /* So sánh chuỗi không phụ thuộc thời gian dừng sớm */
  function safeEqual(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
  const api = { sha256, hashPassword, secureRandom, randomHex, randomDigits, safeEqual, utf8 };
  if (typeof module !== "undefined") module.exports = api; else root.MetroCrypto = api;
})(typeof window !== "undefined" ? window : globalThis);
