// Tiện ích chung: DOM, chuẩn hoá văn bản, so khớp đáp án, diff từ.
(function () {
  const U = {};

  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // html`...` : template an toàn (tự escape giá trị, trừ khi bọc bằng U.raw)
  U.raw = (s) => ({ __raw: String(s) });
  U.html = (strings, ...vals) => strings.reduce((out, s, i) => {
    if (i === 0) return s;
    const v = vals[i - 1];
    const str = Array.isArray(v) ? v.map((x) => (x && x.__raw !== undefined ? x.__raw : U.esc(x))).join("")
      : v && v.__raw !== undefined ? v.__raw : U.esc(v);
    return out + str + s;
  }, "");
  U.fmtTime = (sec) => {
    if (sec == null || isNaN(sec)) return "--:--";
    sec = Math.max(0, Math.round(sec));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  };
  U.today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  U.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  U.encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

  // ---------- Chuẩn hoá số (để "sixteenth" == "16th", "five fifteen" ~ "5 15") ----------
  const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
    eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
    eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60,
    seventieth: 70, eightieth: 80, ninetieth: 90 };
  const suffix = (n) => { const t = n % 100; if (t >= 11 && t <= 13) return n + "th"; return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"); };
  const CARD = {}; ONES.forEach((w, i) => (CARD[w] = i)); Object.assign(CARD, TENS);

  // Đổi 1 token chữ số (twenty-third, sixteenth, forty) -> dạng số chuẩn ("23rd", "16th", "40")
  U.numToken = (tok) => {
    if (/^\d+(st|nd|rd|th)$/.test(tok)) return tok;
    const parts = tok.split("-");
    if (parts.length === 2 && TENS[parts[0]] != null) {
      if (ORD[parts[1]] != null && ORD[parts[1]] < 10) return suffix(TENS[parts[0]] + ORD[parts[1]]);
      if (CARD[parts[1]] != null && CARD[parts[1]] < 10) return String(TENS[parts[0]] + CARD[parts[1]]);
    }
    if (ORD[tok] != null) return suffix(ORD[tok]);
    if (CARD[tok] != null && tok !== "zero") return String(CARD[tok]);
    return tok;
  };

  // Tách câu thành token so sánh được: thường hoá, bỏ dấu câu, chuẩn hoá số & viết tắt.
  U.tokens = (s) => {
    s = String(s || "").toLowerCase()
      .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"')
      .replace(/\b(a|p)\.\s?m\.?/g, "$1m")
      // văn nói / chính tả Anh-Anh: wanna = want to, 7:00 = 7, favourite = favorite (giữ giống build_unit.py)
      .replace(/\bgonna\b/g, "going to").replace(/\bwanna\b/g, "want to").replace(/\bgotta\b/g, "got to")
      .replace(/\bfavourite/g, "favorite")
      .replace(/(\d):00\b/g, "$1")
      .replace(/(\d)[:.](\d\d)\b/g, "$1 $2")
      .replace(/'til\b/g, "till").replace(/\btil\b/g, "till")
      .replace(/(\d),(\d{3})/g, "$1$2");
    const raw = s.match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g) || [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      let t = raw[i];
      // "twenty third" (không gạch nối) -> twenty-third
      if (TENS[t] != null && raw[i + 1] && (ORD[raw[i + 1]] < 10 || CARD[raw[i + 1]] < 10) && raw[i + 1] !== "zero") { t = t + "-" + raw[++i]; }
      if (t.includes("-") && U.numToken(t) === t) { out.push(...t.split("-").map(U.numToken)); continue; }
      out.push(U.numToken(t));
    }
    return out;
  };
  U.norm = (s) => U.tokens(s).join(" ");

  // Đáp án đúng nếu khớp một trong các biến thể (sau chuẩn hoá)
  U.matchAnswer = (input, answers) => {
    const n = U.norm(input);
    if (!n) return false;
    return [].concat(answers).some((a) => U.norm(a) === n);
  };

  // Diff theo từ (LCS) giữa câu gốc và câu người học gõ.
  // Trả về mảng {t: từ gốc hiển thị, s:'ok'|'miss'|'wrong', typed?} + mảng từ thừa
  U.wordDiff = (target, typed) => {
    const shown = String(target).split(/\s+/).filter(Boolean);
    // mỗi từ hiển thị có thể ra 0..n token; map token -> chỉ số từ hiển thị
    const tT = [], owner = [];
    shown.forEach((w, i) => U.tokens(w).forEach((tk) => { tT.push(tk); owner.push(i); }));
    const tY = U.tokens(typed);
    const n = tT.length, m = tY.length;
    const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i][j] = tT[i] === tY[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const hit = new Array(n).fill(false), extra = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (tT[i] === tY[j]) { hit[i] = true; i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else extra.push(tY[j++]);
    }
    while (j < m) extra.push(tY[j++]);
    const status = shown.map(() => null);
    tT.forEach((_, k) => { const o = owner[k]; status[o] = status[o] === "miss" ? "miss" : hit[k] ? "ok" : "miss"; });
    const words = shown.map((w, k) => ({ t: w, s: status[k] || "ok" }));
    const correct = hit.filter(Boolean).length;
    return { words, extra, correct, total: n, score: n ? correct / n : 0, perfect: correct === n && extra.length === 0 };
  };

  U.toast = (msg, ms = 2200) => {
    let el = U.$("#toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; document.body.appendChild(el); }
    el.textContent = msg; el.classList.add("show");
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), ms);
  };

  window.__errors = [];
  const report = (msg) => { window.__errors.push(msg); console.error(msg); setTimeout(() => U.toast("Lỗi: " + msg, 5000)); };
  window.addEventListener("error", (e) => report(e.message + (e.filename ? ` (${e.filename.split("/").pop()}:${e.lineno})` : "")));
  window.addEventListener("unhandledrejection", (e) => report(String(e.reason && e.reason.message || e.reason)));

  // ---------------- Trình độ CEFR ----------------
  // Mốc quy đổi điểm TOEIC → CEFR do ETS công bố (Listening / Reading, thang 5–495).
  U.CEFR_CUT = { L: [[490, "C1"], [400, "B2"], [275, "B1"], [110, "A2"], [60, "A1"]], R: [[455, "C1"], [385, "B2"], [275, "B1"], [115, "A2"], [60, "A1"]] };
  U.cefrOf = (score, sk = "L") => { if (score == null) return null; for (const [c, l] of U.CEFR_CUT[sk]) if (score >= c) return l; return "A1"; };
  U.CEFR_DESC = { A1: "Mới bắt đầu", A2: "Sơ cấp", B1: "Trung cấp", B2: "Trung cao cấp", C1: "Cao cấp" };
  U.cefrTag = (lvl, title = "") => lvl ? `<span class="cefr cefr-${lvl}" title="${U.esc((title ? title + " · " : "") + "CEFR " + lvl + " — " + (U.CEFR_DESC[lvl] || ""))}">${lvl}</span>` : "";
  // Nhãn của 1 unit/bài Testing/chuyên đề: key "basic:5" hoặc "basic:T1" (app/data/levels.js, ước lượng)
  U.unitLevel = (book, n) => ((window.TFL_LEVELS || {}).items || {})[`${book}:${n}`] || null;
  U.unitCefr = (book, n) => {
    const l = U.unitLevel(book, n);
    return l ? U.cefrTag(l.cefr, `Ước lượng: tốc độ nói ${l.wpm} từ/phút, câu dài TB ${l.asl} từ`) : "";
  };
  U.bookBand = (book) => { const b = ((window.TFL_LEVELS || {}).band || {})[book]; return b ? b.join("–") : ""; };
  // Phân bố CEFR của danh sách độ khó (thang điểm TOEIC) → {main, dist: {A2: 0.3, ...}}
  U.cefrMix = (bs, sk = "L") => {
    if (!bs.length) return null;
    const dist = {};
    for (const b of bs) { const l = U.cefrOf(b, sk); dist[l] = (dist[l] || 0) + 1 / bs.length; }
    const sorted = bs.slice().sort((a, b) => a - b);
    return { main: U.cefrOf(sorted[Math.floor(sorted.length / 2)], sk), dist };
  };
  U.cefrMixHtml = (mix) => mix ? U.cefrTag(mix.main, "Mức trung vị độ khó các câu") + ` <span class="muted small cefr-dist">${["A1", "A2", "B1", "B2", "C1"].filter((k) => mix.dist[k] >= 0.05).map((k) => `${k} ${Math.round(mix.dist[k] * 100)}%`).join(" · ")}</span>` : "";

  // Tên bộ đề ETS ("ets23" → "ETS 2023") lấy từ app/data/ets/index.js
  U.etsBook = (b) => ((window.TFL_ETS_INDEX && TFL_ETS_INDEX.books.find((x) => x.id === b)) || {}).title || String(b).replace(/^ets(\d\d)$/, "ETS 20$1");
  // ---- "Vì sao sai?" — học viên tự chọn nguyên nhân sau mỗi câu nghe sai (dữ liệu cho Cô giáo & Gia sư AI) ----
  U.WHY = {
    vocab: ["🔤", "Không biết từ", "Mở lời thoại, tra từ mới rồi đọc to 3 lần; từ quan trọng sẽ có trong thẻ ôn tập."],
    sound: ["👂", "Không nghe ra", "Nghe lại đoạn đó ở 0.75x, rồi chép chính tả đúng câu chứa đáp án."],
    meaning: ["🧩", "Nghe ra nhưng không hiểu", "Đọc bản dịch, tìm câu trong lời thoại mà đáp án đúng đã nói bằng cách khác."],
    speed: ["⏱", "Không kịp / mất tập trung", "Đọc trước câu hỏi, gạch 1–2 từ khoá để biết cần nghe gì."],
    trap: ["🎯", "Bị bẫy / chọn vội", "So sánh đáp án mình chọn với đáp án đúng: bẫy hay là từ nghe giống hoặc từ lặp lại trong bài."],
  };
  U.whyHtml = (ref) => {
    const cur = ((window.Store && Store.data.why) || {})[ref];
    const c = cur && cur.day === U.today() ? cur.c : null;
    return `<div class="why" data-why-ref="${U.esc(ref)}"><span class="muted small">Vì sao sai?</span> ${Object.entries(U.WHY).map(([k, [i, l]]) =>
      `<button type="button" class="chip why-c${k === c ? " sel" : ""}" data-why="${k}">${i} ${l}</button>`).join(" ")}<div class="why-tip small">${c ? "👉 " + U.esc(U.WHY[c][2]) : ""}</div></div>`;
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-why]");
    if (!b || !window.Store) return;
    const box = b.closest("[data-why-ref]"); if (!box) return;
    Store.recordWhy(box.dataset.whyRef, b.dataset.why);
    box.querySelectorAll("[data-why]").forEach((x) => x.classList.toggle("sel", x === b));
    const tip = box.querySelector(".why-tip"); if (tip) tip.textContent = "👉 " + U.WHY[b.dataset.why][2];
  });
  window.U = U;
})();
