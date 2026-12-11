// Đăng nhập phía trình duyệt (web tĩnh, không có server).
// - Mật khẩu không lưu dạng chữ: chỉ lưu băm SHA-256 lặp ITER lần với salt riêng từng tài khoản.
// - Dữ liệu học (tiến độ, lộ trình, thống kê, cài đặt) tách theo tài khoản: localStorage "tfl.v1:<tài khoản>" (xem store.js).
// - LƯU Ý: đây là phân tách người dùng trên cùng một máy, KHÔNG phải bảo mật thật — ai mở được trình duyệt
//   đều đọc/sửa được localStorage. Khi đưa lên internet cần xác thực phía server.
(function () {
  const USERS_KEY = "tfl.users";    // ghi đè/thêm tài khoản (đổi mật khẩu, tài khoản mới)
  const SESSION_KEY = "tfl.session"; // {u, t, at}: tài khoản đang đăng nhập + dấu kiểm theo hash mật khẩu + lúc đăng nhập
  const SESSION_TTL = 24 * 3600e3;    // phiên hết hạn sau 24 giờ kể từ lúc đăng nhập → phải đăng nhập lại
  const EXPIRED_KEY = "tfl.sessionExpired"; // (sessionStorage) tài khoản vừa hết phiên — để màn đăng nhập báo và điền sẵn
  const ITER = 5000;
  const DEFAULT_PASSWORD = "Kdf123@1#56";

  // Tài khoản tạo sẵn. hash = H^ITER(salt:user:password) — sinh bằng tools/make_user.py (giống thuật toán bên dưới).
  const DEFAULT_USERS = {
    admin: { name: "Quản trị", role: "admin", salt: "b7f3c9a1e2d4", hash: "578043fdf58744bcbfcb259f9af8ce71a378bf1111d17371a79b490db469edce" },
    dienpv: { name: "dienpv", role: "user", salt: "5e8a0d6f1c93", hash: "1945acba5bbe055fe826269f8dbe6dd4fd2fefe5debecb6f41f1f0db682fb6fe" },
    thunh: { name: "thunh", role: "user", salt: "d943967da24e", hash: "79dcd836328572c831857215436b1e97b266391f266b69c156a3cc0df12d5a5c" },
    duocnh: { name: "duocnh", role: "user", salt: "13640af398ea", hash: "c5435f9e0e99cc9d96f9694d94815f8c9034d6d74b8ce4826c6de164a575ab90" },
    longnt: { name: "longnt", role: "user", salt: "3edf67190a00", hash: "f4d522a58a964910c56f32e3c880a67c892e6b9bdca432c3d19d5e6fd75d8a57" },
  };

  // ---------- SHA-256 thuần JS (chạy cả trên file://, không cần crypto.subtle) ----------
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
    0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
    0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
    0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256hex(str) {
    const bytes = new TextEncoder().encode(str);
    const len = bytes.length, total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total); buf.set(bytes); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 4, (len * 8) >>> 0); dv.setUint32(total - 8, Math.floor(len / 0x20000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return Array.from(H, (x) => x.toString(16).padStart(8, "0")).join("");
  }
  // Băm mật khẩu: h0 = sha256(salt:user:password); h(i+1) = sha256(h(i) + salt)
  function hashPassword(user, password, salt) {
    let h = sha256hex(`${salt}:${user}:${password}`);
    for (let i = 1; i < ITER; i++) h = sha256hex(h + salt);
    return h;
  }
  const newSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

  // ---------- Danh sách tài khoản ----------
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  function users() {
    const over = readJSON(USERS_KEY, {});
    const all = Object.assign({}, DEFAULT_USERS, over);
    for (const k of Object.keys(all)) if (all[k] && all[k].deleted) delete all[k];
    return all;
  }
  const saveOverride = (u, rec) => { const o = readJSON(USERS_KEY, {}); o[u] = rec; localStorage.setItem(USERS_KEY, JSON.stringify(o)); };
  const token = (rec) => sha256hex("session:" + rec.hash).slice(0, 24);

  function current() {
    const s = readJSON(SESSION_KEY, null);
    if (!s || !s.u) return null;
    const rec = users()[s.u];
    if (!rec || s.t !== token(rec)) return null; // đổi mật khẩu thì phiên cũ hết hiệu lực
    if (!s.at || Date.now() - s.at > SESSION_TTL) { // quá 24 giờ
      localStorage.removeItem(SESSION_KEY);
      try { sessionStorage.setItem(EXPIRED_KEY, s.u); } catch (e) {}
      return null;
    }
    return { id: s.u, name: rec.name || s.u, role: rec.role || "user" };
  }

  const A = {
    DEFAULT_PASSWORD, SESSION_TTL,
    // lấy (một lần) tên tài khoản vừa hết phiên, để màn đăng nhập báo "hết phiên"
    takeExpired() { try { const u = sessionStorage.getItem(EXPIRED_KEY); sessionStorage.removeItem(EXPIRED_KEY); return u; } catch (e) { return null; } },
    expiresAt() { const s = readJSON(SESSION_KEY, null); return s && s.at ? s.at + SESSION_TTL : null; },
    sha256hex, hashPassword,
    current,
    isAdmin: () => current()?.role === "admin",
    list: () => Object.entries(users()).map(([id, r]) => ({ id, name: r.name || id, role: r.role || "user", custom: !!readJSON(USERS_KEY, {})[id] })),
    login(user, password) {
      user = String(user || "").trim().toLowerCase();
      const rec = users()[user];
      if (!rec || hashPassword(user, password, rec.salt) !== rec.hash) return false;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ u: user, t: token(rec), at: Date.now() }));
      return true;
    },
    logout() { localStorage.removeItem(SESSION_KEY); },
    changePassword(oldPw, newPw) {
      const me = current(); if (!me) throw new Error("Chưa đăng nhập");
      const rec = users()[me.id];
      if (hashPassword(me.id, oldPw, rec.salt) !== rec.hash) throw new Error("Mật khẩu hiện tại không đúng");
      if (String(newPw).length < 6) throw new Error("Mật khẩu mới cần ít nhất 6 ký tự");
      const salt = newSalt();
      const nrec = Object.assign({}, rec, { salt, hash: hashPassword(me.id, newPw, salt) });
      saveOverride(me.id, nrec);
      localStorage.setItem(SESSION_KEY, JSON.stringify({ u: me.id, t: token(nrec), at: Date.now() }));
    },
    // ----- quản trị -----
    addUser(id, name, role = "user") {
      if (!A.isAdmin()) throw new Error("Chỉ admin được thêm tài khoản");
      id = String(id || "").trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(id)) throw new Error("Tên đăng nhập 3–30 ký tự: chữ thường, số, . _ -");
      if (users()[id]) throw new Error("Tài khoản đã tồn tại");
      const salt = newSalt();
      saveOverride(id, { name: name || id, role, salt, hash: hashPassword(id, DEFAULT_PASSWORD, salt) });
    },
    resetPassword(id) {
      if (!A.isAdmin()) throw new Error("Chỉ admin được đặt lại mật khẩu");
      const rec = users()[id]; if (!rec) throw new Error("Không có tài khoản " + id);
      const salt = newSalt();
      saveOverride(id, Object.assign({}, rec, { salt, hash: hashPassword(id, DEFAULT_PASSWORD, salt) }));
    },
    removeUser(id) {
      if (!A.isAdmin()) throw new Error("Chỉ admin được xoá tài khoản");
      if (id === current().id) throw new Error("Không thể xoá tài khoản đang đăng nhập");
      saveOverride(id, { deleted: true });
    },
  };
  window.Auth = A;
})();
