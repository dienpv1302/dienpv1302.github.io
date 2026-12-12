// Phân tích kết quả học: dạng câu hỏi, Part TOEIC, loại lỗi chép chính tả, ước lượng điểm TOEIC Listening,
// tốc độ nghe hiểu, độ nhớ sau 7/30 ngày, báo cáo tuần (điểm mạnh / điểm yếu / gợi ý).
// Chỉ đọc Store.data + nội dung đã nạp; không ghi dữ liệu (trừ markUnitDone).
(function () {
  const MAP = window.TFL_TOEIC_MAP || {};
  const DAY = 864e5;

  // ---------------- Dạng câu hỏi ----------------
  const QTYPE = {
    num: "Số, ngày, giờ, giá",
    gist: "Ý chính, chủ đề, mục đích",
    infer: "Suy luận, thái độ, ý kiến",
    detail: "Chi tiết thông tin",
    pron: "Phát âm, nối âm, trọng âm",
  };
  function qType(q) {
    if (q._t) return q._t;
    const s = q._sec || {};
    let t = null;
    if (s.kind === "pron") t = "pron";
    const lab = String(q.label || "");
    if (!t && lab.split(/\s+/).length >= 4 && /\?|^(what|why|who|where|when|how|which)\b/i.test(lab)) {
      if (/\b(probably|most likely|likely|imply|implied|infer|suggest|recommend|opinion|feel about|think about|mean by|attitude)\b/i.test(lab)) t = "infer";
      else if (/\b(main(ly)?|topic|purpose|subject|why is .* (calling|speaking|talking)|what is .* (about|discussing)|talking about|announcement about)\b/i.test(lab)) t = "gist";
      else if (/\b(when|what time|how much|how many|how long|how often|what date|which day|cost|price|percent|number of)\b/i.test(lab)) t = "num";
      else t = "detail";
    }
    if (!t) {
      const sk = (s.skills || []).join(" ").toLowerCase();
      if (/number|date|time|price|ordinal|frequency/.test(sk)) t = "num";
      else if (/gist|topic|main idea|context/.test(sk)) t = "gist";
      else if (/attitude|opinion|infer|implied|certainty|reaction|praise|agreement|prefer|likes|suggest|recommend|accept|predict|similar|comparison|complain|advice|problem/.test(sk)) t = "infer";
    }
    if (!t) {
      const ans = q.type === "text" ? [].concat(q.ans).join(" ") : (q.opts || []).join(" ");
      const digits = q.type === "text" ? /\d/.test(ans) : (q.opts || []).filter((o) => /\d/.test(o)).length >= Math.max(2, (q.opts || []).length / 2);
      t = digits ? "num" : "detail";
    }
    return (q._t = t);
  }
  const guessRate = (q) => q.type === "choice" ? 1 / Math.max(2, (q.opts || []).length) : q.type === "tf" ? 0.5 : q.type === "multi" ? 0.1 : 0;

  // Nhãn unit: {prio, parts}
  function unitTag(book, key) {
    if (book === "toeic") return { prio: 1, parts: ["P3", "P4"] };
    if (typeof key === "string" && key[0] === "T") return { prio: 1, parts: [] };
    const m = MAP[book] && MAP[book][key];
    return m ? { prio: m[0], parts: m[1] } : { prio: 2, parts: [] };
  }
  function qPart(book, key, q) {
    const sk = (q._sec?.skills || []).join(" ");
    const m = sk.match(/TOEIC Part (\d)/);
    if (m) return "P" + m[1];
    const t = unitTag(book, key);
    return t.parts[0] || null;
  }
  const PART = { P1: "Part 1 · Tả tranh", P2: "Part 2 · Hỏi – đáp", P3: "Part 3 · Hội thoại", P4: "Part 4 · Bài nói" };

  // Chỉ mục câu hỏi "book:key:qid" -> q (nội dung phải được nạp trước: Content.loadAll)
  let IDX = null, IDXN = -1;
  function index() {
    const units = Content.books.flatMap((b) => [
      ...b.units.map((u) => [b.id, u.n, Content.get(b.id, u.n)]),
      ...b.tests.map((t) => [b.id, "T" + t.n, Content.getTest(b.id, t.n)])]).filter((x) => x[2]);
    if (IDX && IDXN === units.length) return IDX;
    IDX = {}; IDXN = units.length;
    for (const [bk, key, u] of units) for (const q of u._questions) IDX[`${bk}:${key}:${q.id}`] = Object.assign(q, { _book: bk, _key: key });
    return IDX;
  }
  function lineOf(ref) {
    const [bk, key, ...rest] = ref.split(":");
    const u = key[0] === "T" ? Content.getTest(bk, +key.slice(1)) : Content.get(bk, +key);
    return u ? u._lines[rest.join(":")] : null;
  }

  // ---------------- Loại lỗi chép chính tả ----------------
  const ERR = {
    number: "Số, ngày, giờ, giá",
    ending: "Đuôi -s / -ed / -ing",
    spelling: "Nghe ra nhưng viết sai",
    contraction: "Dạng rút gọn (I'll, don't…)",
    name: "Tên riêng",
    func: "Từ chức năng (a, the, of, to…)",
    content: "Từ nội dung không nghe ra",
  };
  const FUNC = new Set(("a an the of to in on at for from by with about as into than then so and or but if not no " +
    "is are was were be been am do does did have has had will would can could should may might must shall " +
    "i you he she it we they me him her us them my your his its our their this that these those there here " +
    "some any what who when where which how up out off just very too also").split(" "));
  const ENDINGS = ["s", "es", "ed", "d", "ing", "'s", "ly"];
  const endingPair = (a, b) => a !== b && (ENDINGS.some((x) => a === b + x || b === a + x) ||
    (a.length > 4 && b.length > 4 && a.slice(0, -2) === b.slice(0, -3)));
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function errCat(tk, shown, idx, typed) {
    if (/\d/.test(tk)) return "number";
    if (typed.some((e) => endingPair(e, tk))) return "ending";
    if (tk.length >= 4 && typed.some((e) => e[0] === tk[0] && lev(e, tk) <= 2)) return "spelling";
    if (tk.includes("'")) return "contraction";
    if (idx > 0 && /^[A-Z][a-z]/.test(shown.replace(/^[^\w]+/, "")) && !/^I('|$)/.test(shown)) return "name";
    if (FUNC.has(tk)) return "func";
    return "content";
  }
  // Từ kết quả U.wordDiff (gõ cả câu)
  function classifyDiff(d) {
    const cats = [];
    d.words.forEach((w, i) => { if (w.s === "miss") U.tokens(w.t).forEach((tk) => cats.push(errCat(tk, w.t, i, d.extra))); });
    return cats;
  }
  // Ô trống: đáp án đúng `ans`, người học gõ `typed`; isStart: ô ở đầu câu
  function classifyBlank(ans, typed, isStart) {
    const ty = U.tokens(typed);
    return U.tokens(ans).filter((tk) => !ty.includes(tk)).map((tk) => errCat(tk, ans, isStart ? 0 : 1, ty));
  }

  // ---------------- Ước lượng điểm TOEIC Listening ----------------
  // Mô hình Rasch đơn giản có tính xác suất đoán: P(đúng) = g + (1-g)·σ(1.7·(θ − d)).
  // d theo độ khó cuốn sách; θ ước lượng bằng cực đại hậu nghiệm (prior N(0, 1.5²)) trên lưới.
  // Quy đổi: Listening ≈ 250 + 110·θ (θ=0 ≈ làm đúng một nửa Developing). Đây là ước lượng thô, không phải điểm ETS.
  const DIFF = { basic: -1, developing: 0, expanding: 1, toeic: 0.8 };
  const sig = (x) => 1 / (1 + Math.exp(-x));
  function fitTheta(items) {
    if (items.length < 8) return null;
    let best = 0, bestL = -Infinity;
    for (let th = -3; th <= 3.5; th += 0.05) {
      let L = -(th * th) / (2 * 2.25);
      for (const it of items) {
        const p = it.g + (1 - it.g) * sig(1.7 * (th - it.d));
        L += it.ok ? Math.log(p) : Math.log(1 - p + 1e-9);
      }
      if (L > bestL) { bestL = L; best = th; }
    }
    return best;
  }
  const toScore = (th) => Math.max(5, Math.min(495, Math.round((250 + 110 * th) / 5) * 5));
  const itemFor = (q, ok) => ({ d: (DIFF[q._book] ?? 0) + (String(q._key)[0] === "T" ? 0.3 : 0), g: guessRate(q), ok: !!ok, book: q._book, q });

  // Lần làm đầu tiên của mỗi câu (theo nhật ký), trong khoảng [from, to]
  function firstAttempts(from = 0, to = Date.now()) {
    const idx = index(), seen = new Set(), out = [];
    for (const e of Store.data.log) {
      if (e.kind !== "quiz" || seen.has(e.ref)) continue;
      seen.add(e.ref);
      if (e.at < from || e.at > to) continue;
      const q = idx[e.ref];
      if (!q || q.example) continue;
      out.push(Object.assign(itemFor(q, e.ok), { at: e.at, ref: e.ref }));
    }
    return out;
  }
  function estimate(items) {
    const th = fitTheta(items);
    return th == null ? null : { theta: th, score: toScore(th), n: items.length };
  }
  // Chuỗi ước lượng theo tuần (cửa sổ 6 tuần, tuần kết thúc hôm nay)
  function weeklyEstimates(weeks = 12) {
    const all = firstAttempts(), out = [];
    const end0 = new Date(); end0.setHours(23, 59, 59, 999);
    for (let w = weeks - 1; w >= 0; w--) {
      const end = end0.getTime() - w * 7 * DAY;
      const its = all.filter((x) => x.at <= end && x.at > end - 42 * DAY);
      const e = estimate(its);
      out.push({ end, score: e ? e.score : null, n: its.length });
    }
    for (const p of Store.data.placement || []) {
      const slot = out.find((o) => p.at <= o.end && p.at > o.end - 7 * DAY);
      if (slot && slot.score == null) { slot.score = p.est; slot.placement = true; slot.plSrc = p.src === "ets-cat" ? "đánh giá nhanh" : "kiểm tra đầu vào"; }
    }
    for (const a of (window.Ets ? Ets.attemptsFull() : [])) {
      const slot = out.find((o) => a.at <= o.end && a.at > o.end - 7 * DAY);
      if (slot) { slot.score = a.scaled; slot.ets = true; slot.placement = false; }
    }
    return out;
  }
  // Ước lượng chỉ từ bài làm trong sách (mô hình Rasch) — chưa hiệu chỉnh theo đề ETS
  function modelEstimate() {
    const e = estimate(firstAttempts(Date.now() - 42 * DAY));
    const pl = (Store.data.placement || []).slice(-1)[0];
    if (e && e.n >= 30) return Object.assign(e, { src: "bài làm 6 tuần gần nhất" });
    if (pl && (!e || pl.at > Date.now() - 42 * DAY)) return { score: pl.est, n: pl.n, src: pl.src === "ets-cat" ? "đánh giá nhanh" : "bài kiểm tra đầu vào" };
    return e ? Object.assign(e, { src: "bài làm 6 tuần gần nhất (ít dữ liệu)" }) : null;
  }
  // Ước lượng hiện tại: ưu tiên điểm đề ETS full gần đây (≤ 45 ngày), nếu không thì mô hình đã hiệu chỉnh theo độ lệch ETS
  function currentEstimate() {
    const base = modelEstimate();
    const E = window.Ets, last = E && E.latestFull();
    const r5 = (x) => Math.max(5, Math.min(495, Math.round(x / 5) * 5));
    // đánh giá nhanh thích ứng (20 câu ETS) trong 21 ngày, mới hơn đề full: trộn 60% với bài làm
    const cat = (Store.data.placement || []).filter((x) => x.src === "ets-cat").slice(-1)[0];
    if (cat && cat.at > Date.now() - 21 * DAY && (!last || cat.at > last.at)) {
      const d = new Date(cat.at).toLocaleDateString("vi-VN");
      if (base && base.n >= 30 && /^bài làm/.test(base.src) && !/ít dữ liệu/.test(base.src))
        return { score: r5(0.6 * cat.est + 0.4 * base.score), n: base.n, src: `đánh giá nhanh ${d} (60%) + bài làm (40%)` };
      return { score: cat.est, n: cat.n, src: `đánh giá nhanh ETS ngày ${d} (±${cat.pm || 50})` };
    }
    if (last && last.at > Date.now() - 45 * DAY) {
      const d = new Date(last.at).toLocaleDateString("vi-VN");
      if (base && base.n >= 30 && base.at == null && /^bài làm/.test(base.src) && !/ít dữ liệu/.test(base.src))
        return { score: r5(0.7 * last.scaled + 0.3 * base.score), n: base.n, src: `đề ETS ${d} (70%) + bài làm (30%)`, ets: last.scaled };
      return { score: last.scaled, n: 100, src: `đề ETS ngày ${d}`, ets: last.scaled };
    }
    const off = E && E.offset();
    if (base && off && /^bài làm/.test(base.src)) {
      const adj = Math.max(-100, Math.min(100, Math.round(off * 0.8)));
      return Object.assign({}, base, { score: r5(base.score + adj), src: `${base.src} · hiệu chỉnh theo đề ETS ${adj >= 0 ? "+" : ""}${adj}` });
    }
    return base;
  }

  // ---------------- Thống kê theo nhóm ----------------
  function accBy(items, keyFn) {
    const g = {};
    for (const it of items) { const k = keyFn(it); if (!k) continue; const x = (g[k] = g[k] || { ok: 0, n: 0 }); x.n++; if (it.ok) x.ok++; }
    return g;
  }
  const byType = (items) => accBy(items, (it) => qType(it.q));
  const byPart = (items) => accBy(items, (it) => it.part || qPart(it.book, it.q._key, it.q));

  // Tốc độ nghe hiểu: điểm chép chính tả lần đầu theo tốc độ nói của câu (từ/phút)
  const SPEED = [[0, 140, "< 140"], [140, 165, "140–165"], [165, 190, "165–190"], [190, 999, "≥ 190"]];
  function speedProfile() {
    const b = SPEED.map(([lo, hi, label]) => ({ lo, hi, label, sum: 0, n: 0 }));
    for (const [ref, r] of Object.entries(Store.data.dict)) {
      if (r.first == null) continue;
      const ln = lineOf(ref);
      if (!ln || ln.start == null || !(ln.end > ln.start)) continue;
      const toks = U.tokens(ln.text).length;
      if (toks < 3) continue;
      const wpm = (toks / (ln.end - ln.start)) * 60;
      const x = b.find((k) => wpm >= k.lo && wpm < k.hi); x.sum += r.first; x.n++;
    }
    b.forEach((x) => (x.avg = x.n ? x.sum / x.n : null));
    const ok = b.filter((x) => x.n >= 5 && x.avg >= 0.8);
    return { buckets: b, max: ok.length ? ok[ok.length - 1] : null };
  }

  // Độ nhớ: unit xong (≥ 90% câu đã làm) → kiểm tra lại sau 7 và 30 ngày
  function markUnitDone(book, key) {
    const k = `${book}:${key}`, ud = Store.data.unitDone;
    if (ud[k]) return;
    const u = String(key)[0] === "T" ? Content.getTest(book, +String(key).slice(1)) : Content.get(book, +key);
    if (!u) return;
    const qs = u._questions.filter((q) => !q.example);
    const rs = qs.map((q) => Store.data.quiz[`${book}:${key}:${q.id}`]).filter(Boolean);
    if (!qs.length || rs.length / qs.length < 0.9) return;
    ud[k] = { at: Date.now(), acc0: rs.filter((r) => r.first ?? r.ok).length / rs.length };
    Store.save();
  }
  function retentionDue(now = Date.now()) {
    const out = [];
    for (const [k, v] of Object.entries(Store.data.unitDone)) {
      const age = now - v.at;
      if (!v.r7 && age >= 7 * DAY) out.push({ k, stage: "r7" });
      else if (v.r7 && !v.r30 && age >= 30 * DAY) out.push({ k, stage: "r30" });
    }
    return out;
  }
  function retentionStats() {
    const s = { r7: { sum: 0, n: 0, base: 0 }, r30: { sum: 0, n: 0, base: 0 } };
    for (const v of Object.values(Store.data.unitDone)) for (const st of ["r7", "r30"]) if (v[st] && v[st].n) {
      s[st].sum += v[st].ok / v[st].n; s[st].base += v.acc0; s[st].n++;
    }
    for (const st of ["r7", "r30"]) { s[st].avg = s[st].n ? s[st].sum / s[st].n : null; s[st].base = s[st].n ? s[st].base / s[st].n : null; }
    return s;
  }
  function relistenDue(now = Date.now()) {
    return Object.values(Store.data.relisten).filter((m) => !m.done && m.due <= now);
  }

  // Thẻ từ vựng: tỉ lệ nhớ khi ôn (FSRS: 1 − lapses/reps với thẻ đã vào ôn)
  function srsRetention() {
    let reps = 0, lapses = 0, mature = 0, total = 0;
    for (const c of Object.values(Store.data.srs)) {
      if (!c.reps) continue; total++;
      reps += c.reps; lapses += c.lapses || 0;
      if (c.state === "review" && c.s >= 21) mature++;
    }
    return { total, mature, rate: reps ? 1 - lapses / reps : null };
  }

  // ---------------- Báo cáo tuần ----------------
  function sumDays(from, to) {
    const t = { sec: 0, quiz: 0, quizOk: 0, dict: 0, dictOk: 0, shadow: 0, review: 0, plays: 0, playLines: 0, tok: 0, err: {}, p2: 0, p2Ok: 0, relisten: 0, relistenOk: 0, active: 0, fl: 0, flOk: 0, loops: 0, why: {} };
    for (const [k, d] of Object.entries(Store.data.days)) {
      const ts = new Date(k + "T12:00:00").getTime();
      if (ts < from || ts > to) continue;
      for (const f of ["sec", "quiz", "quizOk", "dict", "dictOk", "shadow", "review", "plays", "playLines", "tok", "p2", "p2Ok", "relisten", "relistenOk", "fl", "flOk", "loops"]) t[f] += d[f] || 0;
      for (const [c, n] of Object.entries(d.err || {})) t.err[c] = (t.err[c] || 0) + n;
      for (const [c, n] of Object.entries(d.why || {})) if (n > 0) t.why[c] = (t.why[c] || 0) + n;
      if (d.quiz || d.dict || d.review || d.shadow || d.p2) t.active++;
    }
    return t;
  }
  // "Hiểu ngay lần nghe đầu" trong [from, to]: {n, ok, rate} — câu nghe làm lần đầu, đúng khi chỉ nghe 1 lần
  function firstListen(from, to = Date.now()) { const t = sumDays(from, to); return { n: t.fl, ok: t.flOk, rate: t.fl ? t.flOk / t.fl : null }; }
  // Nguyên nhân sai học viên tự chọn trong [from, to]: [{key, icon, label, n, share}] giảm dần
  function whyStats(from, to = Date.now()) {
    const w = sumDays(from, to).why, tot = Object.values(w).reduce((a, b) => a + b, 0);
    return Object.entries(w).filter(([k]) => U.WHY[k]).map(([k, n]) => ({ key: k, icon: U.WHY[k][0], label: U.WHY[k][1], n, share: tot ? n / tot : 0 })).sort((a, b) => b.n - a.n);
  }
  const WHY_RECO = {
    vocab: ["Học từ vựng trước khi nghe: ôn thẻ mỗi ngày, xem tab 🧠 Từ vựng của unit trước khi làm bài", "#/review"],
    sound: ["Tai chưa bắt kịp âm: chép chính tả 5–10 câu mỗi ngày ở 0.75–0.85x, rồi shadowing đúng câu đó", "#/relisten"],
    meaning: ["Nghe ra nhưng chưa hiểu: sau khi làm bài, đọc bản dịch và tìm câu trong lời thoại mà đáp án đã nói bằng cách khác", "#/books"],
    speed: ["Không kịp: luyện đọc trước câu hỏi (Part 3/4) và chế độ 'Như thi thật' (nghe 1 lần)", "#/ability"],
    trap: ["Hay bị bẫy: khi xem lại, so đáp án mình chọn với đáp án đúng; cẩn thận từ nghe giống và từ lặp lại trong bài", "#/relisten"],
  };
  const RECO = {
    num: ["Ôn Basic U5 Dates, U12 Prices, U21 Directions; chép chính tả các câu có số", "#/book/basic/unit/5/dict"],
    gist: ["Nghe cả bài trước khi đọc câu hỏi, tóm tắt 1 câu bằng tiếng Việt; làm các bài 'Listening for gist'", "#/books"],
    infer: ["Luyện Expanding (U4 Apologies, U20 Opinions, U23 Predicaments) và câu 'most likely' ở sách TOEIC", "#/book/expanding/unit/20"],
    detail: ["Đọc trước câu hỏi, gạch từ khoá; nghe lại đúng đoạn ▶ chứa đáp án sau khi làm", "#/ability"],
    pron: ["Làm lại các phần Pronunciation; shadowing chậm 0.75x", "#/books"],
    P1: ["Ôn Basic U2, U3, U20 (tả người/vật) để quen từ vựng tả tranh", "#/book/basic/unit/20"],
    P2: ["Luyện Part 2 đề ETS mỗi ngày 2 lượt (10 câu/lượt, nghe A/B/C bằng audio)", "#/ets/drill/part/2"],
    P3: ["Học các chuyên đề TOEIC (Practice 1 – hội thoại), nghe 1.1x", "#/book/toeic"],
    P4: ["Học Short Talk ở sách TOEIC và các unit Phone Messages / The News", "#/book/toeic"],
    ending: ["Chú ý đuôi -s/-ed khi chép chính tả; làm lại phần phát âm -s/-ed (Basic, Developing)", "#/books"],
    func: ["Chép chính tả chế độ 'Gõ cả câu', nghe chậm 0.75x để bắt a/the/of/to", "#/books"],
    contraction: ["Shadowing câu có I'll, don't, gonna; làm phần Reduction trong Pronunciation", "#/books"],
    number: ["Chép chính tả các câu có số; ôn Basic U5, U12", "#/book/basic/unit/12/dict"],
    name: ["Tên riêng không cần chính xác tuyệt đối — có thể bỏ qua", null],
    spelling: ["Bạn nghe được nhưng viết sai: ôn thẻ từ vựng (Nghe & gõ)", "#/review"],
    content: ["Nghe lại câu nhiều lần, xem lời thoại rồi shadowing câu đó", "#/relisten"],
    relisten: ["Làm Sổ lỗi sai mỗi ngày (5–10 phút)", "#/relisten"],
  };
  function weeklyReport(offsetWeeks = 0) {
    const end = new Date(); end.setHours(23, 59, 59, 999);
    const to = end.getTime() - offsetWeeks * 7 * DAY, from = to - 7 * DAY + 1;
    const cur = sumDays(from, to), prev = sumDays(from - 7 * DAY, from - 1);
    const etsIt = (a, b) => (window.Ets ? Ets.items(a, b) : []);
    const items = firstAttempts(to - 28 * DAY, to).concat(etsIt(to - 28 * DAY, to)); // 4 tuần cho đủ mẫu (gồm câu đề ETS)
    const weekItems = items.filter((x) => x.at >= from);
    const prevItems = firstAttempts(from - 7 * DAY, from - 1).concat(etsIt(from - 7 * DAY, from - 1));
    const groups = [];
    for (const [k, v] of Object.entries(byType(items))) if (v.n >= 5) groups.push({ key: k, label: QTYPE[k], acc: v.ok / v.n, n: v.n });
    for (const [k, v] of Object.entries(byPart(items))) if (v.n >= 5) groups.push({ key: k, label: PART[k], acc: v.ok / v.n, n: v.n });
    const errTot = Object.values(cur.err).reduce((a, b) => a + b, 0);
    const errs = Object.entries(cur.err).map(([k, n]) => ({ key: k, label: ERR[k], n, share: errTot ? n / errTot : 0, rate: cur.tok ? n / cur.tok : 0 }))
      .sort((a, b) => b.n - a.n);
    const strengths = groups.filter((g) => g.acc >= 0.75).sort((a, b) => b.acc - a.acc).slice(0, 3);
    const weak = groups.filter((g) => g.acc < 0.7).sort((a, b) => a.acc - b.acc).slice(0, 3);
    const reco = [];
    weak.forEach((w) => RECO[w.key] && reco.push({ why: `${w.label}: đúng ${Math.round(w.acc * 100)}%`, what: RECO[w.key][0], href: RECO[w.key][1] }));
    errs.filter((e) => e.key !== "name" && e.share >= 0.2).slice(0, 2).forEach((e) =>
      reco.push({ why: `${Math.round(e.share * 100)}% lỗi chép chính tả là "${e.label}"`, what: RECO[e.key][0], href: RECO[e.key][1] }));
    if (window.Ets) Ets.weakTags(to - 28 * DAY, to).slice(0, 2).forEach((w) =>
      reco.push({ why: `Đề ETS · ${w.label}: đúng ${Math.round(w.acc * 100)}% (${w.n} câu)`, what: Ets.RECO[w.key], href: `#/ets/drill/tag/${w.key}` }));
    const whys = whyStats(from - 21 * DAY, to), whyTot = whys.reduce((a, x) => a + x.n, 0);
    if (whyTot >= 5 && whys[0].share >= 0.35) reco.unshift({ why: `${Math.round(whys[0].share * 100)}% câu sai em chọn "${whys[0].label}"`, what: WHY_RECO[whys[0].key][0], href: WHY_RECO[whys[0].key][1] });
    const due = relistenDue().length;
    if (due >= 10) reco.push({ why: `${due} câu trong Sổ lỗi sai đến hạn`, what: RECO.relisten[0], href: RECO.relisten[1] });
    if (cur.active < 3) reco.push({ why: `Tuần này chỉ học ${cur.active} ngày`, what: "Học đều ít nhất 4–5 ngày/tuần, mỗi ngày 30–60 phút hiệu quả hơn học dồn", href: "#/plan" });
    const accW = weekItems.length ? weekItems.filter((x) => x.ok).length / weekItems.length : null;
    const accP = prevItems.length ? prevItems.filter((x) => x.ok).length / prevItems.length : null;
    return { from, to, cur, prev, firstAcc: accW, firstAccPrev: accP, nFirst: weekItems.length, strengths, weak, errs, reco, groups,
      fl: cur.fl ? cur.flOk / cur.fl : null, flPrev: prev.fl ? prev.flOk / prev.fl : null, whys: whyStats(from, to) };
  }

  window.Insight = {
    QTYPE, ERR, PART, qType, qPart, unitTag, guessRate, index, lineOf,
    classifyDiff, classifyBlank, errCat,
    fitTheta, toScore, itemFor, firstAttempts, estimate, weeklyEstimates, currentEstimate, modelEstimate,
    byType, byPart, speedProfile, markUnitDone, retentionDue, retentionStats, relistenDue, srsRetention,
    sumDays, weeklyReport, DIFF, firstListen, whyStats, WHY_RECO,
  };
})();
