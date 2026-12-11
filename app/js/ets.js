// Đề ETS (Listening 100 câu, bộ ETS 2023 / 2024):
//   #/ets                          tổng quan: điểm ETS, dự báo, chẩn đoán điểm yếu, danh sách đề
//   #/ets/:book/:n/exam            thi thật 45 phút (cả đề hoặc 1 Part), phiếu tô đáp án, điểm quy đổi
//   #/ets/:book/:n/review(/:id)    xem lại từng câu: nghe lại, lời thoại, tô câu chứa đáp án, chép chính tả từng câu
//   #/ets/:book/:n/part/:p         luyện từng Part của 1 đề (đọc trước câu hỏi → nghe → xem lời)
//   #/ets/drill/:kind/:val         luyện theo điểm yếu trên mọi đề (kind: part | tag | acc | wrong)
//   #/ets/vocab                    từ vựng ETS hay gặp → đưa vào ôn thẻ
// Dữ liệu: app/data/ets/index.js (TFL_ETS_INDEX) + app/data/ets/<book>/tNN.js (TFL.registerEts) — tools/build_ets.py.
// Tiến độ: Store.data.ets = {att: [lần thi/luyện], q: {"ets23:1:32": {tries, ok, first, at}}, reserve}.
(function () {
  const { html, raw, esc, $, $$ } = U;
  const IDX = window.TFL_ETS_INDEX || { books: [], tests: [] };
  const DAY = 864e5;
  const tests = {}, pending = {};
  let RUN = 0;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const L4 = "ABCD";
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const fmtDate = (t) => new Date(t).toLocaleDateString("vi-VN");

  // ---------------- Nhãn ----------------
  const TAG = {
    "p1-people": "P1 · Tranh có người", "p1-scene": "P1 · Tranh đồ vật, cảnh",
    "p2-what": "P2 · What / Which", "p2-who": "P2 · Who", "p2-when": "P2 · When", "p2-where": "P2 · Where",
    "p2-why": "P2 · Why", "p2-how": "P2 · How", "p2-yn": "P2 · Câu hỏi Yes/No", "p2-neg": "P2 · Câu hỏi phủ định / đuôi",
    "p2-choice": "P2 · Câu hỏi lựa chọn (or)", "p2-req": "P2 · Đề nghị, yêu cầu, gợi ý", "p2-stmt": "P2 · Câu trần thuật",
    "q-gist": "P3/4 · Chủ đề, mục đích", "q-who": "P3/4 · Nghề, nơi chốn, người nghe", "q-detail": "P3/4 · Chi tiết",
    "q-num": "P3/4 · Số, thời gian, giá", "q-next": "P3/4 · Việc sẽ làm tiếp", "q-suggest": "P3/4 · Đề nghị, yêu cầu",
    "q-problem": "P3/4 · Vấn đề, lo ngại", "q-implied": "P3/4 · Hàm ý câu nói", "q-graphic": "P3/4 · Câu hỏi biểu đồ",
  };
  // gộp về 4 dạng chung của Insight.QTYPE (để báo cáo tuần dùng chung)
  const QMAP = { "p2-req": "infer", "p2-stmt": "infer", "p2-neg": "infer", "q-gist": "gist", "q-who": "gist", "q-next": "infer",
    "q-suggest": "infer", "q-implied": "infer", "q-num": "num", "p2-when": "num" };
  const ACC = { Am: "Giọng Mỹ", Cn: "Giọng Canada", Br: "Giọng Anh", Au: "Giọng Úc" };
  const PARTN = { 1: "Part 1 · Tả tranh", 2: "Part 2 · Hỏi – đáp", 3: "Part 3 · Hội thoại", 4: "Part 4 · Bài nói" };
  const PEOPLE = /\b(man|woman|men|women|people|person|he|she|they|someone|worker|workers|customer|customers|shopper|shoppers|cyclist|diners?|passengers?|pedestrians?|employees?|chef|musicians?|visitors?|one of the|some of the|a group)\b/i;
  function tagOf(q) {
    const s = String(q.q || "").trim(), l = s.toLowerCase();
    if (q.part === 1) return (q.opts || []).filter((o) => PEOPLE.test(o)).length >= 2 ? "p1-people" : "p1-scene";
    if (q.part === 2) {
      if (/^(would you like|could you|can you|would you|will you|why don't|why not|let's|how about|what about|shall we|do you want|would you mind|please|i'd like you|could i|can i|may i)\b/.test(l)) return "p2-req";
      const m = l.match(/^(who|whose|whom|what|which|when|where|why|how)\b/);
      if (m) return { who: "p2-who", whose: "p2-who", whom: "p2-who", what: "p2-what", which: "p2-what", when: "p2-when", where: "p2-where", why: "p2-why", how: "p2-how" }[m[1]];
      if (/\bor\b/.test(l) && /\?$/.test(s)) return "p2-choice";
      if (/^(don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|wouldn't|can't|couldn't|shouldn't)\b/.test(l) ||
        /, ?(isn't|aren't|don't|doesn't|didn't|won't|wouldn't|haven't|hasn't|can't|right|is it|are you|do you|did you|will you|have you|was it|wasn't|weren't|shouldn't|couldn't|isn't it|aren't they)[^,]*\?$/.test(l)) return "p2-neg";
      if (/\?$/.test(s)) return "p2-yn";
      return "p2-stmt";
    }
    if (/look at the graphic/.test(l)) return "q-graphic";
    if (/mean when|imply|why does the (man|woman|speaker) say|when (he|she) says/.test(l)) return "q-implied";
    if (/main(ly)? (topic|purpose|discuss|about)|purpose of|(conversation|talk|message|announcement|broadcast|speech|report|meeting|call|advertisement|episode) (mainly )?about|why is the (man|woman|speaker) calling|what are the speakers (mainly )?discussing|being (advertised|announced)|topic/.test(l)) return "q-gist";
    if (/who (most likely )?(is|are) (the )?(man|woman|men|women|speaker|speakers|listener|listeners|caller)|where (does|do|most likely does|most likely do)\b.*\bwork|what (industry|department|field|kind of (business|company|store|event)|type of (business|company|store|event))|where (is|are) the (conversation|talk|speakers?|listeners?|announcement) |where (most likely )?(is|are|does) (the )?(conversation|talk|announcement)|where most likely|('s|s') (job|profession|occupation)|who most likely/.test(l)) return "q-who";
    if (/(do|happen) next|will (the )?[\w-]+ (most likely )?(do|happen)|going to do|plan(s|ning)? to do|what will (happen|the)/.test(l)) return "q-next";
    if (/suggest|recommend|offer|ask|request|invite|encourage|advise|remind|instruct/.test(l)) return "q-suggest";
    if (/problem|concern|worried|issue|complain|difficult|delay|mistake|wrong/.test(l)) return "q-problem";
    if (/^(when|what time|how much|how many|how long|how often|what day|what date)\b|\b(cost|price|percent|discount|deadline)\b/.test(l)) return "q-num";
    return "q-detail";
  }
  function accentOf(q, d) {
    const ln = (q.ev && d._l[q.ev[0]]) || d._g[q.g].lines[0];
    const g = d._g[q.g];
    // Part 2: giọng người hỏi + giọng người đáp; Part 3/4: giọng người nói câu chứa đáp án
    const spk = (q.part === 2 ? g.lines[1]?.spk : ln?.spk) || g.lines[0]?.spk || "";
    const m = String(spk).match(/-(Am|Cn|Br|Au)\b/);
    return m ? m[1] : null;
  }

  // ---------------- Quy đổi điểm (bảng tham khảo phổ biến, gần đúng ±25) ----------------
  const CONV = [[0, 5], [3, 10], [8, 20], [13, 35], [18, 60], [23, 90], [28, 115], [33, 140], [38, 165], [43, 195], [48, 220],
    [53, 245], [58, 275], [63, 300], [68, 325], [73, 355], [78, 380], [83, 410], [88, 440], [93, 465], [97, 490], [100, 495]];
  function scaled(rawN) {
    const r = Math.max(0, Math.min(100, rawN));
    for (let i = 1; i < CONV.length; i++) {
      const [a, sa] = CONV[i - 1], [b, sb] = CONV[i];
      if (r <= b) return Math.max(5, Math.min(495, Math.round((sa + ((r - a) / (b - a)) * (sb - sa)) / 5) * 5));
    }
    return 495;
  }

  // ---------------- Nạp dữ liệu ----------------
  TFL.registerEts = (d) => {
    d._g = {}; d._l = {}; d._q = {};
    for (const g of d.groups) { d._g[g.id] = g; for (const l of g.lines) { l._g = g; d._l[l.id] = l; } }
    for (const q of d.questions) {
      d._q[q.n] = q; q._d = d; q.tag = tagOf(q); q._t = QMAP[q.tag] || "detail";
    }
    for (const q of d.questions) q.acc = accentOf(q, d);
    tests[`${d.book}:${d.test}`] = d;
  };
  const meta = (book, n) => IDX.tests.find((t) => t.book === book && t.n === +n);
  const bookTitle = (book) => (IDX.books.find((b) => b.id === book) || { title: book }).title;
  function load(book, n) {
    const key = `${book}:${+n}`;
    if (tests[key]) return Promise.resolve(tests[key]);
    const m = meta(book, n);
    if (!m) return Promise.resolve(null);
    if (pending[key]) return pending[key];
    return (pending[key] = new Promise((res) => {
      const s = document.createElement("script");
      s.src = `app/data/ets/${m.file}.js`;
      s.onload = () => res(tests[key] || null);
      s.onerror = () => { U.toast(`Không nạp được ${s.src}`); res(null); };
      document.head.appendChild(s);
    }));
  }
  const loadAll = () => Promise.all(IDX.tests.map((t) => load(t.book, t.n)));

  // ---------------- Lưu kết quả ----------------
  const E = () => {
    const d = Store.data;
    d.ets = d.ets || {};
    d.ets.att = d.ets.att || []; d.ets.q = d.ets.q || {};
    if (d.ets.reserve == null) d.ets.reserve = true;
    return d.ets;
  };
  const refOf = (q) => `${q._d.book}:${q._d.test}:${q.n}`;
  function record(q, ok, meta = {}) {
    const ref = refOf(q), r = (E().q[ref] = E().q[ref] || { tries: 0 });
    if (!r.tries) r.first = !!ok;
    r.tries++; r.ok = !!ok; r.at = Date.now();
    const d = Store.day(); d.quiz++; if (ok) d.quizOk++; d.ets = (d.ets || 0) + 1; if (ok) d.etsOk = (d.etsOk || 0) + 1;
    if (!ok && !meta.review) Store.addMistake("e", ref);
    Store.log("ets", ref, !!ok);
  }
  // mục phân tích gọn: [số câu, đúng(1/0), part, tag, giọng, đã chọn(-1 = bỏ trống)]
  const itemRow = (q, chosen) => [q.n, chosen === q.ans ? 1 : 0, q.part, q.tag, q.acc, chosen == null ? -1 : chosen];
  // Đề "giữ để thi định kỳ": 2 đề cuối mỗi bộ, chưa thi full lần nào
  const fullDone = (book, n) => E().att.some((a) => a.book === book && a.n === +n && a.mode === "full");
  const reserved = (book, n) => E().reserve && +n >= 9 && !fullDone(book, n);

  function attemptsFull() { return E().att.filter((a) => a.mode === "full" && a.scaled != null); }
  function latestFull() { return attemptsFull().slice(-1)[0] || null; }
  // độ lệch trung bình (điểm ETS − ước lượng mô hình lúc thi): dùng hiệu chỉnh ước lượng khi chưa có đề ETS gần đây
  function offset() {
    const xs = attemptsFull().filter((a) => a.model != null).map((a) => a.scaled - a.model);
    if (!xs.length) return null;
    const w = xs.slice(-3);
    return Math.round(w.reduce((s, x) => s + x, 0) / w.length);
  }
  // các câu ETS đã làm (lần đầu mỗi câu) trong khoảng thời gian — dạng item của Insight
  function items(from = 0, to = Date.now()) {
    const seen = new Set(), out = [];
    for (const a of E().att) {
      for (const it of a.items || []) {
        const ref = `${a.book}:${a.n}:${it[0]}`;
        if (seen.has(ref)) continue; seen.add(ref);
        if (a.at < from || a.at > to || it[5] === -1 && a.mode !== "full") continue;
        out.push({ ok: !!it[1], at: a.at, book: a.book, part: "P" + it[2], tag: it[3], accent: it[4], n: it[0], ets: true, q: { _t: QMAP[it[3]] || "detail", _key: "E" + a.n } });
      }
    }
    return out;
  }
  function groupAcc(list, keyFn) {
    const g = {};
    for (const it of list) { const k = keyFn(it); if (!k) continue; const x = (g[k] = g[k] || { ok: 0, n: 0 }); x.n++; if (it.ok) x.ok++; }
    return g;
  }
  function weakTags(from = 0, to = Date.now(), minN = 6) {
    return Object.entries(groupAcc(items(from, to), (it) => it.tag)).filter(([, v]) => v.n >= minN)
      .map(([k, v]) => ({ key: k, label: TAG[k], acc: v.ok / v.n, n: v.n })).filter((x) => x.acc < 0.65).sort((a, b) => a.acc - b.acc);
  }

  // ---------------- Gợi ý theo điểm yếu ----------------
  const RECO = {
    "p1-people": "Học động từ tả hành động (is holding, is reaching for, is stacking…); loại phương án tả đúng người nhưng sai hành động. Ôn Basic U20.",
    "p1-scene": "Nắm bị động: has been placed / is being repaired (chỉ dùng khi có người đang làm); chép chính tả câu Part 1.",
    "p2-what": "Bắt từ đi sau What/Which (what time, which floor…) — chính nó quyết định đáp án.",
    "p2-who": "Đáp án Who thường là tên, chức danh, phòng ban hoặc 'I'll…'; cẩn thận phương án lặp từ.",
    "p2-when": "Phân biệt When (thời điểm) với How long / How often; ôn Basic U5 Dates.",
    "p2-where": "Đáp án Where thường là nơi chốn hoặc người giữ ('Ask Tom'); ôn Basic U21 Directions.",
    "p2-why": "Đáp án Why hay bắt đầu bằng Because / To… hoặc giải thích gián tiếp.",
    "p2-how": "Phân loại How + adj/adv (How much, How long, How did… go).",
    "p2-yn": "Đáp án đúng nhiều khi không có Yes/No mà trả lời gián tiếp ('I haven't had the chance').",
    "p2-neg": "Câu phủ định/đuôi: trả lời như câu khẳng định; nghe ý chính, đừng bị Not đánh lừa.",
    "p2-choice": "Câu lựa chọn: đáp án chọn 1 vế, cả hai, không cái nào hoặc 'Whichever is cheaper'.",
    "p2-req": "Đề nghị/yêu cầu: đáp án dạng Sure / Sorry, I… / That's a good idea / Thanks, but…",
    "p2-stmt": "Câu trần thuật là dạng khó nhất Part 2: đáp án là phản hồi, hỏi lại hoặc giải pháp. Luyện nhiều câu cùng dạng.",
    "q-gist": "Chủ đề/mục đích nằm ở 1–2 câu đầu: tập trung ngay từ đầu bài.",
    "q-who": "Nghề nghiệp, nơi chốn: nghe từ khoá ngành (patients, shipment, menu…) ở đầu bài.",
    "q-detail": "Đọc trước câu hỏi, gạch từ khoá; đáp án thường là cách diễn đạt khác (paraphrase) của lời thoại.",
    "q-num": "Chép chính tả các câu có số/giờ/giá; ôn Basic U5, U12.",
    "q-next": "Việc làm tiếp nằm ở cuối bài (I'll…, Let me…, I'm going to…).",
    "q-suggest": "Bắt cụm Why don't you / You should / Could you / I recommend…",
    "q-problem": "Vấn đề thường đi sau but / unfortunately / I'm afraid / the problem is…",
    "q-implied": "Câu hàm ý: hiểu ngữ cảnh trước và sau câu trích, không dịch từng chữ.",
    "q-graphic": "Xem biểu đồ trước khi nghe; đáp án là thông tin trên biểu đồ ứng với điều được nói.",
  };

  // ---------------- Phát audio ----------------
  async function playWait(d, start, end, label, token) {
    try { await Player.play(d.audio, start, end, label); } catch { return; }
    while (token === RUN) { await sleep(150); if (Player.audio.paused) return; }
  }
  const timed = (d) => d.groups.every((g) => g.start != null);
  const grpSpan = (g) => [Math.max(0, g.start - 0.3), g.end + 0.2];

  // ---------------- Hiển thị chung ----------------
  const imgTag = (src, cls = "ets-img") => src ? html`<img class="${cls}" src="${raw(U.encPath(src))}" alt="">` : "";
  function optsHtml(q, { chosen = null, show = false, name = "", textless = false } = {}) {
    const n = q.part === 2 ? 3 : 4;
    return html`<div class="ets-opts ${textless ? "textless" : ""}">${raw(Array.from({ length: n }, (_, i) => {
      const cls = show ? (i === q.ans ? "right" : i === chosen ? "wrong" : "") : i === chosen ? "sel" : "";
      const txt = !textless || show ? (q.opts || [])[i] || "" : "";
      const vi = show && q.optsVi ? q.optsVi[i] : "";
      return html`<button class="ets-opt ${cls}" data-q="${q.n}" data-i="${i}" ${name ? raw(`data-name="${esc(name)}"`) : ""}><b>${L4[i]}</b><span>${txt}${raw(vi ? html`<i class="vi">${vi}</i>` : "")}</span></button>`;
    }).join(""))}</div>`;
  }
  function qHead(q, show) {
    if (q.part === 1) return html`<div class="ets-qh"><span class="qn">${q.n}</span> <span class="muted small">Chọn câu tả đúng nhất bức tranh</span>${raw(lvTag(q, show))}</div>`;
    if (q.part === 2) return html`<div class="ets-qh"><span class="qn">${q.n}</span> ${raw(show ? html`<b>${q.q}</b>${raw(q.qvi ? html` <i class="vi">${q.qvi}</i>` : "")}` : html`<span class="muted small">Mark your answer on your answer sheet.</span>`)}${raw(lvTag(q, show))}</div>`;
    return html`<div class="ets-qh"><span class="qn">${q.n}</span> <b>${q.q}</b>${raw(show && q.qvi ? html` <i class="vi">${q.qvi}</i>` : "")}${raw(lvTag(q, show))}</div>`;
  }
  // Điền nhãn CEFR cho từng đề trên trang #/ets (nạp dữ liệu đề ở nền)
  async function fillLevels(el) {
    if (!window.Ability) return;
    await loadAll();
    if (window.EtsR) await EtsR.loadAll();
    for (const sp of el.querySelectorAll("[data-lv]")) {
      const [sk, book, n] = sp.dataset.lv.split(":");
      const d = sk === "L" ? tests[`${book}:${n}`] : EtsR.tests[`${book}:${n}`];
      const mix = d && Ability.testMix(d);
      if (mix) { sp.innerHTML = U.cefrTag(mix.main, "Trình độ trung vị các câu (ước lượng)"); sp.title = Object.entries(mix.dist).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(" · "); }
    }
  }
  const lvTag = (q, show) => (show && window.Ability ? " " + Ability.qCefrTag(q) : "");
  function scriptHtml(d, g, qs) {
    const evOf = {};
    for (const q of qs || g.qs.map((n) => d._q[n])) for (const id of q.ev || []) (evOf[id] = evOf[id] || []).push(q.n);
    return html`<div class="script ets-script">${raw(g.lines.map((l) => html`<p class="line ${evOf[l.id] ? "ev" : ""}" data-line="${l.id}">
      ${raw(l.spk ? html`<b class="spk">${l.spk}</b> ` : "")}${raw(evOf[l.id] ? html`<sup class="evn">${evOf[l.id].join(",")}</sup>` : "")}${l.text}
      <button class="mini" data-dict="${l.id}" title="Chép chính tả câu này">✍️</button>${raw(l.vi ? html`<span class="vi">${l.vi}</span>` : "")}</p>`).join(""))}</div>`;
  }
  // gắn sự kiện: bấm câu để nghe, ✍️ để chép chính tả
  function bindScript(root, d, token) {
    $$(".ets-script .line", root).forEach((p) => (p.onclick = (e) => {
      if (e.target.closest("[data-dict]") || e.target.closest(".ets-dict")) return;
      const l = d._l[p.dataset.line];
      if (l && l.start != null) { $$(".line.playing", root).forEach((x) => x.classList.remove("playing")); p.classList.add("playing"); Player.play(d.audio, l.start, l.end, d.title); }
    }));
    $$("[data-dict]", root).forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const p = b.closest(".line"), old = $(".ets-dict", p);
      if (old) return old.remove();
      p.insertAdjacentHTML("beforeend", dictHtml());
      bindDict($(".ets-dict", p), d, d._l[b.dataset.dict], token);
    }));
  }
  const dictHtml = () => `<div class="ets-dict" onclick="event.stopPropagation()"><div class="row-btns"><button class="btn ghost small-btn" data-a="play">▶ Nghe</button><button class="btn ghost small-btn" data-a="slow">🐢 0.75x</button></div>
    <textarea rows="2" placeholder="Gõ lại câu vừa nghe rồi Enter…" spellcheck="false"></textarea><div class="res"></div></div>`;
  function bindDict(box, d, l, token) {
    let plays = 0, done = false;
    const play = (rate) => { plays++; Player.play(d.audio, l.start, l.end, "Chép chính tả · " + d.title).then(() => { Player.audio.playbackRate = rate || Store.settings.rate || 1; }).catch(() => {}); };
    $('[data-a="play"]', box).onclick = () => play(); $('[data-a="slow"]', box).onclick = () => play(0.75);
    const ta = $("textarea", box);
    ta.onkeydown = (e) => {
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      if (done) return;
      const typed = ta.value; if (!typed.trim()) return U.toast("Hãy gõ câu bạn nghe được trước đã");
      const df = U.wordDiff(l.text, typed); done = true;
      const ref = `${d.book}:${d.test}:${l.id}`;
      Store.recordDict("ets:" + ref, df.score, df.words.filter((w) => w.s === "miss").flatMap((w) => U.tokens(w.t)), { plays, cats: Insight.classifyDiff(df), tok: df.total, noMistake: true });
      if (df.score < 0.7) Store.addMistake("ed", ref);
      $(".res", box).innerHTML = html`<div class="verdict ${df.score >= 0.8 ? "good" : "low"}">${Math.round(df.score * 100)}% đúng${raw(df.score < 0.7 ? " · đã đưa vào Sổ lỗi sai" : "")}</div>
        <p class="diff">${raw(df.words.map((w) => `<span class="w ${w.s}">${esc(w.t)}</span>`).join(" "))}</p>`;
    };
    play(); setTimeout(() => ta.focus(), 50);
  }

  // =====================================================================
  // Tổng quan #/ets
  // =====================================================================
  Views.ets = async (p, el) => {
    if (!IDX.tests.length) {
      el.innerHTML = html`<h1>🏆 Đề ETS</h1><div class="card"><p>Chưa có dữ liệu đề ETS.</p>
        <p class="muted small">Chưa có đề nào trong thư mục app/data/ets/.</p></div>`;
      return;
    }
    const att = E().att, full = attemptsFull(), last = full.slice(-1)[0];
    const its = items(Date.now() - 120 * DAY);
    const byPart = groupAcc(its, (x) => x.part.slice(1)), byAcc = groupAcc(its, (x) => x.accent);
    const fc = forecast();
    // độ bền tập trung: nửa đầu vs nửa cuối của Part 3+4 trong các lần thi full
    const fat = { a: { ok: 0, n: 0 }, b: { ok: 0, n: 0 } };
    for (const a of full.slice(-5)) for (const it of a.items) if (it[0] >= 32) { const k = it[0] <= 66 ? "a" : "b"; fat[k].n++; fat[k].ok += it[1]; }
    const bar = (v, good = 0.75, bad = 0.6) => U.bar(v.ok, v.n, v.ok / v.n >= good ? "var(--good)" : v.ok / v.n < bad ? "var(--bad)" : "");
    const rows = (g, labels, order) => (order || Object.keys(g)).filter((k) => g[k]).map((k) =>
      html`<div class="skill"><span>${labels[k] || k}</span>${raw(bar(g[k]))}<span class="muted small">${pct(g[k].ok, g[k].n)}% · ${g[k].n}</span></div>`).join("");
    const books = IDX.books.map((b) => {
      const ts = IDX.tests.filter((t) => t.book === b.id).sort((x, y) => x.n - y.n);
      if (!ts.length) return "";
      return html`<div class="card"><h3>${b.title}</h3><div class="ets-grid">${raw(ts.map((t) => {
        const as = att.filter((a) => a.book === t.book && a.n === t.n);
        const f = as.filter((a) => a.mode === "full").slice(-1)[0];
        const best = Math.max(0, ...as.filter((a) => a.mode === "full").map((a) => a.scaled || 0));
        const rsv = reserved(t.book, t.n);
        const rd = window.EtsR ? EtsR.testRow(t.book, t.n) : null;
        const tot = f && rd && rd.f ? f.scaled + rd.f.scaled : null;
        return html`<div class="ets-test ${f || (rd && rd.f) ? "done" : ""}">
          <div class="et-h"><b>Test ${t.n}</b>${raw(rsv ? ` <span class="muted small" title="Giữ để thi định kỳ: không dùng trong luyện tập cho tới khi thi full">🔒</span>` : "")}
            ${raw(tot ? html`<span class="et-score" title="TOEIC = Listening + Reading">${tot}</span>` : "")}</div>
          <div class="et-sec"><div class="et-sh"><span>🎧 Listening <span class="lv" data-lv="L:${t.book}:${t.n}"></span></span>${raw(f ? html`<b class="et-sc">${f.scaled}</b>` : "")}</div>
          <div class="muted small">${f ? html`${f.raw}/100 · ${fmtDate(f.at)}${raw(best > f.scaled ? ` · cao nhất ${best}` : "")}` : as.length ? `Đã luyện ${as.length} lần` : "Chưa làm"}${raw(t.timed ? "" : " · ⚠ chưa có mốc thời gian")}</div>
          <div class="et-btns"><a class="btn small-btn" href="#/ets/${t.book}/${t.n}/exam">⏱ Thi 45′</a>
            <a class="btn ghost small-btn" href="#/ets/${t.book}/${t.n}/review${f ? "/" + f.id : ""}">📖 ${f ? "Xem lại" : "Đáp án"}</a>
            ${raw(rsv ? "" : [1, 2, 3, 4].map((pp) => `<a class="chip" href="#/ets/${t.book}/${t.n}/part/${pp}" title="Luyện ${PARTN[pp]}">P${pp}</a>`).join(""))}</div></div>
          ${raw(rd ? rd.html : "")}</div>`;
      }).join(""))}</div></div>`;
    }).join("");
    el.innerHTML = html`<h1>🏆 Đề ETS</h1>
      <section class="today wide">
        <div class="stat"><b>${last ? last.scaled : "—"}</b><span>điểm ETS gần nhất${raw(last ? ` (${fmtDate(last.at)})` : "")}</span></div>
        <div class="stat"><b>${full.length}</b><span>lần thi full</span></div>
        <div class="stat"><b>${its.length ? pct(its.filter((x) => x.ok).length, its.length) + "%" : "—"}</b><span>đúng (120 ngày, ${its.length} câu)</span></div>
      </section>
      ${raw(!full.length ? html`<div class="card"><h3>Bắt đầu thế nào?</h3>
        <ol class="small"><li>Thi <b>1 đề full</b> (45 phút, như thi thật) để có điểm quy đổi và chẩn đoán điểm yếu.</li>
          <li>Xem lại từng câu sai: nghe lại đoạn chứa đáp án, đọc lời thoại, chép chính tả câu đó.</li>
          <li>Luyện điểm yếu ở tab <a href="#/ability">🧭 Năng lực</a> và luyện riêng từng Part bên dưới; 3–4 tuần thi 1 đề mới.</li></ol>
        <p class="muted small">🔒 Test 9–10 của mỗi bộ được giữ lại để thi định kỳ (không xuất hiện trong luyện tập cho tới khi bạn thi full). Đề đã luyện rồi thì điểm thi lại sẽ cao hơn thực lực.</p></div>` : "")}
      ${raw(full.length ? html`<div class="row2">
        <div class="card"><h3>📈 Điểm ETS theo thời gian</h3>
          <div class="chart score-chart ets-chart">${raw(full.slice(-12).map((a) => `<div class="col" title="${esc(bookTitle(a.book))} Test ${a.n} · ${fmtDate(a.at)} · ${a.raw}/100"><span class="ets" style="height:${(a.scaled / 495) * 100}%"><i>${a.scaled}</i></span></div>`).join(""))}
            ${raw(fc && fc.target ? `<div class="target-line" style="bottom:${(fc.target / 495) * 100}%"></div>` : "")}</div>
          ${raw(fc ? html`<p class="small">${raw(fc.text)}</p>` : `<p class="muted small">Thi thêm 1 đề nữa để có dự báo xu hướng.</p>`)}
          <p class="muted small">Điểm quy đổi theo bảng tham khảo (sai số khoảng ±25), không phải bảng chính thức của ETS. Điểm này được dùng để hiệu chỉnh "Listening ước lượng" ở Thống kê.</p></div>
        <div class="card"><h3>Theo Part</h3>${raw(rows(byPart, PARTN, ["1", "2", "3", "4"]))}
          ${raw(Object.keys(byAcc).length ? html`<h3>Theo giọng đọc</h3>${raw(rows(byAcc, ACC, ["Am", "Cn", "Br", "Au"]))}` : "")}
          ${raw(fat.a.n >= 20 && fat.b.n >= 20 ? html`<p class="small">Độ bền tập trung: Q32–66 đúng <b>${pct(fat.a.ok, fat.a.n)}%</b>, Q67–100 đúng <b>${pct(fat.b.ok, fat.b.n)}%</b>${raw(fat.a.ok / fat.a.n - fat.b.ok / fat.b.n > 0.1 ? " — giảm rõ ở cuối đề: luyện nghe liên tục 45 phút, đọc trước câu hỏi Part 4." : "")}</p>` : "")}</div>
      </div>` : "")}
      ${raw(html`<div class="card"><h3>🎯 Luyện tiếp</h3>
        ${raw(Object.entries(byAcc).filter(([, v]) => v.n >= 10 && v.ok / v.n < 0.6).map(([k, v]) => html`<div class="reco"><b>${ACC[k]}</b> <span class="muted small">đúng ${pct(v.ok, v.n)}%</span>
          <p class="small">Luyện các câu giọng này, chép chính tả câu chứa đáp án.</p><a class="btn small-btn" href="#/ets/drill/acc/${k}">Luyện giọng này ›</a></div>`).join(""))}
        <div class="actions"><a class="btn" href="#/ability">🧭 Luyện kỹ năng yếu ›</a>${raw(its.length ? `<a class="btn ghost" href="#/ets/drill/wrong/1">📒 Làm lại câu ETS từng sai</a>` : "")}<a class="btn ghost" href="#/ets/vocab">📚 Từ vựng ETS</a></div>
        <p class="muted small">Chẩn đoán theo từng dạng câu (Wh-, Yes/No, hàm ý, biểu đồ…) và bài luyện vừa sức nằm ở tab Năng lực.</p></div>`)}
      <div class="card"><h3>🎯 Luyện riêng từng Part</h3>
        <p class="small">Chỉ luyện 1 Part, câu lấy từ nhiều đề khác nhau (không cần làm cả đề). Ví dụ chọn Part 2 → 10 câu hỏi – đáp lấy từ nhiều đề.</p>
        <div class="et-sh"><span>🎧 Listening</span></div><div class="actions">${raw([1, 2, 3, 4].map((pp) => `<a class="btn ghost" href="#/ets/drill/part/${pp}">${PARTN[pp]}</a>`).join(""))}</div>
        ${raw(window.EtsR && EtsR.IDX.length ? html`<div class="et-sh"><span>📖 Reading</span></div><div class="actions">${raw([5, 6, 7].map((pp) => `<a class="btn ghost" href="#/ets/r/drill/${pp}">${EtsR.PARTN[pp]}</a>`).join(""))}</div>` : "")}
        <p class="muted small">App ưu tiên câu bạn chưa làm, sau đó tới câu từng sai; không lấy Test 9–10 đang giữ để thi định kỳ. Part 3/4 có bước đọc trước câu hỏi như phòng thi. Mỗi lượt: Listening khoảng 10 câu (Part 3/4 gồm 3–4 đoạn, mỗi đoạn 3 câu); Reading: Part 5 20 câu, Part 6 4 đoạn, Part 7 6 bài.</p>
        <label class="small"><input type="checkbox" id="ets-rsv" ${E().reserve ? "checked" : ""}> Giữ Test 9–10 mỗi bộ để thi định kỳ (không dùng khi luyện)</label></div>
      ${raw(books)}
      ${raw(window.EtsR ? EtsR.overviewHtml() : "")}`;
    fillLevels(el);
    $("#ets-rsv", el).onchange = (e) => { E().reserve = e.target.checked; Store.save(); Views.ets(p, el); };
  };

  // dự báo theo hồi quy tuyến tính các lần thi full
  function forecast() {
    const full = attemptsFull();
    const pp = Store.data.plan?.params;
    const target = pp && pp.target && window.Plan ? Plan.toL(pp.target, pp.scoreType) : null;
    if (full.length < 2) return target ? { target, text: "" } : null;
    const xs = full.slice(-6).map((a) => [(a.at - full[0].at) / DAY, a.scaled]);
    const n = xs.length, mx = xs.reduce((s, x) => s + x[0], 0) / n, my = xs.reduce((s, x) => s + x[1], 0) / n;
    const sxx = xs.reduce((s, x) => s + (x[0] - mx) ** 2, 0);
    if (sxx < 1) return { target, text: "" };
    const slope = xs.reduce((s, x) => s + (x[0] - mx) * (x[1] - my), 0) / sxx; // điểm/ngày
    const nowX = (Date.now() - full[0].at) / DAY, nowY = my + slope * (nowX - mx);
    let text = `Xu hướng: <b>${slope >= 0 ? "+" : ""}${Math.round(slope * 7)}</b> điểm/tuần.`;
    if (pp && pp.exam) {
      const ex = (new Date(pp.exam + "T12:00:00").getTime() - full[0].at) / DAY;
      if (ex > nowX) text += ` Dự báo ngày thi ${fmtDate(new Date(pp.exam + "T12:00:00"))}: <b>≈ ${Math.max(5, Math.min(495, Math.round((my + slope * (ex - mx)) / 5) * 5))}</b>.`;
    }
    if (target) {
      if (nowY >= target) text += ` Đã đạt mục tiêu ${target}.`;
      else if (slope > 0.05) text += ` Với tốc độ này sẽ đạt mục tiêu ${target} sau khoảng <b>${Math.ceil((target - nowY) / slope / 7)}</b> tuần.`;
      else text += ` Chưa tăng — cần thay đổi cách học để đạt ${target} — xem tab 🧭 Năng lực để luyện đúng kỹ năng yếu.`;
    }
    return { target, slope, text };
  }

  // =====================================================================
  // Thi thật #/ets/:book/:n/exam
  // =====================================================================
  Views.etsExam = async ({ book, n }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu đề này");
    const token = ++RUN;
    const T = timed(d);
    const prev = E().att.filter((a) => a.book === book && a.n === +n && a.mode === "full").slice(-1)[0];
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Đề ETS</a> › ${d.title}</div>
      <h1>⏱ ${d.title} — Listening</h1>
      <div class="card"><p>100 câu · 4 Part · audio <b>${U.fmtTime(d.duration)}</b> phát liên tục như phòng thi.</p>
        <ul class="small"><li>Part 1 xem tranh; Part 2 chỉ có phiếu tô (A/B/C); Part 3/4 câu hỏi hiện theo audio — <b>đọc trước câu hỏi</b> trong lúc audio đọc câu hỏi nhóm trước.</li>
          <li>Tô đáp án ngay trên câu hỏi hoặc ở phiếu trả lời. Có thể đổi đáp án tới khi nộp.</li>
          <li>Không xem lời thoại, không nghe lại. Hết audio tự nộp sau 20 giây.</li>
          ${raw(prev ? html`<li class="warn">Bạn đã thi đề này ngày ${fmtDate(prev.at)} (${prev.scaled}). Thi lại thường cho điểm cao hơn thực lực.</li>` : "")}
          ${raw(T ? "" : `<li class="warn">Đề này chưa có mốc thời gian audio: câu hỏi sẽ hiện theo cả Part, không tự chuyển theo audio.</li>`)}</ul>
        <p><label>Phạm vi: <select id="x-scope"><option value="all">Cả đề (100 câu) — có điểm quy đổi</option>
          ${raw([1, 2, 3, 4].map((pp) => `<option value="${pp}">Chỉ ${PARTN[pp]}</option>`).join(""))}</select></label>
          <label class="small"><input type="checkbox" id="x-pause"> Cho phép tạm dừng (không giống thi thật)</label></p>
        <button class="btn big" id="x-go">Bắt đầu thi</button> <a class="btn ghost" href="#/ets">Quay lại</a></div>`;
    let state = null;
    $("#x-go", el).onclick = () => start($("#x-scope", el).value, $("#x-pause", el).checked);

    function start(scope, allowPause) {
      const parts = scope === "all" ? [1, 2, 3, 4] : [+scope];
      const qs = d.questions.filter((q) => parts.includes(q.part));
      const gs = d.groups.filter((g) => parts.includes(g.part));
      const startT = scope === "all" ? 0 : Math.max(0, gs[0].start - (gs[0].part === 1 ? 25 : 12));
      const nextG = d.groups[d.groups.indexOf(gs[gs.length - 1]) + 1];
      const endT = scope === "all" || !nextG ? d.duration : Math.max(gs[gs.length - 1].qEnd || 0, nextG.start - 8);
      state = { parts, qs, gs, ans: {}, t0: Date.now(), startT, endT, cur: null, submitted: false, allowPause };
      document.body.classList.add("exam-mode"); document.body.classList.toggle("exam-pause-ok", !!allowPause);
      el.innerHTML = html`<div class="exam-bar card"><b>⏱ còn <span id="x-clock">${U.fmtTime(endT - startT)}</span></b>
          <span id="x-status" class="muted small"></span>
          ${raw(allowPause ? `<button class="btn ghost" id="x-pp">⏸</button>` : "")}
          <button class="btn ghost" id="x-sheet-btn"><span>📝 Phiếu (<span id="x-cnt">0</span>/${qs.length})</span></button>
          <button class="btn" id="x-submit">Nộp bài</button></div>
        <div id="x-main"></div>
        <div class="card ets-sheet" id="x-sheet" hidden>${raw(sheetHtml(qs))}</div>`;
      $("#x-sheet-btn", el).onclick = () => { const s = $("#x-sheet", el); s.hidden = !s.hidden; if (!s.hidden) s.scrollIntoView({ block: "nearest" }); };
      $("#x-submit", el).onclick = () => { if (!confirm(`Nộp bài? Đã tô ${Object.keys(state.ans).length}/${qs.length} câu.`)) return; submit(); };
      if (allowPause) $("#x-pp", el).onclick = () => { Player.audio.paused ? Player.audio.play() : Player.audio.pause(); };
      el.onclick = (e) => {
        const b = e.target.closest(".ets-opt, .sh-b"); if (!b || state.submitted) return;
        const qn = +b.dataset.q, i = +b.dataset.i;
        state.ans[qn] = i;
        $$(`.ets-opt[data-q="${qn}"], .sh-b[data-q="${qn}"]`, el).forEach((x) => x.classList.toggle("sel", +x.dataset.i === i));
        $("#x-cnt", el).textContent = Object.keys(state.ans).length;
      };
      if (!T) drawAll(); else draw(gs[0]);
      Player.play(d.audio, startT, endT, d.title + " · thi").catch(() => {});
      const tick = setInterval(() => {
        if (token !== RUN || state.submitted) return clearInterval(tick);
        const t = Player.audio.currentTime;
        $("#x-clock", el) && ($("#x-clock", el).textContent = U.fmtTime(Math.max(0, endT - t)));
        if (T) {
          let cur = gs[0];
          for (const g of gs) if (t >= g.start - 1.2) cur = g;
          // Part 3/4: chuyển sang nhóm sau ngay khi audio đọc xong câu hỏi cuối của nhóm hiện tại (để kịp đọc trước)
          const k = gs.indexOf(cur);
          if (cur.part >= 3 && gs[k + 1] && cur.qEnd && t >= cur.qEnd - 8 + 2) cur = gs[k + 1];
          if (cur !== state.cur) draw(cur);
          const qn = cur.qs[0];
          $("#x-status", el).textContent = `${PARTN[cur.part]} · câu ${qn}${cur.qs.length > 1 ? "–" + cur.qs[cur.qs.length - 1] : ""}`;
        }
        const endNow = Math.min(endT || Infinity, Player.audio.duration || Infinity);
        if (Player.audio.paused && !allowPause && t < endNow - 1 && !state.ended) Player.audio.play().catch(() => {}); // thi thật: không cho dừng
        if (t >= endNow - 0.3 && !state.ended) {
          state.ended = true; let left = 20;
          const cd = setInterval(() => {
            if (state.submitted || token !== RUN) return clearInterval(cd);
            $("#x-status", el).textContent = `Hết audio — tự nộp sau ${left}s`;
            if (--left < 0) { clearInterval(cd); submit(); }
          }, 1000);
        }
      }, 300);
    }
    function sheetHtml(qs) {
      return html`<h3>Phiếu trả lời</h3><div class="sheet-grid">${raw(qs.map((q) => html`<div class="sh-row"><span class="qn">${q.n}</span>${raw(Array.from({ length: q.part === 2 ? 3 : 4 }, (_, i) =>
        `<button class="sh-b ${state && state.ans[q.n] === i ? "sel" : ""}" data-q="${q.n}" data-i="${i}">${L4[i]}</button>`).join(""))}</div>`).join(""))}</div>`;
    }
    function groupBox(g, preview) {
      const qs = g.qs.map((x) => d._q[x]);
      return html`<div class="card ets-group ${preview ? "preview" : ""}">
        ${raw(preview ? `<div class="muted small">Đọc trước — nhóm tiếp theo</div>` : "")}
        ${raw(g.part >= 3 ? `<div class="muted small">Questions ${g.qs[0]}–${g.qs[g.qs.length - 1]}</div>` : "")}
        ${raw(imgTag(g.img, g.part === 1 ? "ets-img p1" : "ets-img"))}
        ${raw(qs.map((q) => qHead(q, false) + optsHtml(q, { chosen: state.ans[q.n], textless: q.part <= 2 })).join(""))}</div>`;
    }
    function draw(g) {
      state.cur = g;
      const k = state.gs.indexOf(g), nx = state.gs[k + 1];
      $("#x-main", el).innerHTML = groupBox(g, false) + (g.part >= 3 && nx && nx.part >= 3 ? groupBox(nx, true) : "");
    }
    function drawAll() {
      $("#x-main", el).innerHTML = state.gs.map((g) => groupBox(g, false)).join("");
    }
    function submit() {
      if (!state || state.submitted) return;
      state.submitted = true; RUN++; Player.stop(); document.body.classList.remove("exam-mode", "exam-pause-ok"); el.onclick = null;
      const rows = state.qs.map((q) => itemRow(q, state.ans[q.n]));
      const ok = rows.filter((r) => r[1]).length;
      const isFull = state.parts.length === 4;
      const model = isFull ? Insight.modelEstimate?.()?.score ?? null : null;
      const a = { id: Date.now(), book, n: +n, at: Date.now(), mode: isFull ? "full" : "part", parts: state.parts, sec: Math.round((Date.now() - state.t0) / 1000),
        raw: ok, total: state.qs.length, scaled: isFull ? scaled(ok) : null, model, items: rows };
      E().att.push(a);
      state.qs.forEach((q) => record(q, state.ans[q.n] === q.ans));
      Store.save();
      location.hash = `#/ets/${book}/${n}/review/${a.id}`;
    }
    return () => { RUN++; Player.stop(); document.body.classList.remove("exam-mode", "exam-pause-ok"); el.onclick = null; };
  };

  // =====================================================================
  // Xem lại #/ets/:book/:n/review(/:id)
  // =====================================================================
  Views.etsReview = async ({ book, n, id }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu đề này");
    const token = ++RUN;
    const a = id ? E().att.find((x) => String(x.id) === String(id))
      : E().att.filter((x) => x.book === book && x.n === +n && x.mode !== "drill").slice(-1)[0] || null;
    const chosen = {}; if (a) for (const r of a.items) chosen[r[0]] = r[5];
    const inAtt = (q) => !a || a.items.some((r) => r[0] === q.n);
    let filter = a && a.items.some((r) => !r[1]) ? "wrong" : "all";
    const head = () => {
      if (!a) return html`<div class="card"><p>Chế độ xem đáp án: mọi câu, lời thoại và bản dịch. <a href="#/ets/${book}/${n}/exam">Thi đề này ›</a></p></div>`;
      const byP = {}, byT = {};
      for (const r of a.items) { const p = (byP[r[2]] = byP[r[2]] || { ok: 0, n: 0 }); p.n++; p.ok += r[1]; const t = (byT[r[3]] = byT[r[3]] || { ok: 0, n: 0 }); t.n++; t.ok += r[1]; }
      const blank = a.items.filter((r) => r[5] === -1).length;
      return html`<div class="card result-big">
          ${raw(a.scaled != null ? html`<div><b>${a.scaled}</b><span>Listening quy đổi (±25)</span></div>` : "")}
          <div><b>${a.raw}/${a.total}</b><span>câu đúng (${pct(a.raw, a.total)}%)</span></div>
          <div><b>${U.fmtTime(a.sec)}</b><span>thời gian</span></div>
          ${raw(blank ? html`<div><b>${blank}</b><span>câu bỏ trống</span></div>` : "")}</div>
        <div class="row2"><div class="card"><h3>Theo Part</h3>${raw(Object.entries(byP).map(([k, v]) => html`<div class="skill"><span>${PARTN[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
          ${raw(a.scaled != null ? html`<div class="actions"><a class="btn" href="#/plan/ets">Cập nhật lộ trình theo điểm này ›</a></div>` : "")}</div>
        <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(byT).sort((x, y) => x[1].ok / x[1].n - y[1].ok / y[1].n).map(([k, v]) => html`<div class="skill"><span>${TAG[k] || k}</span>${raw(U.bar(v.ok, v.n, v.ok / v.n < 0.6 ? "var(--bad)" : ""))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}</div></div>`;
    };
    const draw = () => {
      const groups = d.groups.filter((g) => g.qs.some((x) => inAtt(d._q[x]))).filter((g) => {
        const qs = g.qs.map((x) => d._q[x]);
        if (filter === "wrong") return qs.some((q) => a && chosen[q.n] !== q.ans);
        if (filter === "blank") return qs.some((q) => a && chosen[q.n] === -1);
        if (/^p\d$/.test(filter)) return g.part === +filter[1];
        return true;
      });
      $("#rv-list", el).innerHTML = groups.length ? groups.map((g) => {
        const qs = g.qs.map((x) => d._q[x]);
        const bad = a && qs.some((q) => chosen[q.n] !== q.ans);
        return html`<div class="card ets-group ${bad ? "has-bad" : ""}" data-g="${g.id}">
          <div class="ets-gh"><b>${g.qs.length > 1 ? `Câu ${g.qs[0]}–${g.qs[g.qs.length - 1]}` : `Câu ${g.qs[0]}`}</b> <span class="muted small">${PARTN[g.part]}</span>
            ${raw(g.start != null ? `<button class="btn ghost small-btn" data-play="${g.id}">▶ Nghe đoạn</button>` : "")}</div>
          ${raw(imgTag(g.img, g.part === 1 ? "ets-img p1" : "ets-img"))}
          ${raw(qs.map((q) => {
            const c = a ? chosen[q.n] : null;
            const ev = (q.ev || []).map((x) => d._l[x]).filter((l) => l && l.start != null)[0];
            return html`<div class="ets-q ${a ? (c === q.ans ? "ok" : "bad") : ""}">${raw(qHead(q, true))}
              ${raw(a ? html`<span class="muted small">${c === -1 || c == null ? "Bỏ trống" : `Bạn chọn ${L4[c]}`} · đáp án <b>${L4[q.ans]}</b> · ${TAG[q.tag]}${raw(q.acc ? " · " + ACC[q.acc] : "")}</span>` : html`<span class="muted small">${TAG[q.tag]}${raw(q.acc ? " · " + ACC[q.acc] : "")}</span>`)}
              ${raw(optsHtml(q, { chosen: c, show: true }))}
              ${raw(ev ? html`<button class="btn ghost small-btn" data-ev="${ev.id}">▶ Câu chứa đáp án</button>` : "")}</div>`;
          }).join(""))}
          <details ${bad ? "open" : ""}><summary>📜 Lời thoại${raw(g.lines.some((l) => l.vi) ? " & bản dịch" : "")}</summary>${raw(scriptHtml(d, g, qs))}</details></div>`;
      }).join("") : `<div class="card muted">Không có câu nào.</div>`;
      $$("[data-play]", el).forEach((b) => (b.onclick = () => { const g = d._g[b.dataset.play]; Player.play(d.audio, ...grpSpan(g), d.title); }));
      $$("[data-ev]", el).forEach((b) => (b.onclick = () => { const l = d._l[b.dataset.ev]; Player.play(d.audio, l.start, l.end, d.title); }));
      bindScript($("#rv-list", el), d, token);
    };
    const chips = [["all", "Tất cả"], ...(a ? [["wrong", "Câu sai"], ["blank", "Bỏ trống"]] : []), ["p1", "Part 1"], ["p2", "Part 2"], ["p3", "Part 3"], ["p4", "Part 4"]];
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Đề ETS</a> › ${d.title} › ${a ? `Kết quả ${fmtDate(a.at)}` : "Đáp án"}</div>
      <h1>📖 ${d.title}${raw(a ? ` <span class="muted small">${a.mode === "full" ? "thi full" : "luyện"}</span>` : "")}</h1>
      ${raw(head())}
      <div class="card"><div class="actions">${raw(chips.map(([k, lab]) => `<button class="chip ${k === filter ? "good" : ""}" data-f="${k}">${lab}</button>`).join(""))}
        <label class="small"><input type="checkbox" id="rv-vi" checked> Hiện bản dịch</label></div>
        <p class="muted small">Bấm vào câu trong lời thoại để nghe lại; ✍️ để chép chính tả câu đó (câu &lt; 70% được đưa vào Sổ lỗi sai). Câu tô vàng là câu chứa đáp án.</p></div>
      <div id="rv-list"></div>
      <div class="actions"><a class="btn ghost" href="#/ets">‹ Đề ETS</a><a class="btn ghost" href="#/ets/${book}/${n}/exam">${E().att.some((x) => x.book === book && x.n === +n && x.mode !== "drill") ? "Thi lại" : "⏱ Thi đề này"}</a></div>`;
    $$("[data-f]", el).forEach((b) => (b.onclick = () => { filter = b.dataset.f; $$("[data-f]", el).forEach((x) => x.classList.toggle("good", x === b)); draw(); }));
    $("#rv-vi", el).onchange = (e) => el.classList.toggle("hide-vi", !e.target.checked);
    draw();
    return () => { RUN++; Player.stop(); };
  };

  // =====================================================================
  // Luyện từng nhóm (dùng cho luyện Part 1 đề và luyện theo điểm yếu)
  // =====================================================================
  function runPractice(el, list, title, back, token) {
    // list: [{d, g, qs: [q...]}] — có thanh chọn câu: nhảy tới nhóm bất kỳ, nhóm đã làm hiện lại kết quả
    let i = 0, ended = false;
    const done = [];   // done[k] = [{q, ok, chosen}] khi nhóm k đã kiểm tra
    const flat = () => done.filter(Boolean).flat();
    const show = (k) => {
      if (ended) return;
      RUN++; Player.stop();
      const tk = RUN;
      i = Math.max(0, Math.min(list.length - 1, k));
      const { d, g } = list[i], qs = list[i].qs;
      const ans = {};
      let checked = !!done[i];
      const nDone = done.filter(Boolean).length;
      el.innerHTML = html`<h1>${title} <span class="muted small">${i + 1}/${list.length}</span></h1>
        <div class="progress"><span style="width:${(nDone / list.length) * 100}%"></span></div>
        ${raw(qnavHtml(list, done, i))}
        <div class="card ets-group">
          <div class="ets-gh"><span class="muted small">${d.title} · ${PARTN[g.part]} · câu ${g.qs.join(", ")}</span></div>
          <div id="pp-pre"></div>
          ${raw(imgTag(g.img, g.part === 1 ? "ets-img p1" : "ets-img"))}
          ${raw(qs.map((q) => `<div class="ets-q" data-qq="${q.n}">${qHead(q, false)}${optsHtml(q, { textless: q.part <= 2 })}</div>`).join(""))}
          <div class="task-foot"><button class="btn ghost" id="pp-play">▶ Nghe lại</button><button class="btn" id="pp-check">Kiểm tra</button></div>
          <div id="pp-script"></div></div>
        <div class="actions"><button class="btn ghost small-btn" id="pp-prev" ${i ? "" : "disabled"}>‹ Câu trước</button>
          <button class="btn ghost small-btn" id="pp-next" ${i + 1 < list.length ? "" : "disabled"}>Bỏ qua / câu sau ›</button>
          <button class="btn ghost small-btn" id="pp-end" ${nDone ? "" : 'style="display:none"'}>Kết thúc, xem kết quả (${nDone}/${list.length})</button></div>`;
      const play = () => playWait(d, ...grpSpan(g), d.title, tk);
      $("#pp-play", el).onclick = play;
      const bindNav = () => $$(".qn", el).forEach((b) => (b.onclick = () => show(+b.dataset.k)));
      bindNav();
      $("#pp-prev", el).onclick = () => show(i - 1);
      $("#pp-next", el).onclick = () => show(i + 1);
      $("#pp-end", el).onclick = finish;
      $$(".ets-opt", el).forEach((b) => (b.onclick = () => {
        if (checked) return;
        ans[+b.dataset.q] = +b.dataset.i;
        $$(`.ets-opt[data-q="${b.dataset.q}"]`, el).forEach((x) => x.classList.toggle("sel", x === b));
      }));
      const nextTodo = () => { for (let k = 1; k <= list.length; k++) { const j = (i + k) % list.length; if (!done[j]) return j; } return -1; };
      const reveal = () => {
        done[i].forEach(({ q, ok, chosen }) => {
          const box = $(`[data-qq="${q.n}"]`, el);
          box.innerHTML = qHead(q, true) + optsHtml(q, { chosen, show: true });
          box.classList.add(ok ? "ok" : "bad");
        });
        $("#pp-script", el).innerHTML = scriptHtml(d, g, qs);
        bindScript($("#pp-script", el), d, tk);
        $("#pp-check", el).textContent = nextTodo() >= 0 ? "Tiếp ›" : "Xem kết quả";
        const nav = $(".qnav", el); if (nav) nav.outerHTML = qnavHtml(list, done, i);
        bindNav();
        const eb = $("#pp-end", el); eb.style.display = ""; eb.textContent = `Kết thúc, xem kết quả (${done.filter(Boolean).length}/${list.length})`;
      };
      $("#pp-check", el).onclick = () => {
        if (checked) { const j = nextTodo(); return j >= 0 ? show(j) : finish(); }
        if (qs.some((q) => ans[q.n] == null)) return U.toast("Hãy trả lời đủ các câu trước đã");
        checked = true; RUN++; Player.stop();
        done[i] = qs.map((q) => { const ok = ans[q.n] === q.ans; record(q, ok); return { q, ok, chosen: ans[q.n] }; });
        reveal();
      };
      if (checked) return reveal();
      // Part 3/4: đọc trước câu hỏi rồi mới phát
      if (g.part >= 3) {
        let left = g.part === 3 ? 15 : 12;
        $("#pp-pre", el).innerHTML = html`<div class="pre-read">👀 Đọc trước câu hỏi: <b id="pp-left">${left}</b>s <button class="btn ghost small-btn" id="pp-now">Nghe ngay</button></div>`;
        const cd = setInterval(() => {
          if (!$("#pp-left", el) || tk !== RUN) return clearInterval(cd);
          if (--left <= 0) { clearInterval(cd); $("#pp-pre", el).innerHTML = ""; play(); } else $("#pp-left", el).textContent = left;
        }, 1000);
        $("#pp-now", el).onclick = () => { clearInterval(cd); $("#pp-pre", el).innerHTML = ""; play(); };
      } else play();
    };
    const finish = () => {
      if (ended) return; ended = true; RUN++; Player.stop();
      const res = flat();
      const ok = res.filter((r) => r.ok).length;
      const items = res.map((r) => itemRow(r.q, r.chosen));
      if (res.length) {
        const byTest = {};
        res.forEach((r, k) => { const key = `${r.q._d.book}:${r.q._d.test}`; (byTest[key] = byTest[key] || []).push(items[k]); });
        for (const [key, its] of Object.entries(byTest)) {
          const [bk, tn] = key.split(":");
          E().att.push({ id: Date.now() + Math.random(), book: bk, n: +tn, at: Date.now(), mode: "drill", raw: its.filter((x) => x[1]).length, total: its.length, items: its });
        }
        Store.save();
      }
      const tg = groupAcc(res.map((r) => ({ ok: r.ok, tag: r.q.tag })), (x) => x.tag);
      el.innerHTML = html`<h1>${title}</h1><div class="card result-big"><div><b>${ok}/${res.length}</b><span>câu đúng (${pct(ok, res.length)}%)</span></div></div>
        <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(tg).map(([k, v]) => html`<div class="skill"><span>${TAG[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
          <p class="muted small">Câu sai đã vào Sổ lỗi sai (ôn lại sau hôm sau → 3 → 7 → 21 → 60 ngày).</p>
          <div class="actions"><a class="btn" href="${back}">‹ Quay lại</a><button class="btn ghost" id="pp-again">Luyện tiếp</button></div></div>`;
      $("#pp-again", el).onclick = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    show(0);
  }
  // Thanh chọn câu: mỗi nút = 1 nhóm (số câu đầu–cuối), màu theo kết quả
  function qnavHtml(list, done, cur) {
    return `<div class="qnav" title="Bấm để chuyển tới câu bất kỳ">${list.map((x, k) => {
      const r = done[k], cls = !r ? "" : r.every((y) => y.ok) ? "ok" : r.some((y) => y.ok) ? "mid" : "bad";
      const lab = x.qs.length > 1 ? `${x.qs[0].n}–${x.qs[x.qs.length - 1].n}` : `${x.qs[0].n}`;
      return `<button class="qn ${cls} ${k === cur ? "cur" : ""}" data-k="${k}">${lab}</button>`;
    }).join("")}</div>`;
  }

  Views.etsPart = async ({ book, n, p }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu đề này");
    if (!timed(d)) throw new Error("Đề này chưa có mốc thời gian audio nên chưa luyện từng Part được.");
    if (reserved(d.book, d.test)) { el.innerHTML = html`<h1>🔒 ${d.title}</h1><div class="card"><p>Đề này đang được <b>giữ lại để thi định kỳ</b> — luyện trước thì điểm thi sau sẽ cao hơn thực lực.</p>
          <p class="muted small">Thi full đề này một lần (hoặc bỏ chọn "Giữ Test 9–10" trên trang Đề ETS) thì luyện từng Part được.</p>
          <div class="actions"><a class="btn" href="#/ets">‹ Đề ETS</a></div></div>`; return; }
    const token = ++RUN;
    const list = d.groups.filter((g) => g.part === +p).map((g) => ({ d, g, qs: g.qs.map((x) => d._q[x]) }));
    runPractice(el, list, `${d.title} · ${PARTN[p]}`, "#/ets", token);
    return () => { RUN++; Player.stop(); };
  };

  Views.etsDrill = async ({ kind, val }, el) => {
    await loadAll();
    const token = ++RUN;
    const qd = E().q;
    let pool = [];
    for (const d of Object.values(tests)) {
      if (!timed(d)) continue;
      const rsv = reserved(d.book, d.test);
      for (const g of d.groups) {
        const qs = g.qs.map((x) => d._q[x]);
        let pick = qs;
        if (kind === "part") pick = g.part === +val ? qs : [];
        else if (kind === "tag") pick = qs.filter((q) => q.tag === val);
        else if (kind === "acc") pick = qs.filter((q) => q.acc === val);
        else if (kind === "wrong") pick = qs.filter((q) => { const r = qd[refOf(q)]; return r && !r.ok; });
        if (!pick.length || (rsv && kind !== "wrong")) continue;
        const seen = pick.filter((q) => qd[refOf(q)]).length;
        pool.push({ d, g, qs: g.part >= 3 ? qs : pick, score: (seen ? 1 : 0) + Math.random() * 0.9 });
      }
    }
    pool.sort((a, b) => a.score - b.score);
    const size = (x) => x.g.part >= 3 ? 3 : 1;
    const list = []; let cnt = 0;
    for (const x of pool) { if (cnt >= 10) break; list.push(x); cnt += size(x); }
    const label = kind === "part" ? PARTN[val] : kind === "tag" ? TAG[val] : kind === "acc" ? ACC[val] : "Câu ETS từng sai";
    if (!list.length) {
      el.innerHTML = html`<h1>🎯 ${label}</h1><div class="card"><p>Không còn câu phù hợp${raw(kind !== "wrong" ? " (các đề 🔒 đang được giữ để thi định kỳ)" : "")}.</p><a class="btn" href="#/ets">‹ Đề ETS</a></div>`;
      return;
    }
    runPractice(el, U.shuffle(list), `🎯 ${label}`, "#/ets", token);
    return () => { RUN++; Player.stop(); };
  };

  // =====================================================================
  // Từ vựng ETS #/ets/vocab
  // =====================================================================
  Views.etsVocab = async (p, el) => {
    await loadAll();
    const map = {};
    for (const d of Object.values(tests)) for (const v of d.vocab || []) {
      const w = String(v[0] || "").trim(); if (!w) continue;
      const k = w.toLowerCase();
      const x = (map[k] = map[k] || { w, pos: v[1] || "", vi: v[2] || "", tests: new Set() });
      x.tests.add(`${d.book}:${d.test}`); if (!x.vi && v[2]) x.vi = v[2];
    }
    const list = Object.values(map).sort((a, b) => b.tests.size - a.tests.size || a.w.localeCompare(b.w));
    const deck = (Store.data.etsVocab = Store.data.etsVocab || {});
    const draw = (q = "") => {
      const ql = q.toLowerCase();
      const shown = list.filter((v) => !ql || v.w.toLowerCase().includes(ql) || v.vi.toLowerCase().includes(ql)).slice(0, 400);
      $("#ev-list", el).innerHTML = html`<table class="vocab-table"><tr><th>Từ</th><th>Loại</th><th>Nghĩa</th><th>Số đề</th><th></th></tr>
        ${raw(shown.map((v) => html`<tr><td><b>${v.w}</b> <button class="mini" data-say="${v.w}">🔈</button></td><td class="muted">${v.pos}</td><td>${v.vi}</td><td>${v.tests.size}</td>
          <td>${raw(deck[v.w.toLowerCase()] ? "✓ đã thêm" : html`<button class="btn ghost small-btn" data-add="${v.w.toLowerCase()}">+ Ôn thẻ</button>`)}</td></tr>`).join(""))}</table>
        <p class="muted small">${shown.length}/${list.length} từ.</p>`;
      $$("[data-say]", el).forEach((b) => (b.onclick = () => Player.speak(b.dataset.say)));
      $$("[data-add]", el).forEach((b) => (b.onclick = () => { add([map[b.dataset.add]]); draw($("#ev-q", el).value); }));
    };
    const add = (vs) => {
      for (const v of vs) { const k = v.w.toLowerCase(); if (!deck[k]) deck[k] = { w: v.w, pos: v.pos, vi: v.vi, at: Date.now() }; }
      SRS.setEnabled("ets", "vocab", true); Store.save(); App.updateNavBadge(); U.toast(`Đã thêm ${vs.length} từ vào ôn thẻ`);
    };
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Đề ETS</a> › Từ vựng</div><h1>📚 Từ vựng ETS hay gặp</h1>
      <div class="card"><p class="small">Gom từ phần từ vựng của ${Object.keys(tests).length} đề, xếp theo số đề có từ đó. Thẻ thêm vào được ôn trong mục 🔁 Ôn tập › 🧠 Thẻ từ vựng (FSRS).</p>
        <div class="actions"><input id="ev-q" placeholder="Tìm từ hoặc nghĩa…" style="flex:1"><button class="btn" id="ev-top">+ Thêm 50 từ hay gặp nhất</button></div>
        <div id="ev-list"></div></div>`;
    $("#ev-q", el).oninput = (e) => draw(e.target.value);
    $("#ev-top", el).onclick = () => { add(list.filter((v) => v.vi && !deck[v.w.toLowerCase()]).slice(0, 50)); draw($("#ev-q", el).value); };
    draw();
  };
  // thẻ ETS cho phiên ôn (review.js dùng Content.allVocab)
  function vocabCards() {
    const deck = (Store.data && Store.data.etsVocab) || {};
    return Object.entries(deck).map(([k, v]) => ({ id: `ets:vocab:${k}`, w: v.w, vi: v.vi, pos: v.pos, book: "ets", unit: "vocab", unitLabel: "Từ vựng ETS" }));
  }
  if (window.Content) {
    const orig = Content.allVocab.bind(Content);
    Content.allVocab = () => orig().concat(vocabCards());
  }

  // =====================================================================
  // Sổ lỗi sai: câu ETS (kind "e") và câu chép chính tả ETS (kind "ed")
  // =====================================================================
  async function loadRefs(refs) {
    if (window.EtsR) { await EtsR.loadRefs(refs.filter((r) => /:R\d+:/.test(r))); refs = refs.filter((r) => !/:R\d+:/.test(r)); }
    const need = new Set(refs.map((r) => r.split(":").slice(0, 2).join(":")));
    await Promise.all([...need].map((k) => load(...k.split(":"))));
  }
  function resolve(ref) {
    const [bk, tn, x] = ref.split(":");
    const d = tests[`${bk}:${tn}`]; if (!d) return null;
    return /^g/.test(x) ? { d, line: d._l[x] } : { d, q: d._q[+x] };
  }
  // vẽ 1 thẻ ôn trong #/relisten; onDone(ok) khi xong
  function relistenCard(box, item, token, onGraded) {
    if (/:R\d+:/.test(item.ref)) return window.EtsR ? EtsR.relistenCard(box, item, token, onGraded) : false;
    const r = resolve(item.ref);
    if (!r || (r.q && !r.q._d) || (r.line && r.line.start == null)) return false;
    const { d } = r;
    if (r.q) {
      const q = r.q, g = d._g[q.g];
      let chosen = null, done = false;
      box.innerHTML = html`<div class="card ets-group"><p class="muted small">Câu ETS từng sai · ${d.title} · ${PARTN[q.part]} · ${TAG[q.tag]}</p>
        ${raw(imgTag(g.img, g.part === 1 ? "ets-img p1" : "ets-img"))}
        <button class="btn" id="re-play">▶ Nghe đoạn</button>
        <div class="ets-q" id="re-q">${raw(qHead(q, false) + optsHtml(q, { textless: q.part <= 2 }))}</div>
        <div id="re-script"></div>
        <div class="task-foot"><button class="btn" id="re-check">Kiểm tra</button></div></div>`;
      const play = () => playWait(d, ...grpSpan(g), "Ôn lỗi sai", token);
      $("#re-play", box).onclick = play; play();
      $$(".ets-opt", box).forEach((b) => (b.onclick = () => { if (done) return; chosen = +b.dataset.i; $$(".ets-opt", box).forEach((x) => x.classList.toggle("sel", x === b)); }));
      $("#re-check", box).onclick = () => {
        if (done) return onGraded(null);
        if (chosen == null) return U.toast("Hãy trả lời câu hỏi trước đã");
        done = true; const ok = chosen === q.ans;
        record(q, ok, { review: true }); Store.reviewMistake(item.ref, ok);
        $("#re-q", box).innerHTML = qHead(q, true) + optsHtml(q, { chosen, show: true });
        $("#re-q", box).classList.add(ok ? "ok" : "bad");
        $("#re-script", box).innerHTML = scriptHtml(d, g, [q]); bindScript(box, d, token);
        $("#re-check", box).textContent = "Tiếp ›";
        onGraded(ok, true);
      };
    } else {
      const l = r.line;
      box.innerHTML = html`<div class="card dict"><p class="muted small">Câu chép chính tả ETS từng sai · ${d.title}</p>
        <div class="dict-play"><button class="btn big" id="re-play">▶ Nghe</button><button class="btn ghost" id="re-slow">🐢 0.75x</button></div>
        <textarea id="re-text" rows="2" placeholder="Gõ lại câu bạn nghe được rồi nhấn Enter…" spellcheck="false"></textarea>
        <div id="re-res" class="dict-result"></div>
        <div class="task-foot"><button class="btn" id="re-check">Kiểm tra</button></div></div>`;
      let plays = 0, done = false;
      const play = (rate) => { plays++; Player.play(d.audio, l.start, l.end, "Ôn chép chính tả").then(() => { Player.audio.playbackRate = rate || Store.settings.rate || 1; }).catch(() => {}); };
      $("#re-play", box).onclick = () => play(); $("#re-slow", box).onclick = () => play(0.75); play();
      const check = () => {
        if (done) return onGraded(null);
        const typed = $("#re-text", box).value; if (!typed.trim()) return U.toast("Hãy gõ câu bạn nghe được trước đã");
        const df = U.wordDiff(l.text, typed); done = true; const ok = df.score >= 0.8;
        Store.recordDict("ets:" + item.ref, df.score, df.words.filter((w) => w.s === "miss").flatMap((w) => U.tokens(w.t)), { review: true, plays, cats: Insight.classifyDiff(df), tok: df.total });
        Store.reviewMistake(item.ref, ok);
        $("#re-res", box).innerHTML = html`<div class="verdict ${ok ? "good" : "low"}">${Math.round(df.score * 100)}% đúng</div>
          <p class="diff">${raw(df.words.map((w) => `<span class="w ${w.s}">${esc(w.t)}</span>`).join(" "))}</p>${raw(l.vi ? html`<p class="muted small">🇻🇳 ${l.vi}</p>` : "")}`;
        $("#re-check", box).textContent = "Tiếp ›";
        onGraded(ok, true);
      };
      $("#re-check", box).onclick = check;
      $("#re-text", box).onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); check(); } };
      setTimeout(() => $("#re-text", box)?.focus(), 50);
    }
    return true;
  }

  window.Ets = {
    IDX, TAG, ACC, PARTN, RECO, scaled, load, loadAll, tagOf, items, weakTags, latestFull, attemptsFull, offset, forecast,
    loadRefs, resolve, relistenCard, vocabCards, reserved, get tests() { return tests; },
    asPlacement() { const a = latestFull(); return a ? { est: a.scaled, at: a.at } : null; },
    // dùng chung cho ability.js (luyện theo năng lực)
    _ui: { qnavHtml, qHead, optsHtml, scriptHtml, bindScript, playWait, grpSpan, imgTag, record, itemRow, E, timed, refOf, groupAcc,
      token: () => ++RUN, cancel: () => { RUN++; }, live: (t) => t === RUN },
  };
})();
