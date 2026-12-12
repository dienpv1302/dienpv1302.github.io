// Luyện theo năng lực (dựa trên đề ETS):
//   #/ability                      bản đồ năng lực (mức thành thạo từng kỹ năng) + "Bước tiếp theo"
//   #/ability/check                đánh giá nhanh thích ứng 20 câu (~12 phút) → điểm Listening ± sai số
//   #/ability/train/:tag(/:mode)   luyện thích ứng 1 kỹ năng: chọn câu có xác suất đúng ~60–75%, độ khó đổi theo kết quả
//   #/ability/read/check, #/ability/read/train/:tag(/:mode)   như trên cho Reading (Part 5–7, reading.js / EtsR)
//   Reading: b = BASE_R theo dạng câu + số văn bản (đoạn kép/ba) + độ dài đoạn; thang Reading = 250 + 110θ (riêng với Listening).
// Mô hình: Rasch có xác suất đoán (giống Insight): P(đúng) = g + (1−g)·σ(1.7(θ − b)); θ, b cùng thang với Listening = 250 + 110θ.
//   b của câu = độ khó gốc theo dạng câu (BASE) + tốc độ nói của đoạn (từ/phút) + giọng Anh/Úc + hội thoại 3 người.
//   θ kỹ năng = MAP trên các câu ETS đã làm lần đầu của kỹ năng đó (câu gần đây nặng hơn, nửa đời 30 ngày),
//   prior = năng lực chung; nên kỹ năng ít dữ liệu bám theo năng lực chung, nhiều dữ liệu thì theo kết quả thật.
// Không có độ khó chính thức của ETS: b là ước lượng; sai lệch theo dạng câu tự được θ kỹ năng hấp thụ khi làm nhiều.
(function () {
  if (!window.Ets) return;
  const { html, raw, $, $$ } = U;
  const DAY = 864e5;
  const sig = (x) => 1 / (1 + Math.exp(-x));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const toTh = (L) => (L - 250) / 110;
  const toL = (th) => clamp(Math.round((250 + 110 * th) / 5) * 5, 5, 495);
  const UI = () => Ets._ui;

  // Độ khó gốc theo dạng câu: điểm Listening mà người học "hiểu" được câu dạng này khoảng 50% (chưa tính đoán mò)
  const BASE = {
    "p1-people": 170, "p1-scene": 230,
    "p2-who": 220, "p2-when": 215, "p2-where": 220, "p2-what": 230, "p2-how": 255, "p2-why": 260, "p2-choice": 255,
    "p2-yn": 265, "p2-req": 275, "p2-neg": 300, "p2-stmt": 330,
    "q-who": 245, "q-gist": 255, "q-next": 275, "q-num": 285, "q-suggest": 290, "q-problem": 290, "q-detail": 300,
    "q-graphic": 330, "q-implied": 365,
  };
  const SKILLS = Object.keys(BASE);
  const PART_OF = (tag) => (tag.startsWith("p1") ? 1 : tag.startsWith("p2") ? 2 : 3);
  const guess = (q) => (q.part === 2 ? 1 / 3 : 1 / 4);

  // tốc độ nói của nhóm (từ/phút) từ mốc thời gian Whisper
  function wpm(d, g) {
    if (g._wpm !== undefined) return g._wpm;
    let w = 0, s = 0;
    for (const l of g.lines) if (l.start != null && l.end > l.start) { w += U.tokens(String(l.text).replace(/^\([A-D]\)\s*/, "")).length; s += l.end - l.start; }
    return (g._wpm = s >= 3 ? (w / s) * 60 : null);
  }
  function diffL(q) {
    if (q._bL != null) return q._bL;
    const d = q._d, g = d._g[q.g];
    let D = BASE[q.tag] ?? 280;
    const w = wpm(d, g);
    if (w) D += clamp((w - 150) * 1.2, -30, 40);
    if (q.acc === "Br" || q.acc === "Au") D += 15;
    if (q.part >= 3 && new Set(g.lines.map((l) => l.spk).filter(Boolean)).size >= 3) D += 10;
    return (q._bL = Math.round(D));
  }
  // ---------------- Reading ----------------
  const BASE_R = {
    "r-wordform": 230, "r-pronoun": 240, "r-prep": 265, "r-verb": 270, "r-compare": 280, "r-conj": 290, "r-relative": 300, "r-vocab": 320,
    "r6-sentence": 340, "r7-gist": 260, "r7-detail": 285, "r7-vocab": 300, "r7-not": 330, "r7-intent": 330, "r7-infer": 340, "r7-insert": 360,
  };
  const SKILLS_R = Object.keys(BASE_R);
  const PART_R = (tag) => (tag.startsWith("r7") ? 7 : tag === "r6-sentence" ? 6 : 5);
  const PARTN_R = { 5: "Part 5 · 6 — Ngữ pháp & từ vựng", 6: "Part 6 — Chọn câu điền đoạn", 7: "Part 7 — Đọc hiểu" };
  const isR = (q) => q._d && q._d.section === "rc";
  function diffR(q) {
    if (q._bL != null) return q._bL;
    const g = q._d._g[q.g];
    let D = BASE_R[q.tag] ?? 290;
    if (q.part === 7 && g.docs) {
      const words = g.docs.reduce((s, x) => s + String(x.text || "").split(/\s+/).length, 0);
      D += (g.docs.length - 1) * 15 + clamp((words - 180) * 0.06, -15, 30);
    }
    return (q._bL = Math.round(D));
  }
  const diffOf = (q) => (isR(q) ? diffR(q) : diffL(q));
  const pOk = (th, q) => { const g = isR(q) ? 0.25 : guess(q); return g + (1 - g) * sig(1.7 * (th - toTh(diffOf(q)))); };

  // ---------------- Dữ liệu quan sát ----------------
  const E = () => UI().E();
  async function ensure() {
    const refs = [];
    for (const a of E().att) refs.push(`${a.book}:${a.n}:1`);
    await Ets.loadRefs(refs);
  }
  // câu ETS làm lần đầu (bỏ câu bỏ trống khi luyện), đến thời điểm `to`
  function observations(to = Date.now()) {
    const seen = new Set(), out = [];
    for (const a of E().att) {
      if (a.at > to) continue;
      for (const it of a.items || []) {
        const ref = `${a.book}:${a.n}:${it[0]}`;
        if (seen.has(ref)) continue; seen.add(ref);
        if (it[5] === -1 && a.mode !== "full") continue;
        const r = Ets.resolve(ref);
        if (r && r.q) out.push({ q: r.q, ok: !!it[1], at: a.at });
      }
    }
    return out;
  }
  // θ cực đại hậu nghiệm, prior N(mu, sd²), trọng số theo độ mới (nửa đời 30 ngày)
  function fit(obs, mu, sd, now = Date.now()) {
    if (!obs.length) return mu;
    const ws = obs.map((o) => Math.pow(0.5, Math.max(0, now - o.at) / (30 * DAY)));
    let best = mu, bv = -Infinity;
    for (let th = -3; th <= 3.5001; th += 0.05) {
      let ll = -((th - mu) ** 2) / (2 * sd * sd);
      obs.forEach((o, i) => { const p = clamp(pOk(th, o.q), 0.001, 0.999); ll += ws[i] * Math.log(o.ok ? p : 1 - p); });
      if (ll > bv) { bv = ll; best = th; }
    }
    return best;
  }
  const mastery = (th, tag) => Math.round(100 * sig(1.7 * (th - toTh(BASE[tag] ?? BASE_R[tag]))));
  // ---- Reading: dữ liệu & hồ sơ ----
  const R = () => window.EtsR && EtsR.IDX.length ? EtsR : null;
  async function ensureR() {
    if (!R()) return;
    const S = Store.data.etsR || { att: [] };
    await EtsR.loadRefs((S.att || []).map((a) => `${a.book}:R${a.n}:101`));
  }
  function observationsR(to = Date.now()) {
    if (!R()) return [];
    const seen = new Set(), out = [];
    for (const a of (Store.data.etsR || {}).att || []) {
      if (a.at > to) continue;
      for (const it of a.items || []) {
        const ref = `${a.book}:R${a.n}:${it[0]}`;
        if (seen.has(ref)) continue; seen.add(ref);
        if (it[5] === -1 && a.mode !== "full") continue;
        const r = EtsR.resolve(ref);
        if (r && r.q) out.push({ q: r.q, ok: !!it[1], at: a.at });
      }
    }
    return out;
  }
  // điểm Reading: đề full / đánh giá nhanh (EtsR.estimate) → nếu không có thì từ câu đã làm (≥ 15 câu)
  function profileR(to = Date.now()) {
    const est = R() ? EtsR.estimate() : null, lEst = Insight.currentEstimate();
    const th0 = est ? toTh(est.score) : lEst ? toTh(lEst.score - 30) : 0;
    const obs = observationsR(to);
    const thG = obs.length >= 8 ? fit(obs, th0, est ? 0.7 : 1.5, to) : th0;
    const skills = {};
    for (const tag of SKILLS_R) {
      const os = obs.filter((o) => o.q.tag === tag), ok = os.filter((o) => o.ok).length;
      const th = fit(os, thG, 0.8, to);
      skills[tag] = { tag, label: EtsR.TAG[tag], th, n: os.length, ok, m: mastery(th, tag), part: PART_R(tag) };
    }
    const score = est ? est.score : obs.length >= 15 ? toL(thG) : null;
    return { thG, L: toL(thG), est, score, src: est ? est.src : obs.length >= 15 ? `ước lượng từ ${obs.length} câu Reading` : null, n: obs.length, skills };
  }

  // Hồ sơ năng lực: θ chung + từng kỹ năng
  function profile(to = Date.now()) {
    const est = Insight.currentEstimate();
    const th0 = est ? toTh(est.score) : 0;
    const obs = observations(to);
    const thG = obs.length >= 8 ? fit(obs, th0, est ? 0.7 : 1.5, to) : th0;
    const skills = {};
    for (const tag of SKILLS) {
      const os = obs.filter((o) => o.q.tag === tag);
      const th = fit(os, thG, 0.8, to);
      const ok = os.filter((o) => o.ok).length;
      skills[tag] = { tag, label: Ets.TAG[tag], th, n: os.length, ok, m: mastery(th, tag), part: PART_OF(tag) };
    }
    return { thG, L: toL(thG), est, n: obs.length, skills };
  }
  // dạng cần luyện: ưu tiên dạng đã có câu sai (mức thành thạo thấp nhất); nếu không có thì dạng ít dữ liệu nhất
  function pickWeak(P) {
    const all = Object.values(P.skills);
    const wrong = all.filter((s) => s.n > s.ok && s.m < 75).sort((x, y) => x.m - y.m || x.ok / x.n - y.ok / y.n);
    if (wrong.length) return { s: wrong[0], why: `Mức thành thạo ${wrong[0].m}% (đúng ${wrong[0].ok}/${wrong[0].n} câu) — yếu nhất hiện tại.` };
    const unk = all.filter((s) => s.n < 4).sort((x, y) => x.m - y.m)[0];
    if (unk) return { s: unk, why: `Các dạng đã làm đều tốt. Dạng này mới có ${unk.n} câu — cần kiểm tra thêm.` };
    const low = all.filter((s) => s.m < 75).sort((x, y) => x.m - y.m)[0];
    return low ? { s: low, why: `Mức thành thạo ${low.m}% — chưa vững.` } : null;
  }
  const level = (s) => (s.n < 4 ? "unk" : s.m < 50 ? "bad" : s.m < 75 ? "mid" : "good");
  const band = (L) => (L < 250 ? 0 : L < 350 ? 1 : 2);
  const BAND = ["Nền tảng (< 250)", "Trung cấp (250–345)", "Khá (≥ 350)"];
  const MODES = {
    learn: { label: "Học kỹ", desc: "nghe lại thoải mái, đọc trước câu hỏi 20 giây", replay: true, feedback: true, pre: { 3: 20, 4: 18 } },
    practice: { label: "Luyện", desc: "đọc trước 15/12 giây, được nghe lại", replay: true, feedback: true, pre: { 3: 15, 4: 12 } },
    exam: { label: "Như thi thật", desc: "nghe 1 lần, đọc trước 8 giây", replay: false, feedback: true, pre: { 3: 8, 4: 8 } },
    cat: { label: "Đánh giá", desc: "", replay: false, feedback: false, pre: { 3: 8, 4: 8 } },
  };
  const modeFor = (L) => ["learn", "practice", "exam"][band(L)];

  // ---------------- Gợi ý bài trong sách theo kỹ năng ----------------
  const NUMERIC = /date|time|number|price|money|shop|schedul|calendar|cost|plan/i;
  function unitFor(tag, b) {
    const map = window.TFL_TOEIC_MAP || {};
    const p = PART_OF(tag), want = p === 3 ? ["P3", "P4"] : ["P" + p];
    const books = b === 0 ? ["basic", "developing"] : ["developing", "expanding", "toeic"];
    const done = Store.data.unitDone || {};
    const cands = [];
    for (const bk of books) {
      const B = Content.book(bk); if (!B) continue;
      for (const u of B.units || []) {
        const m = bk === "toeic" ? [1, ["P3", "P4"]] : (map[bk] || {})[u.n];
        if (!m || m[0] !== 1 || !m[1].some((x) => want.includes(x))) continue;
        if (done[`${bk}:${u.n}`]) continue;
        const score = (tag === "q-num" || tag === "p2-when") && NUMERIC.test(`${u.title} ${u.topic || ""}`) ? 0 : 1;
        cands.push({ bk, u, score, B });
      }
    }
    cands.sort((a, b2) => a.score - b2.score);
    const c = cands[0];
    return c ? { href: `#/book/${c.bk}/unit/${c.u.n}`, label: `${c.B.title} · ${c.bk === "toeic" ? "Chuyên đề" : "Unit"} ${c.u.n}: ${c.u.title}` } : null;
  }

  // ---------------- Bước tiếp theo ----------------
  async function next() {
    await ensure();
    const P = profile(), acts = [];
    const L = P.est ? P.est.score : P.L, b = band(L), mode = modeFor(L);
    const full = Ets.attemptsFull(), lastFull = full.slice(-1)[0];
    const lastCat = (Store.data.placement || []).filter((x) => x.src === "ets-cat").slice(-1)[0];
    let weak = null;
    if (P.n < 15) {
      acts.push({ icon: "📏", title: "Đánh giá nhanh năng lực (20 câu, ~12 phút)", href: "#/ability/check",
        why: P.n ? `Mới có ${P.n} câu ETS — chưa đủ để biết kỹ năng nào mạnh, yếu.` : "Chưa có kết quả đề ETS nào: làm 20 câu thích ứng để app biết bắt đầu từ đâu." });
    } else {
      const pw = pickWeak(P);
      weak = pw && pw.s;
      const why = pw ? pw.why : "";
      if (weak) {
        if (b === 0 || (b === 1 && weak.part >= 3)) {
          const u = unitFor(weak.tag, b);
          if (u) acts.push({ icon: "📘", title: `Học bài: ${u.label}`, href: u.href, why: `Nền cho kỹ năng "${weak.label}" (${weak.m}%) — học xong rồi luyện câu ETS cùng dạng.` });
        }
        acts.unshift({ icon: "🎯", title: `Luyện thích ứng: ${weak.label}`, href: `#/ability/train/${weak.tag}/${mode}`,
          why: `${why} Chế độ "${MODES[mode].label}" (${MODES[mode].desc}); câu được chọn vừa sức (~70% đúng).` });
      }
      if (!full.length) acts.push({ icon: "⏱", title: "Thi 1 đề full 45 phút", href: "#/ets", why: "Có điểm quy đổi thật để hiệu chỉnh ước lượng và dự báo." });
      else if (Date.now() - lastFull.at > 28 * DAY) {
        const t = Ets.IDX.tests.filter((x) => x.timed && !Ets.attemptsFull().some((a) => a.book === x.book && a.n === x.n))
          .sort((x, y) => (Ets.reserved(y.book, y.n) ? 1 : 0) - (Ets.reserved(x.book, x.n) ? 1 : 0))[0];
        if (t) acts.push({ icon: "⏱", title: `Thi định kỳ: ${U.etsBook(t.book)} Test ${t.n}`, href: `#/ets/${t.book}/${t.n}/exam`,
          why: `Lần thi full gần nhất cách đây ${Math.round((Date.now() - lastFull.at) / DAY)} ngày — đo lại điểm thật mỗi 3–4 tuần.` });
      } else if (lastCat && Date.now() - lastCat.at > 14 * DAY && Date.now() - lastFull.at > 14 * DAY)
        acts.push({ icon: "📏", title: "Đánh giá nhanh lại (20 câu)", href: "#/ability/check", why: "Đã 2 tuần: kiểm tra xem năng lực thay đổi thế nào." });
    }
    // Reading: 1 việc (đánh giá nhanh hoặc dạng yếu nhất), chèn ở vị trí thứ 2
    let PR = null, weakR = null;
    if (R()) {
      await ensureR();
      PR = profileR();
      const modeR = modeFor(PR.score ?? (L - 30));
      let actR = null;
      if (PR.n < 15) actR = { icon: "📖", title: "Đánh giá nhanh Reading (20 câu, ~15 phút)", href: "#/ability/read/check",
        why: PR.n ? `Mới có ${PR.n} câu Reading — chưa đủ để biết điểm mạnh, yếu.` : "Chưa làm câu Reading nào: 20 câu thích ứng (Part 5, 6, 7) để biết bắt đầu từ đâu." };
      else {
        const pw = pickWeak(PR);
        weakR = pw && pw.s;
        if (weakR) actR = { icon: "📖", title: `Luyện Reading: ${weakR.label}`, href: `#/ability/read/train/${weakR.tag}/${modeR}`,
          why: `${pw.why} ${EtsR.RECO[weakR.tag] || ""}` };
      }
      if (actR) acts.splice(Math.min(1, acts.length), 0, actR);
    }
    const due = Insight.relistenDue().length;
    if (due >= 5) acts.push({ icon: "📒", title: `Ôn Sổ lỗi sai (${due} mục)`, href: "#/relisten", why: "Câu từng sai đến hạn ôn — làm trước khi học mới để không quên." });
    return { P, PR, acts: acts.slice(0, 5), weak, weakR, L, band: b, mode };
  }

  // ---------------- Kho câu ----------------
  async function bank() {
    await Ets.loadAll();
    const out = [];
    for (const d of Object.values(Ets.tests)) {
      if (!UI().timed(d) || Ets.reserved(d.book, d.test)) continue;
      for (const g of d.groups) out.push({ d, g, qs: g.qs.map((x) => d._q[x]), key: `${d.book}:${d.test}:${g.id}` });
    }
    return out;
  }
  const seenQ = (q) => !!E().q[UI().refOf(q)];

  // ---------------- Phiên luyện (chung cho đánh giá & luyện thích ứng) ----------------
  function runSession(el, o) {
    const ui = UI(), token = ui.token(), res = [], M = MODES[o.mode];
    let ended = false;
    const step = () => {
      if (ended) return;
      const it = o.pick(res);
      if (!it) return finish();
      const { d, g, qs } = it;
      el._abItem = it; // để test tự động biết nhóm câu đang hiện
      const ans = {};
      let checked = false;
      el.innerHTML = html`<h1>${o.title} <span class="muted small">${o.counter(res)}</span></h1>
        <div class="progress"><span style="width:${clamp(o.pct(res), 0, 100)}%"></span></div>
        <div class="card ets-group">
          <div class="ets-gh"><span class="muted small">${d.title} · ${Ets.PARTN[g.part]} · câu ${g.qs.join(", ")} · độ khó ≈ ${Math.round(qs.reduce((s, q) => s + diffL(q), 0) / qs.length / 5) * 5}</span></div>
          <div id="ab-pre"></div>
          ${raw(ui.imgTag(g.img, g.part === 1 ? "ets-img p1" : "ets-img"))}
          ${raw(qs.map((q) => `<div class="ets-q" data-qq="${q.n}">${ui.qHead(q, false)}${ui.optsHtml(q, { textless: q.part <= 2 })}</div>`).join(""))}
          <div class="task-foot">${raw(M.replay ? `<button class="btn ghost" id="ab-play">▶ Nghe lại</button>` : `<span class="muted small">${M.label}: chỉ nghe 1 lần</span>`)}
            <button class="btn" id="ab-check">${M.feedback ? "Kiểm tra" : "Câu tiếp ›"}</button></div>
          <div id="ab-script"></div></div>
        <div class="actions"><button class="btn ghost small-btn" id="ab-stop">Kết thúc, xem kết quả</button></div>`;
      let nPlay = 0; // số lần nghe trước khi Kiểm tra (đo "hiểu ngay lần nghe đầu")
      const play = () => { nPlay++; return ui.playWait(d, ...ui.grpSpan(g), o.title, token); };
      if ($("#ab-play", el)) $("#ab-play", el).onclick = play;
      $("#ab-stop", el).onclick = finish;
      $$(".ets-opt", el).forEach((b) => (b.onclick = () => {
        if (checked) return;
        ans[+b.dataset.q] = +b.dataset.i;
        $$(`.ets-opt[data-q="${b.dataset.q}"]`, el).forEach((x) => x.classList.toggle("sel", x === b));
      }));
      $("#ab-check", el).onclick = () => {
        if (checked) return step();
        if (qs.some((q) => ans[q.n] == null)) return U.toast("Hãy trả lời đủ các câu trước đã");
        checked = true; Player.stop();
        for (const q of qs) {
          const ok = ans[q.n] === q.ans;
          res.push({ q, ok, chosen: ans[q.n] }); ui.record(q, ok, { plays: nPlay });
        }
        if (!M.feedback) return step();
        for (const q of qs) {
          const box = $(`[data-qq="${q.n}"]`, el), ok = ans[q.n] === q.ans;
          box.innerHTML = ui.qHead(q, true) + ui.optsHtml(q, { chosen: ans[q.n], show: true }) + (ok ? "" : U.whyHtml(ui.refOf(q)));
          box.classList.add(ok ? "ok" : "bad");
        }
        $("#ab-script", el).innerHTML = `<div class="actions"><button class="btn ghost small-btn" id="ab-replay">▶ Nghe lại đoạn</button></div>` + ui.scriptHtml(d, g, qs);
        $("#ab-replay", el).onclick = play;
        ui.bindScript($("#ab-script", el), d, token);
        $("#ab-check", el).textContent = "Tiếp ›";
      };
      if (g.part >= 3) {
        let left = M.pre[g.part];
        $("#ab-pre", el).innerHTML = html`<div class="pre-read">👀 Đọc trước câu hỏi: <b id="ab-left">${left}</b>s <button class="btn ghost small-btn" id="ab-now">Nghe ngay</button></div>`;
        const cd = setInterval(() => {
          if (!$("#ab-left", el) || !ui.live(token)) return clearInterval(cd);
          if (--left <= 0) { clearInterval(cd); $("#ab-pre", el).innerHTML = ""; play(); } else $("#ab-left", el).textContent = left;
        }, 1000);
        $("#ab-now", el).onclick = () => { clearInterval(cd); $("#ab-pre", el).innerHTML = ""; play(); };
      } else play();
    };
    function finish() {
      if (ended) return; ended = true; Player.stop();
      if (res.length) {
        const byTest = {};
        for (const r of res) { const k = `${r.q._d.book}:${r.q._d.test}`; (byTest[k] = byTest[k] || []).push(UI().itemRow(r.q, r.chosen)); }
        for (const [k, its] of Object.entries(byTest)) {
          const [bk, tn] = k.split(":");
          E().att.push({ id: Date.now() + Math.random(), book: bk, n: +tn, at: Date.now(), mode: "drill", src: o.src, raw: its.filter((x) => x[1]).length, total: its.length, items: its });
        }
        Store.save();
      }
      o.done(res);
    }
    step();
    return () => { ended = true; ui.cancel(); Player.stop(); };
  }

  // ---------------- Trang tổng quan #/ability ----------------
  function skillRows(P, P0, rd = false) {
    const parts = rd ? [5, 6, 7] : [1, 2, 3];
    return parts.map((p) => {
      const ss = (rd ? SKILLS_R : SKILLS).filter((t) => (rd ? PART_R : PART_OF)(t) === p).map((t) => P.skills[t]).sort((a, b) => a.m - b.m);
      if (!ss.length) return "";
      return html`<h3 class="ab-part"><span>${rd ? PARTN_R[p] : p === 3 ? "Part 3 · 4 — Hội thoại & bài nói" : Ets.PARTN[p]}</span>
        <a class="btn small-btn" href="#/ability/${rd ? "read/" : ""}train/part-${p}" title="Luyện mọi dạng câu của Part này, độ khó tự điều chỉnh theo năng lực">🎯 Luyện cả Part</a></h3>${raw(ss.map((s) => {
        const lv = level(s), s0 = P0 && P0.skills[s.tag];
        const dm = s0 && s0.n >= 4 && s.n >= 4 && s.n > s0.n ? s.m - s0.m : 0;
        const color = { bad: "var(--bad)", mid: "var(--mid)", good: "var(--good)", unk: "#b9b9b9" }[lv];
        const bl = (rd ? BASE_R : BASE)[s.tag];
        return html`<div class="skill ab-skill ${lv}"><span>${s.label} ${raw(bl ? U.cefrTag(U.cefrOf(bl, rd ? "R" : "L"), "Độ khó điển hình của dạng câu") : "")}</span>
          ${raw(U.bar(s.m, 100, color))}
          <span class="small"><b>${lv === "unk" ? "?" : s.m + "%"}</b>${raw(dm >= 5 ? ` <span class="up">▲${dm}</span>` : dm <= -5 ? ` <span class="down">▼${-dm}</span>` : "")}
            <span class="muted">${s.n ? `${s.ok}/${s.n}` : "chưa làm"}</span></span>
          <a class="chip" href="#/ability/${rd ? "read/" : ""}train/${s.tag}">Luyện</a></div>`;
      }).join(""))}`;
    }).join("");
  }
  Views.ability = async (p, el) => {
    const nx = await next(), P = nx.P;
    const P0 = profile(Date.now() - 14 * DAY);
    const cnt = (lv) => Object.values(P.skills).filter((s) => level(s) === lv).length;
    const lastCat = (Store.data.placement || []).filter((x) => x.src === "ets-cat").slice(-1)[0];
    const PR = nx.PR, PR0 = PR ? profileR(Date.now() - 14 * DAY) : null;
    const tot = PR && PR.score != null && nx.L != null && P.est ? nx.L + PR.score : null;
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Luyện đề</a> › Năng lực</div>
      <h1>🧭 Luyện theo năng lực</h1>
      <section class="today wide">
        <div class="stat"><b>${nx.L != null ? nx.L : "—"} ${raw(nx.L != null ? U.cefrTag(U.cefrOf(nx.L, "L"), "Trình độ nghe theo mốc CEFR của ETS") : "")}</b><span>Listening hiện tại${raw(P.est ? "" : " (chưa có)")}</span></div>
        <div class="stat"><b>${BAND[nx.band].split(" (")[0]}</b><span>mức · chế độ "${MODES[nx.mode].label}"</span></div>
        ${raw(PR ? html`<div class="stat"><b>${PR.score ?? "—"} ${raw(PR.score != null ? U.cefrTag(U.cefrOf(PR.score, "R"), "Trình độ đọc theo mốc CEFR của ETS") : "")}</b><span>Reading hiện tại${raw(PR.score == null ? " (chưa có)" : "")}</span></div>` : "")}
        ${raw(tot ? html`<div class="stat"><b>${tot}</b><span>TOEIC tổng ước lượng</span></div>` : "")}
        <div class="stat"><b>${P.n}${raw(PR ? ` + ${PR.n}` : "")}</b><span>câu ETS đã làm${raw(PR ? " (nghe + đọc)" : "")}</span></div>
        <div class="stat"><b><span class="good-t">${cnt("good")}</span> / <span class="bad-t">${cnt("bad")}</span></b><span>kỹ năng vững / cần học</span></div>
      </section>
      <div class="card next-steps"><h3>🎯 Bước tiếp theo</h3>
        ${raw(nx.acts.map((a, i) => html`<a class="next-step ${i === 0 ? "first" : ""}" href="${a.href}"><span class="ns-i">${a.icon}</span>
          <span><b>${a.title}</b><span class="muted small">${a.why}</span></span><span class="ns-go">›</span></a>`).join("") || `<p class="muted">Không có việc nào — bạn đã vững mọi kỹ năng đã kiểm tra. Hãy thi 1 đề full mới.</p>`)}
        <p class="muted small">Sau mỗi phiên, mức thành thạo và bước tiếp theo được tính lại.</p></div>
      <div class="row2">
        <div class="card"><h3>🗺 Bản đồ năng lực</h3>
          <p class="muted small">Mức thành thạo = khả năng làm đúng một câu điển hình của dạng đó (đã trừ đoán mò). Đỏ &lt; 50% · vàng 50–74% · xanh ≥ 75% · xám = chưa đủ 4 câu (đang dự đoán theo năng lực chung). ▲▼ = thay đổi so với 2 tuần trước.</p>
          ${raw(skillRows(P, P0))}</div>
        <div class="card"><div class="actions"><a class="btn" href="#/ability/check">📏 Đánh giá nhanh 20 câu</a><a class="btn ghost" href="#/ability/train/auto">🎯 Luyện kỹ năng yếu nhất</a></div>
          <details class="tc-book"><summary><h3>ℹ Cách hoạt động</h3></summary><ol class="small">
            <li><b>Đánh giá nhanh</b> 20 câu thích ứng: đúng thì câu sau khó hơn, sai thì dễ hơn → điểm Listening ± sai số.${raw(lastCat ? ` Lần gần nhất: <b>${lastCat.est}</b> (${new Date(lastCat.at).toLocaleDateString("vi-VN")}).` : "")}</li>
            <li>Mọi câu ETS bạn làm (thi, luyện Part, luyện thích ứng) cập nhật <b>mức thành thạo từng dạng câu</b>.</li>
            <li><b>Bước tiếp theo</b> chọn dạng yếu nhất và cách học theo mức: dưới 250 học bài sách trước rồi luyện câu ETS có nghe lại; 250–345 luyện có đọc trước câu hỏi; từ 350 luyện như thi thật (nghe 1 lần).</li>
            <li>Luyện thích ứng chọn câu có xác suất đúng khoảng 70%: đủ khó để tiến bộ, không quá khó để nản.</li>
            <li>Cứ 3–4 tuần thi 1 đề full (ưu tiên đề 🔒 giữ lại) để đo lại bằng điểm thật.</li></ol>
          <p class="muted small">Độ khó từng câu là ước lượng (dạng câu, tốc độ nói, giọng đọc) — ETS không công bố. Làm khoảng 200–300 câu thì mức thành thạo đáng tin hơn.</p>
          </details></div>
      </div>
      ${raw(PR ? html`<div class="row2">
        <div class="card ab-read"><h3>📖 Bản đồ năng lực Reading</h3>
          <p class="muted small">${PR.score != null ? `Reading ≈ ${PR.score} (${PR.src}).` : "Chưa có điểm Reading."} Cùng cách tính như phần nghe; độ khó câu theo dạng câu, số văn bản và độ dài đoạn.</p>
          ${raw(skillRows(PR, PR0, true))}</div>
        <div class="card"><div class="actions"><a class="btn" href="#/ability/read/check">📖 Đánh giá nhanh Reading</a><a class="btn ghost" href="#/ability/read/train/auto">🎯 Luyện dạng Reading yếu nhất</a></div>
          <details class="tc-book"><summary><h3>ℹ Reading làm gì trước?</h3></summary><ol class="small"><li><b>Đánh giá nhanh Reading</b> 20 câu thích ứng (Part 5: 10 · Part 6: 1 đoạn · Part 7: 2 bài).</li>
            <li>Dạng yếu ở Part 5/6 → luyện thích ứng kèm giải thích ngữ pháp; mục tiêu ≤ 22 giây/câu.</li>
            <li>Part 7 → luyện theo dạng câu hỏi; mục tiêu khoảng 1 phút/câu.</li>
            <li>Đủ dữ liệu thì thi 1 đề Reading 75 phút để có điểm quy đổi và TOEIC tổng.</li></ol>
          <p class="muted small">Hiện có ${EtsR.IDX.length} đề Reading (${EtsR.IDX.length * 100} câu)${EtsR.IDX.length < 4 ? " — kho câu luyện còn nhỏ" : ""}. Đề 🔒 9–10 được giữ để thi định kỳ.</p>
          </details></div>
      </div>` : "")}`;
  };

  // ---------------- Đánh giá nhanh thích ứng #/ability/check ----------------
  const BLUEPRINT = [1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 4, 4]; // 2 + 6 + 3·2 + 3·2 = 20 câu
  Views.abilityCheck = async (p, el) => {
    const B = await bank();
    if (!B.length) throw new Error("Chưa có đề ETS nào đủ mốc thời gian audio");
    const est = Insight.currentEstimate();
    const th0 = est ? toTh(est.score) : 0;
    el.innerHTML = html`<div class="crumbs"><a href="#/ability">Luyện theo năng lực</a> › Đánh giá nhanh</div>
      <h1>📏 Đánh giá nhanh năng lực</h1>
      <div class="card"><p>20 câu ETS thật (Part 1: 2 · Part 2: 6 · Part 3: 6 · Part 4: 6), khoảng 12 phút.</p>
        <ul class="small"><li>Câu hỏi <b>thích ứng</b>: làm đúng thì câu sau khó hơn, sai thì dễ hơn.</li>
          <li>Như phòng thi: nghe 1 lần, Part 3/4 có 8 giây đọc trước câu hỏi. Không xem đáp án cho tới khi xong.</li>
          <li>Kết quả: điểm Listening ± sai số, cập nhật bản đồ năng lực và lộ trình. Câu sai vào Sổ lỗi sai.</li></ul>
        <div class="actions"><button class="btn big" id="ab-go">Bắt đầu</button></div></div>`;
    let cleanup = null;
    $("#ab-go", el).onclick = () => {
      let th = th0; const used = new Set();
      cleanup = runSession(el, {
        title: "📏 Đánh giá nhanh", mode: "cat", src: "ability-check",
        counter: (res) => `${res.length}/20`, pct: (res) => (res.length / 20) * 100,
        pick: (res) => {
          const k = res.reduce((s, r) => s + (r.q.part >= 3 ? 1 / 3 : 1), 0);
          const slot = Math.round(k);
          if (slot >= BLUEPRINT.length) return null;
          if (res.length) th = fit(res.map((r) => ({ q: r.q, ok: r.ok, at: Date.now() })), th0, 1.2);
          const part = BLUEPRINT[slot];
          const cands = B.filter((x) => x.g.part === part && !used.has(x.key) && !x.qs.some(seenQ));
          const pool = cands.length ? cands : B.filter((x) => x.g.part === part && !used.has(x.key));
          if (!pool.length) return null;
          const scored = pool.map((x) => ({ x, s: Math.abs(x.qs.reduce((s, q) => s + toTh(diffL(q)), 0) / x.qs.length - th) + Math.random() * 0.15 }))
            .sort((a, b) => a.s - b.s);
          const pickd = scored[0].x; used.add(pickd.key);
          return pickd;
        },
        done: (res) => {
          const o2 = res.map((r) => ({ q: r.q, ok: r.ok, at: Date.now() }));
          const thF = fit(o2, th0, 1.2);
          // sai số chuẩn ≈ 1/√(thông tin Fisher) của mô hình 3 tham số
          let info = 0;
          for (const o of o2) { const g = guess(o.q), ps = sig(1.7 * (thF - toTh(diffL(o.q)))), pp = g + (1 - g) * ps; info += (1.7 * (1 - g) * ps * (1 - ps)) ** 2 / (pp * (1 - pp)); }
          const se = info > 0 ? 1 / Math.sqrt(info + 1 / 1.44) : 1;
          const L = toL(thF), pm = Math.max(25, Math.round((110 * se) / 5) * 5);
          const ok = res.filter((r) => r.ok).length;
          if (res.length >= 10) {
            Store.data.placement = Store.data.placement || [];
            Store.data.placement.push({ at: Date.now(), est: L, n: res.length, acc: res.length ? ok / res.length : 0, src: "ets-cat", pm });
            Store.save();
          }
          const tg = UI().groupAcc(res.map((r) => ({ ok: r.ok, tag: r.q.tag })), (x) => x.tag);
          el.innerHTML = html`<h1>📏 Kết quả đánh giá nhanh</h1>
            <div class="card result-big"><div><b>${L}</b><span>Listening ước lượng (± ${pm})</span></div><div><b>${ok}/${res.length}</b><span>câu đúng</span></div></div>
            ${raw(res.length < 10 ? `<p class="card warn">Dừng sớm (dưới 10 câu) nên chưa lưu điểm này.</p>` : "")}
            <div class="row2"><div class="card"><h3>Từng câu</h3>${raw(res.map((r) => html`<div class="skill"><span>${r.q._d.title} · câu ${r.q.n}</span><span class="small">${Ets.TAG[r.q.tag]}</span><span>${r.ok ? "✅" : "❌"}</span></div>`).join(""))}</div>
              <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(tg).map(([k, v]) => html`<div class="skill"><span>${Ets.TAG[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
                <p class="muted small">Điểm từ 20 câu có sai số lớn hơn đề full 100 câu. Điểm này được dùng cho "Listening ước lượng" trong 3 tuần (trộn với kết quả bài làm), và có thể dùng để tạo lộ trình.</p>
                <div class="actions"><a class="btn" href="#/ability">Xem bước tiếp theo ›</a><a class="btn ghost" href="#/plan/placement">Cập nhật lộ trình</a></div></div></div>`;
        },
      });
    };
    return () => cleanup && cleanup();
  };

  // ---------------- Luyện thích ứng 1 kỹ năng #/ability/train/:tag ----------------
  Views.abilityTrain = async ({ tag, mode }, el) => {
    let nx = null;
    if (tag === "auto" || !mode) nx = await next();
    if (tag === "auto") {
      if (!nx.weak) { location.hash = "#/ability/check"; return; }
      tag = nx.weak.tag;
    }
    // tag = 1 dạng câu, hoặc "part-1" / "part-2" / "part-3" (Part 3 · 4) = mọi dạng câu của Part đó
    const pm = /^part-([123])$/.exec(tag);
    const tags = pm ? SKILLS.filter((t) => PART_OF(t) === +pm[1]) : [tag];
    if (!pm && !BASE[tag]) throw new Error("Không có kỹ năng " + tag);
    const has = (q) => tags.includes(q.tag);
    mode = MODES[mode] && mode !== "cat" ? mode : nx.mode;
    await ensure();
    const B = (await bank()).filter((x) => x.qs.some(has));
    const P = profile();
    const limit = PART_OF(tags[0]) >= 3 ? 6 : 10;
    const used = new Set();
    const th = Object.fromEntries(tags.map((t) => [t, P.skills[t].th]));
    const baseObs = observations().filter((o) => has(o.q));
    const fresh = B.filter((x) => !x.qs.filter(has).every(seenQ));
    const retry = B.filter((x) => x.qs.some((q) => has(q) && E().q[UI().refOf(q)] && !E().q[UI().refOf(q)].ok && Date.now() - E().q[UI().refOf(q)].at > 3 * DAY));
    const label = pm ? (pm[1] === "3" ? "Part 3 · 4 — mọi dạng câu" : Ets.PARTN[+pm[1]] + " — mọi dạng câu") : Ets.TAG[tag];
    if (!fresh.length && !retry.length) {
      el.innerHTML = html`<h1>🎯 ${label}</h1><div class="card"><p>Đã làm hết câu ${pm ? "của Part này" : "dạng này"} trong các đề đang mở (đề 🔒 được giữ để thi định kỳ).</p><a class="btn" href="#/ability">‹ Luyện theo năng lực</a></div>`;
      return;
    }
    let groups = 0; const tagSeen = {};
    return runSession(el, {
      title: `🎯 ${label}`, mode, src: "ability-train",
      counter: () => `${groups}/${limit} · ${MODES[mode].label}`, pct: () => (groups / limit) * 100,
      pick: (res) => {
        if (groups >= limit) return null;
        // cập nhật năng lực từng dạng câu đã gặp trong phiên
        const mine = res.filter((r) => has(r.q)).map((r) => ({ q: r.q, ok: r.ok, at: Date.now() }));
        for (const t of new Set(mine.map((m) => m.q.tag))) th[t] = fit(baseObs.filter((o) => o.q.tag === t).concat(mine.filter((m) => m.q.tag === t)), P.thG, 0.8);
        const pool = fresh.filter((x) => !used.has(x.key)).length ? fresh.filter((x) => !used.has(x.key)) : retry.filter((x) => !used.has(x.key));
        if (!pool.length) return null;
        const scored = pool.map((x) => {
          const tq = x.qs.filter(has);
          // luyện cả Part: trừ điểm dạng câu đã gặp nhiều trong phiên để trải đều các dạng
          return { x, s: Math.abs(tq.reduce((s, q) => s + pOk(th[q.tag], q), 0) / tq.length - 0.7) + Math.random() * 0.05 + (pm ? 0.08 * (tagSeen[tq[0].tag] || 0) : 0) };
        }).sort((a, b) => a.s - b.s);
        const pk = scored[0].x; used.add(pk.key); groups++;
        for (const t of new Set(pk.qs.filter(has).map((q) => q.tag))) tagSeen[t] = (tagSeen[t] || 0) + 1;
        return pk;
      },
      done: (res) => {
        const mine = res.filter((r) => has(r.q));
        const P1 = profile();
        const ok = res.filter((r) => r.ok).length;
        const s0 = P.skills[tags[0]], after = P1.skills[tags[0]];
        // luyện cả Part: bảng thay đổi mức thành thạo từng dạng câu đã gặp
        const seenTags = [...new Set(mine.map((r) => r.q.tag))];
        const rows = pm ? seenTags.map((t) => { const a0 = P.skills[t], a1 = P1.skills[t], k = mine.filter((r) => r.q.tag === t);
          return html`<div class="skill"><span>${a1.label}</span>${raw(U.bar(a1.m, 100))}<span class="small">${a0.n >= 4 ? a0.m + "% → " : ""}<b>${a1.m}%</b> <span class="muted">${k.filter((r) => r.ok).length}/${k.length}</span></span></div>`; }).join("") : "";
        el.innerHTML = html`<h1>🎯 ${label}: kết quả</h1>
          <div class="card result-big"><div><b>${mine.filter((r) => r.ok).length}/${mine.length}</b><span>${pm ? "câu của Part này đúng" : "câu dạng này đúng"}</span></div>
            ${raw(pm ? html`<div><b>${seenTags.length}</b><span>dạng câu đã gặp</span></div>` : html`<div><b>${s0.n >= 4 ? s0.m + "% → " : ""}${after.m}%</b><span>mức thành thạo</span></div>`)}<div><b>${ok}/${res.length}</b><span>tổng số câu đúng</span></div></div>
          ${raw(pm ? html`<div class="card"><h3>Mức thành thạo từng dạng câu</h3>${raw(rows)}</div>` : "")}
          <div class="card">${raw(pm ? "" : html`<p class="small">${Ets.RECO[tag] || ""}</p>`)}
            <p class="muted small">Câu sai đã vào Sổ lỗi sai (ôn lại sau hôm sau → 3 → 7 → 21 → 60 ngày). Mở lời thoại các câu sai và chép chính tả câu chứa đáp án để nhớ lâu hơn.</p>
            <div class="actions"><a class="btn" href="#/ability">Bước tiếp theo ›</a><a class="btn ghost" href="#/ability/train/${tag}/${mode}" onclick="setTimeout(()=>dispatchEvent(new HashChangeEvent('hashchange')),0)">${pm ? "Luyện tiếp Part này" : "Luyện tiếp dạng này"}</a></div></div>`;
      },
    });
  };

  // ---------------- Reading: đánh giá nhanh & luyện thích ứng ----------------
  async function bankR() {
    await EtsR.loadAll();
    const out = [];
    for (const d of Object.values(EtsR.tests)) {
      if (EtsR.reserved(d.book, d.test)) continue;
      for (const g of d.groups) out.push({ d, g, qs: g.qs.map((x) => d._q[x]), key: `${d.book}:R${d.test}:${g.id}` });
    }
    return out;
  }
  const seenR = (q) => !!((Store.data.etsR || {}).q || {})[EtsR.refOf(q)];
  const BLUE_R = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 7, 7]; // 10 + 4 + ~6 câu
  Views.abilityReadCheck = async (p, el) => {
    if (!R()) throw new Error("Chưa có đề Reading nào");
    const B = await bankR();
    await ensureR();
    const P = profileR(), th0 = P.thG;
    el.innerHTML = html`<div class="crumbs"><a href="#/ability">Luyện theo năng lực</a> › Đánh giá nhanh Reading</div>
      <h1>📖 Đánh giá nhanh Reading</h1>
      <div class="card"><p>Khoảng 20 câu ETS thật: Part 5 (10 câu) · Part 6 (1 đoạn, 4 câu) · Part 7 (2 bài đọc), khoảng 15 phút.</p>
        <ul class="small"><li>Câu hỏi <b>thích ứng</b>: làm đúng thì câu sau khó hơn, sai thì dễ hơn. Không xem đáp án cho tới khi xong.</li>
          <li>App ghi thời gian từng câu (mục tiêu Part 5 ≤ 22 giây, Part 7 ≈ 1 phút).</li>
          <li>Kết quả: điểm Reading ± sai số, bản đồ năng lực Reading. Câu sai vào Sổ lỗi sai.</li></ul>
        <div class="actions"><button class="btn big" id="ab-go">Bắt đầu</button></div></div>`;
    let cleanup = null;
    $("#ab-go", el).onclick = () => {
      let th = th0, k = 0; const used = new Set();
      cleanup = EtsR.runSession(el, {
        title: "📖 Đánh giá nhanh Reading", mode: "cat", src: "ability-check",
        counter: (res) => `${res.length} câu`, pct: () => (k / BLUE_R.length) * 100,
        pick: (res) => {
          if (k >= BLUE_R.length) return null;
          if (res.length) th = fit(res.map((r) => ({ q: r.q, ok: r.ok, at: Date.now() })), th0, 1.2);
          const part = BLUE_R[k];
          let pool = B.filter((x) => x.g.part === part && !used.has(x.key) && !x.qs.some(seenR) && (part !== 7 || x.qs.length <= 3));
          if (!pool.length) pool = B.filter((x) => x.g.part === part && !used.has(x.key));
          if (!pool.length) { k++; return null; }
          const pk = pool.map((x) => ({ x, s: Math.abs(x.qs.reduce((s2, q) => s2 + toTh(diffR(q)), 0) / x.qs.length - th) + Math.random() * 0.15 }))
            .sort((a, b) => a.s - b.s)[0].x;
          used.add(pk.key); k++;
          return pk;
        },
        done: (res) => {
          const o2 = res.map((r) => ({ q: r.q, ok: r.ok, at: Date.now() }));
          const thF = fit(o2, th0, 1.2);
          let info = 0;
          for (const o of o2) { const ps = sig(1.7 * (thF - toTh(diffR(o.q)))), pp = 0.25 + 0.75 * ps; info += (1.7 * 0.75 * ps * (1 - ps)) ** 2 / (pp * (1 - pp)); }
          const se = info > 0 ? 1 / Math.sqrt(info + 1 / 1.44) : 1;
          const Lr = toL(thF), pm = Math.max(25, Math.round((110 * se) / 5) * 5), ok = res.filter((r) => r.ok).length;
          if (res.length >= 10) { (Store.data.placementR = Store.data.placementR || []).push({ at: Date.now(), est: Lr, n: res.length, acc: ok / res.length, pm }); Store.save(); }
          const avg = (pp) => { const x = res.filter((r) => r.q.part === pp); return x.length ? Math.round(x.reduce((s2, r) => s2 + r.sec, 0) / x.length) : null; };
          const tg = UI().groupAcc(res.map((r) => ({ ok: r.ok, tag: r.q.tag })), (x) => x.tag);
          el.innerHTML = html`<h1>📖 Kết quả đánh giá nhanh Reading</h1>
            <div class="card result-big"><div><b>${Lr}</b><span>Reading ước lượng (± ${pm})</span></div><div><b>${ok}/${res.length}</b><span>câu đúng</span></div>
              ${raw([5, 7].filter(avg).map((pp) => html`<div><b>${avg(pp)}s</b><span>mỗi câu Part ${pp} (mục tiêu ${EtsR.TARGET[pp]}s)</span></div>`).join(""))}</div>
            ${raw(res.length < 10 ? `<p class="card warn">Dừng sớm (dưới 10 câu) nên chưa lưu điểm này.</p>` : "")}
            <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(tg).map(([kk, v]) => html`<div class="skill"><span>${EtsR.TAG[kk]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
              <p class="muted small">Điểm từ ~20 câu có sai số lớn hơn đề 100 câu; được dùng làm "Reading hiện tại" trong 3 tuần.</p>
              <div class="actions"><a class="btn" href="#/ability">Xem bước tiếp theo ›</a></div></div>`;
        },
      });
    };
    return () => cleanup && cleanup();
  };
  Views.abilityReadTrain = async ({ tag, mode }, el) => {
    if (!R()) throw new Error("Chưa có đề Reading nào");
    let nx = null;
    if (tag === "auto" || !mode) nx = await next();
    if (tag === "auto") { if (!nx.weakR) { location.hash = "#/ability/read/check"; return; } tag = nx.weakR.tag; }
    // tag = 1 dạng câu, hoặc "part-5" / "part-6" / "part-7" = mọi dạng câu của Part đó
    const pm = /^part-([567])$/.exec(tag);
    const tags = pm ? SKILLS_R.filter((t) => PART_R(t) === +pm[1]) : [tag];
    if (!pm && !BASE_R[tag]) throw new Error("Không có dạng câu " + tag);
    const has = (q) => tags.includes(q.tag);
    await ensureR();
    const P = profileR();
    if (!["learn", "practice", "exam"].includes(mode)) mode = modeFor(P.score ?? P.L);
    const B = (await bankR()).filter((x) => x.qs.some(has));
    const limit = PART_R(tags[0]) === 7 ? 5 : 10;
    const baseObs = observationsR().filter((o) => has(o.q));
    const qd = (Store.data.etsR || {}).q || {};
    const fresh = B.filter((x) => !x.qs.filter(has).every(seenR));
    const retry = B.filter((x) => x.qs.some((q) => { const r = qd[EtsR.refOf(q)]; return has(q) && r && !r.ok && Date.now() - r.at > 3 * DAY; }));
    const label = pm ? PARTN_R[+pm[1]] + " — mọi dạng câu" : EtsR.TAG[tag];
    if (!fresh.length && !retry.length) {
      el.innerHTML = html`<h1>📖 ${label}</h1><div class="card"><p>Đã làm hết câu ${pm ? "của Part này" : "dạng này"} trong các đề Reading hiện có. Câu sai sẽ được mở lại sau 3 ngày; ôn trong Sổ lỗi sai.</p><a class="btn" href="#/ability">‹ Luyện theo năng lực</a></div>`;
      return;
    }
    const th = Object.fromEntries(tags.map((t) => [t, P.skills[t].th]));
    let picks = 0; const used = new Set(), tagSeen = {};
    return EtsR.runSession(el, {
      title: `📖 ${label}`, mode, src: "ability-train",
      counter: () => `${picks}/${limit} · ${MODES[mode].label}`, pct: () => (picks / limit) * 100,
      pick: (res) => {
        if (picks >= limit) return null;
        const mine = res.filter((r) => has(r.q)).map((r) => ({ q: r.q, ok: r.ok, at: Date.now() }));
        for (const t of new Set(mine.map((m) => m.q.tag))) th[t] = fit(baseObs.filter((o) => o.q.tag === t).concat(mine.filter((m) => m.q.tag === t)), P.thG, 0.8);
        let pool = fresh.filter((x) => !used.has(x.key));
        if (!pool.length) pool = retry.filter((x) => !used.has(x.key));
        if (!pool.length) return null;
        const pk = pool.map((x) => { const tq = x.qs.filter(has); return { x, s: Math.abs(tq.reduce((s2, q) => s2 + pOk(th[q.tag], q), 0) / tq.length - 0.7) + Math.random() * 0.05 + (pm ? 0.08 * (tagSeen[tq[0].tag] || 0) : 0) }; })
          .sort((a, b) => a.s - b.s)[0].x;
        used.add(pk.key); picks++;
        for (const t of new Set(pk.qs.filter(has).map((q) => q.tag))) tagSeen[t] = (tagSeen[t] || 0) + 1;
        // Part 5: 1 câu; Part 6/7: cả nhóm (cùng đoạn văn)
        return pk;
      },
      done: (res) => {
        const mine = res.filter((r) => has(r.q)), P1 = profileR();
        const s0 = P.skills[tags[0]], after = P1.skills[tags[0]];
        const avg = res.length ? Math.round(res.reduce((s2, r) => s2 + r.sec, 0) / res.length) : 0;
        const seenTags = [...new Set(mine.map((r) => r.q.tag))];
        const rows = pm ? seenTags.map((t) => { const a0 = P.skills[t], a1 = P1.skills[t], k = mine.filter((r) => r.q.tag === t);
          return html`<div class="skill"><span>${a1.label}</span>${raw(U.bar(a1.m, 100))}<span class="small">${a0.n >= 4 ? a0.m + "% → " : ""}<b>${a1.m}%</b> <span class="muted">${k.filter((r) => r.ok).length}/${k.length}</span></span></div>`; }).join("") : "";
        el.innerHTML = html`<h1>📖 ${label}: kết quả</h1>
          <div class="card result-big"><div><b>${mine.filter((r) => r.ok).length}/${mine.length}</b><span>${pm ? "câu của Part này đúng" : "câu dạng này đúng"}</span></div>
            ${raw(pm ? html`<div><b>${seenTags.length}</b><span>dạng câu đã gặp</span></div>` : html`<div><b>${s0.n >= 4 ? s0.m + "% → " : ""}${after.m}%</b><span>mức thành thạo</span></div>`)}<div><b>${avg}s</b><span>mỗi câu</span></div></div>
          ${raw(pm ? html`<div class="card"><h3>Mức thành thạo từng dạng câu</h3>${raw(rows)}</div>` : "")}
          <div class="card">${raw(pm ? "" : html`<p class="small">${EtsR.RECO[tag] || ""}</p>`)}
            <p class="muted small">Câu sai đã vào Sổ lỗi sai. Xem lại giải thích 💡 của từng câu sai trước khi luyện tiếp.</p>
            <div class="actions"><a class="btn" href="#/ability">Bước tiếp theo ›</a>${raw(pm ? html`<a class="btn ghost" href="#/ability/read/train/${tag}/${mode}" onclick="setTimeout(()=>dispatchEvent(new HashChangeEvent('hashchange')),0)">Luyện tiếp Part này</a>` : "")}</div></div>`;
      },
    });
  };

  // thẻ nhỏ cho trang Hôm nay / Thống kê
  async function cardHtml() {
    const nx = await next();
    const a = nx.acts[0];
    if (!a) return "";
    return html`<a class="card action next-card" href="${a.href}"><h3>🧭 Bước tiếp theo: ${a.title}</h3>
      <p class="muted small">${a.why}</p><p class="muted small">Bản đồ năng lực: 🏆 Luyện đề › 🧭 Năng lực</p></a>`;
  }
  async function statsHtml() {
    await ensure();
    const P = profile();
    if (P.n < 8) return "";
    const ss = Object.values(P.skills).filter((s) => s.n >= 4).sort((a, b) => a.m - b.m);
    if (!ss.length) return "";
    const row = (s) => html`<div class="skill"><span>${s.label}</span>${raw(U.bar(s.m, 100, s.m < 50 ? "var(--bad)" : s.m >= 75 ? "var(--good)" : ""))}<span class="muted small">${s.m}% · ${s.n} câu</span></div>`;
    return html`<div class="card"><h3>🧭 Mức thành thạo kỹ năng (đề ETS)</h3>
      <p class="muted small">Yếu nhất</p>${raw(ss.slice(0, 3).map(row).join(""))}
      ${raw(ss.length > 3 ? html`<p class="muted small">Mạnh nhất</p>${raw(ss.slice(-3).reverse().map(row).join(""))}` : "")}
      <div class="actions"><a class="btn ghost" href="#/ability">Bản đồ năng lực đầy đủ ›</a></div></div>`;
  }

  // Trình độ CEFR của 1 câu / 1 đề (từ độ khó ước lượng, thang điểm TOEIC → mốc CEFR của ETS)
  const qCefr = (q) => U.cefrOf(diffOf(q), isR(q) ? "R" : "L");
  const qCefrTag = (q) => U.cefrTag(qCefr(q), `Độ khó ước lượng ≈ ${diffOf(q)} điểm`);
  const testMix = (d) => { const qs = Object.values(d._q || {}); return qs.length ? U.cefrMix(qs.map(diffOf), isR(qs[0]) ? "R" : "L") : null; };
  window.Ability = { qCefr, qCefrTag, testMix, BASE, BASE_R, diffR, profileR, observationsR, MODES, diffL, pOk, fit, profile, observations, next, mastery, toL, toTh, cardHtml, statsHtml, unitFor };
})();
