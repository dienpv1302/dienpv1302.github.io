// Đề ETS — Reading (Part 5–7, câu 101–200):
//   #/ets/r/:book/:n/exam            thi 75 phút (hoặc 1 Part với thời gian tương ứng), phiếu tô, điểm Reading quy đổi
//   #/ets/r/:book/:n/review(/:id)    xem lại: đoạn văn, đáp án, dịch, giải thích, thời gian từng câu
//   #/ets/r/:book/:n/part/:p         luyện 1 Part: làm từng câu/nhóm → kiểm tra ngay → giải thích, đo thời gian so với mục tiêu
// Dữ liệu: app/data/ets/<book>/rNN.js (TFL.registerEtsR) — tools/build_ets.py <book> rNN; danh sách ở TFL_ETS_INDEX.reading.
// Tiến độ: Store.data.etsR = {att: [lần làm], q: {"ets23:R1:101": {tries, ok, first, at}}}. Sổ lỗi sai kind "er".
(function () {
  if (!window.Ets) return;
  const { html, raw, esc, $, $$ } = U;
  const IDX = (window.TFL_ETS_INDEX || {}).reading || [];
  const DAY = 864e5, L4 = "ABCD";
  const tests = {}, pending = {};
  let RUN = 0;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const fmtDate = (t) => new Date(t).toLocaleDateString("vi-VN");
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const PARTN = { 5: "Part 5 · Hoàn thành câu", 6: "Part 6 · Hoàn thành đoạn văn", 7: "Part 7 · Đọc hiểu" };
  const TAG = {
    "r-wordform": "P5/6 · Từ loại", "r-verb": "P5/6 · Động từ (thì, bị động, dạng)", "r-pronoun": "P5/6 · Đại từ",
    "r-prep": "P5/6 · Giới từ", "r-conj": "P5/6 · Liên từ, từ nối", "r-relative": "P5/6 · Quan hệ, mệnh đề danh từ",
    "r-compare": "P5/6 · So sánh, lượng từ", "r-vocab": "P5/6 · Từ vựng", "r6-sentence": "P6 · Chọn câu điền đoạn",
    "r7-gist": "P7 · Mục đích, chủ đề", "r7-detail": "P7 · Chi tiết", "r7-not": "P7 · NOT / đúng – sai", "r7-infer": "P7 · Suy luận",
    "r7-vocab": "P7 · Từ đồng nghĩa", "r7-insert": "P7 · Chèn câu", "r7-intent": "P7 · Ý định câu nói (chat)",
  };
  const RECO = {
    "r-wordform": "Nhìn vị trí chỗ trống: trước danh từ → tính từ; sau mạo từ/tính từ → danh từ; bổ nghĩa động từ/tính từ → trạng từ. Làm nhanh ≤ 15 giây/câu.",
    "r-verb": "Xác định chủ ngữ (số ít/nhiều), dấu hiệu thời gian (since, by the time, next…) và chủ động/bị động (có tân ngữ sau chỗ trống không?).",
    "r-pronoun": "Phân biệt chủ ngữ / tân ngữ / sở hữu / phản thân (by oneself, tự làm); those who, each other.",
    "r-prep": "Học cụm cố định: in charge of, in addition to, prior to, regardless of, on behalf of… Ghi vào thẻ từ.",
    "r-conj": "Liên từ + mệnh đề (although, because, unless) ≠ giới từ + danh từ (despite, because of, without). Đọc 2 vế câu để chọn quan hệ ý.",
    "r-relative": "who (người), which (vật), whose + danh từ, what = the thing that; whether/if cho mệnh đề danh từ.",
    "r-compare": "So sánh hơn có than, nhất có the/of/in; each/every + số ít, all/most + số nhiều; few (đếm được) / little.",
    "r-vocab": "Câu từ vựng: đọc cả câu, tìm collocation (meet a deadline, place an order). Ôn từ vựng ETS bằng thẻ hằng ngày.",
    "r6-sentence": "Đọc câu trước và sau chỗ trống; câu đúng phải nối ý (this/these, also, however) với cả hai.",
    "r7-gist": "Mục đích nằm ở 1–3 câu đầu (I am writing to…, This is to inform…).",
    "r7-detail": "Gạch từ khoá trong câu hỏi, dò (scan) tên riêng/số/ngày trong bài; đáp án là cách diễn đạt khác.",
    "r7-not": "Câu NOT: đối chiếu lần lượt 4 phương án với bài, loại 3 phương án có trong bài.",
    "r7-infer": "Suy luận chỉ dựa vào thông tin có trong bài — loại phương án 'hợp lý ngoài đời' nhưng bài không nói.",
    "r7-vocab": "Thay từng phương án vào câu gốc, chọn nghĩa hợp ngữ cảnh (không phải nghĩa phổ biến nhất).",
    "r7-insert": "Tìm từ nối/đại từ trong câu cần chèn (this, they, however, as a result) và khớp với câu đứng trước vị trí.",
    "r7-intent": "Đọc 1–2 tin nhắn trước câu trích để hiểu ngữ cảnh; câu trích thường là phản hồi cho tin ngay trước.",
  };
  const TARGET = { 5: 22, 6: 30, 7: 60 };                        // giây/câu mục tiêu
  const LIMIT = { all: 75, 5: 11, 6: 9, 7: 55 };                 // phút cho mỗi phạm vi thi
  // Quy đổi Reading (bảng tham khảo phổ biến, gần đúng ±30)
  const CONV = [[0, 5], [5, 10], [10, 25], [15, 40], [20, 60], [25, 80], [30, 100], [35, 125], [40, 150], [45, 180], [50, 210],
    [55, 235], [60, 260], [65, 290], [70, 320], [75, 350], [80, 380], [85, 405], [90, 440], [95, 470], [100, 495]];
  function scaled(rawN) {
    const r = Math.max(0, Math.min(100, rawN));
    for (let i = 1; i < CONV.length; i++) {
      const [a, sa] = CONV[i - 1], [b, sb] = CONV[i];
      if (r <= b) return Math.max(5, Math.min(495, Math.round((sa + ((r - a) / (b - a)) * (sb - sa)) / 5) * 5));
    }
    return 495;
  }

  // ---------------- Nạp dữ liệu ----------------
  TFL.registerEtsR = (d) => {
    d._g = {}; d._q = {};
    for (const g of d.groups) d._g[g.id] = g;
    for (const q of d.questions) { d._q[q.n] = q; q._d = d; }
    tests[`${d.book}:${d.test}`] = d;
  };
  const meta = (book, n) => IDX.find((t) => t.book === book && t.n === +n);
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
  const loadAll = () => Promise.all(IDX.map((t) => load(t.book, t.n)));

  // ---------------- Lưu kết quả ----------------
  const S = () => { const d = Store.data; d.etsR = d.etsR || {}; d.etsR.att = d.etsR.att || []; d.etsR.q = d.etsR.q || {}; return d.etsR; };
  const refOf = (q) => `${q._d.book}:R${q._d.test}:${q.n}`;
  function record(q, ok, meta = {}) {
    const ref = refOf(q), r = (S().q[ref] = S().q[ref] || { tries: 0 });
    if (!r.tries) r.first = !!ok;
    r.tries++; r.ok = !!ok; r.at = Date.now();
    const d = Store.day(); d.read = (d.read || 0) + 1; if (ok) d.readOk = (d.readOk || 0) + 1;
    if (!ok && !meta.review) Store.addMistake("er", ref);
    Store.log("etsr", ref, !!ok);
  }
  // [số câu, đúng, part, tag, giây, đã chọn(-1 = bỏ trống)]
  const itemRow = (q, chosen, sec) => [q.n, chosen === q.ans ? 1 : 0, q.part, q.tag, Math.round((sec || 0) * 10) / 10, chosen == null ? -1 : chosen];
  const attemptsFull = () => S().att.filter((a) => a.mode === "full" && a.scaled != null);
  const latestFull = () => attemptsFull().slice(-1)[0] || null;
  const fullDone = (book, n) => S().att.some((a) => a.book === book && a.n === +n && a.mode === "full");
  const reserved = (book, n) => Ets._ui.E().reserve && +n >= 9 && !fullDone(book, n);
  function items(from = 0, to = Date.now()) {
    const seen = new Set(), out = [];
    for (const a of S().att) for (const it of a.items || []) {
      const ref = `${a.book}:R${a.n}:${it[0]}`;
      if (seen.has(ref)) continue; seen.add(ref);
      if (a.at < from || a.at > to || (it[5] === -1 && a.mode !== "full")) continue;
      out.push({ ref, book: a.book, n: a.n, qn: it[0], ok: !!it[1], part: it[2], tag: it[3], sec: it[4], at: a.at });
    }
    return out;
  }
  // điểm Reading hiện tại: đề full ≤ 45 ngày → đánh giá nhanh ≤ 21 ngày → (ability.js bổ sung ước lượng từ câu đã làm)
  function estimate() {
    const f = latestFull();
    const cat = (Store.data.placementR || []).slice(-1)[0];
    if (f && f.at > Date.now() - 45 * DAY && (!cat || f.at >= cat.at)) return { score: f.scaled, src: `đề Reading ngày ${fmtDate(f.at)}` };
    if (cat && cat.at > Date.now() - 21 * DAY) return { score: cat.est, src: `đánh giá nhanh Reading ngày ${fmtDate(cat.at)} (±${cat.pm})`, pm: cat.pm };
    return null;
  }

  // ---------------- Hiển thị ----------------
  // chuỗi đoạn văn → HTML: [131] chỗ trống Part 6, [1]–[4] vị trí chèn câu, dòng có " | " → bảng, đoạn cách bằng dòng trống
  function textHtml(t, show, d) {
    const inline = (s) => esc(s)
      .replace(/\[(1[3-4]\d)\]/g, (m, n) => {
        const q = show && d && d._q[+n];
        return `<span class="rd-blank" data-q="${n}">(${n})${q ? " " + esc(q.opts[q.ans]) : " ________"}</span>`;
      })
      .replace(/\[([1-4])\]/g, `<b class="rd-ins">[$1]</b>`)
      .replace(/-{5,}/g, `<span class="rd-blank">________</span>`);
    return String(t || "").split(/\n{2,}/).map((para) => {
      const lines = para.split("\n");
      if (lines.length >= 2 && lines.every((l) => l.includes(" | "))) {
        return `<table class="rd-table">${lines.map((l, i) => `<tr>${l.split(" | ").map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join("")}</tr>`).join("")}</table>`;
      }
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    }).join("");
  }
  const KIND = { email: "E-mail", letter: "Thư", memo: "Bản ghi nhớ", notice: "Thông báo", advertisement: "Quảng cáo", article: "Bài báo",
    review: "Bài đánh giá", form: "Biểu mẫu", invoice: "Hoá đơn", schedule: "Lịch", webpage: "Trang web", chat: "Trò chuyện", "text-message": "Tin nhắn", other: "Văn bản" };
  function docHtml(doc, show, d) {
    const head = doc.head ? `<div class="rd-head">${doc.head.split("\n").map((l) => { const m = l.match(/^([^:]{1,14}):\s*(.*)$/); return m ? `<div><b>${esc(m[1])}:</b> ${esc(m[2])}</div>` : `<div>${esc(l)}</div>`; }).join("")}</div>` : "";
    return `<div class="rd-doc rd-${esc(doc.kind || "other")}"><div class="rd-kind muted small">${esc(KIND[doc.kind] || "Văn bản")}</div>${head}
      ${doc.title ? `<h4>${esc(doc.title)}</h4>` : ""}${doc.img ? `<img class="ets-img" src="${U.encPath(doc.img)}" alt="">` : ""}${textHtml(doc.text, show, d)}</div>`;
  }
  function qHtml(q, { chosen = null, show = false } = {}) {
    const opts = q.opts.map((o, i) => {
      const cls = show ? (i === q.ans ? "right" : i === chosen ? "wrong" : "") : i === chosen ? "sel" : "";
      const vi = show && q.optsVi ? q.optsVi[i] : "";
      return `<button class="ets-opt ${cls}" data-q="${q.n}" data-i="${i}"><b>${L4[i]}</b><span>${esc(o)}${vi ? `<i class="vi">${esc(vi)}</i>` : ""}</span></button>`;
    }).join("");
    const qt = q.part === 5 ? textHtml(q.q) : q.q ? `<b>${esc(q.q)}</b>` : `<span class="muted small">Chọn đáp án cho chỗ trống (${q.n})</span>`;
    return `<div class="ets-q rd-q" data-qq="${q.n}"><div class="ets-qh"><span class="qn">${q.n}</span> <div class="rd-qt">${qt}${show && window.Ability ? " " + Ability.qCefrTag(q) : ""}</div></div>
      <div class="ets-opts">${opts}</div>
      ${show ? `<div class="rd-expl">${q.qvi ? `<p class="vi">🇻🇳 ${esc(q.qvi)}</p>` : ""}${q.expl ? `<p>💡 ${esc(q.expl)}</p>` : ""}<p class="muted small">${esc(TAG[q.tag] || q.tag)}</p></div>` : ""}</div>`;
  }
  function groupHtml(d, g, { ans = {}, show = false, only = null } = {}) {
    const qs = g.qs.map((n) => d._q[n]).filter((q) => !only || only.includes(q.n));
    const head = `<div class="ets-gh"><span class="muted small">${esc(d.title)} · ${PARTN[g.part]} · câu ${g.qs[0]}${g.qs.length > 1 ? "–" + g.qs[g.qs.length - 1] : ""}</span></div>`;
    if (g.part === 5) return `<div class="card ets-group rd-group">${head}${qs.map((q) => qHtml(q, { chosen: ans[q.n], show })).join("")}</div>`;
    return `<div class="card ets-group rd-group rd-split">${head}<div class="rd-cols"><div class="rd-docs">${(g.docs || []).map((x) => docHtml(x, show, d)).join("")}</div>
      <div class="rd-qs">${qs.map((q) => qHtml(q, { chosen: ans[q.n], show })).join("")}</div></div></div>`;
  }
  // trang thi: Part 5 gộp 5 câu/trang, Part 6/7 mỗi nhóm 1 trang
  function pagesOf(d, parts) {
    const pages = [];
    let buf = [];
    for (const g of d.groups) {
      if (!parts.includes(g.part)) continue;
      if (g.part === 5) { buf.push(g); if (buf.length === 5) { pages.push(buf); buf = []; } continue; }
      if (buf.length) { pages.push(buf); buf = []; }
      pages.push([g]);
    }
    if (buf.length) pages.push(buf);
    return pages;
  }

  // =====================================================================
  // Thi #/ets/r/:book/:n/exam
  // =====================================================================
  Views.etsRExam = async ({ book, n }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu Reading của đề này");
    const token = ++RUN;
    const prev = S().att.filter((a) => a.book === book && a.n === +n && a.mode === "full").slice(-1)[0];
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Đề ETS</a> › ${d.title}</div>
      <h1>⏱ ${d.title}</h1>
      <div class="card"><p>100 câu · Part 5 (30) · Part 6 (16) · Part 7 (54) · <b>75 phút</b>.</p>
        <ul class="small"><li>Gợi ý phân bổ: Part 5 ≈ 11 phút (≤ 22 giây/câu), Part 6 ≈ 9 phút, Part 7 ≈ 55 phút.</li>
          <li>Tô đáp án trên câu hỏi hoặc ở phiếu; chuyển trang bằng nút ‹ › hoặc bấm số câu trên phiếu. Hết giờ tự nộp.</li>
          <li>App ghi thời gian bạn ở mỗi trang để biết bạn chậm ở Part/dạng câu nào.</li>
          ${raw(prev ? html`<li class="warn">Bạn đã thi đề này ngày ${fmtDate(prev.at)} (${prev.scaled}). Thi lại thường cho điểm cao hơn thực lực.</li>` : "")}</ul>
        <p><label>Phạm vi: <select id="r-scope"><option value="all">Cả đề (75 phút)</option><option value="5">Part 5 (11 phút)</option>
          <option value="6">Part 6 (9 phút)</option><option value="7">Part 7 (55 phút)</option></select></label></p>
        <div class="actions"><button class="btn big" id="r-go">Bắt đầu</button></div></div>`;
    let st = null;
    $("#r-go", el).onclick = () => start($("#r-scope", el).value);
    function start(scope) {
      const parts = scope === "all" ? [5, 6, 7] : [+scope];
      const pages = pagesOf(d, parts);
      const qs = d.questions.filter((q) => parts.includes(q.part));
      st = { parts, pages, qs, ans: {}, sec: {}, page: 0, t0: Date.now(), tp: Date.now(), limit: LIMIT[scope] * 60, done: false };
      document.body.classList.add("exam-mode");
      el.innerHTML = html`<div class="exam-bar card"><b>⏱ còn <span id="r-clock">${mmss(st.limit)}</span></b>
          <span id="r-status" class="muted small"></span>
          <button class="btn ghost" id="r-prev">‹</button><button class="btn ghost" id="r-next">›</button>
          <button class="btn ghost" id="r-sheet-btn"><span>📝 Phiếu (<span id="r-cnt">0</span>/${qs.length})</span></button>
          <button class="btn" id="r-submit">Nộp bài</button></div>
        <div id="r-main"></div>
        <div class="card ets-sheet" id="r-sheet" hidden></div>`;
      const sheet = () => {
        $("#r-sheet", el).innerHTML = `<h3>Phiếu trả lời <span class="muted small">bấm số câu để tới trang đó</span></h3><div class="sheet-grid">${qs.map((q) => `<div class="sh-row"><span class="qn link" data-go="${q.n}">${q.n}</span>${[0, 1, 2, 3].map((i) =>
          `<button class="sh-b ${st.ans[q.n] === i ? "sel" : ""}" data-q="${q.n}" data-i="${i}">${L4[i]}</button>`).join("")}</div>`).join("")}</div>`;
      };
      sheet();
      const go = (k) => {
        // cộng thời gian của trang đang xem cho các câu trên trang
        const cur = st.pages[st.page], dt = (Date.now() - st.tp) / 1000, nq = cur.reduce((s, g) => s + g.qs.length, 0);
        for (const g of cur) for (const x of g.qs) st.sec[x] = (st.sec[x] || 0) + dt / nq;
        st.tp = Date.now();
        st.page = Math.max(0, Math.min(st.pages.length - 1, k));
        draw();
      };
      const draw = () => {
        const pg = st.pages[st.page];
        $("#r-main", el).innerHTML = pg.map((g) => groupHtml(d, g, { ans: st.ans })).join("");
        const a = pg[0].qs[0], b = pg[pg.length - 1].qs.slice(-1)[0];
        $("#r-status", el).textContent = `${PARTN[pg[0].part]} · câu ${a}${b !== a ? "–" + b : ""} · trang ${st.page + 1}/${st.pages.length}`;
        window.scrollTo(0, 0);
      };
      $("#r-prev", el).onclick = () => go(st.page - 1);
      $("#r-next", el).onclick = () => go(st.page + 1);
      $("#r-sheet-btn", el).onclick = () => { const s = $("#r-sheet", el); s.hidden = !s.hidden; if (!s.hidden) { sheet(); s.scrollIntoView({ block: "nearest" }); } };
      $("#r-submit", el).onclick = () => { if (!confirm(`Nộp bài? Đã tô ${Object.keys(st.ans).length}/${qs.length} câu.`)) return; submit(); };
      el.onclick = (e) => {
        const jump = e.target.closest("[data-go]");
        if (jump) { const qn = +jump.dataset.go; const k = st.pages.findIndex((pg) => pg.some((g) => g.qs.includes(qn))); if (k >= 0) go(k); return; }
        const b = e.target.closest(".ets-opt, .sh-b"); if (!b || st.done) return;
        const qn = +b.dataset.q, i = +b.dataset.i;
        st.ans[qn] = i;
        $$(`.ets-opt[data-q="${qn}"], .sh-b[data-q="${qn}"]`, el).forEach((x) => x.classList.toggle("sel", +x.dataset.i === i));
        $("#r-cnt", el).textContent = Object.keys(st.ans).length;
      };
      draw();
      const tick = setInterval(() => {
        if (token !== RUN || st.done) return clearInterval(tick);
        const left = st.limit - (Date.now() - st.t0) / 1000;
        const c = $("#r-clock", el); if (c) { c.textContent = mmss(Math.max(0, left)); c.classList.toggle("bad-t", left < 300); }
        if (left <= 0) { clearInterval(tick); submit(); }
      }, 500);
      st.go = go;
    }
    function submit() {
      if (!st || st.done) return;
      st.go(st.page); // chốt thời gian trang cuối
      st.done = true; RUN++; document.body.classList.remove("exam-mode"); el.onclick = null;
      const rows = st.qs.map((q) => itemRow(q, st.ans[q.n], st.sec[q.n]));
      const ok = rows.filter((r) => r[1]).length, isFull = st.parts.length === 3;
      const a = { id: Date.now(), book, n: +n, at: Date.now(), mode: isFull ? "full" : "part", parts: st.parts, sec: Math.round((Date.now() - st.t0) / 1000),
        raw: ok, total: st.qs.length, scaled: isFull ? scaled(ok) : null, items: rows };
      S().att.push(a);
      st.qs.forEach((q) => record(q, st.ans[q.n] === q.ans));
      Store.save();
      location.hash = `#/ets/r/${book}/${n}/review/${a.id}`;
    }
    return () => { RUN++; document.body.classList.remove("exam-mode"); el.onclick = null; };
  };

  // =====================================================================
  // Xem lại #/ets/r/:book/:n/review(/:id)
  // =====================================================================
  Views.etsRReview = async ({ book, n, id }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu Reading của đề này");
    const all = S().att.filter((a) => a.book === book && a.n === +n && a.mode !== "drill");
    const a = id ? all.find((x) => String(x.id) === String(id)) : all.slice(-1)[0];
    const chosen = {}, secs = {};
    if (a) for (const r of a.items) { chosen[r[0]] = r[5]; secs[r[0]] = r[4]; }
    const inAtt = (q) => !a || a.items.some((r) => r[0] === q.n);
    let filter = a && a.items.some((r) => !r[1]) ? "wrong" : "all";
    const byPart = {}, byTag = {}, tPart = {};
    if (a) for (const r of a.items) {
      const P = (byPart[r[2]] = byPart[r[2]] || { ok: 0, n: 0 }); P.n++; P.ok += r[1];
      const T = (byTag[r[3]] = byTag[r[3]] || { ok: 0, n: 0 }); T.n++; T.ok += r[1];
      const tp = (tPart[r[2]] = tPart[r[2]] || { s: 0, n: 0 }); tp.s += r[4]; tp.n++;
    }
    const draw = () => {
      const groups = d.groups.filter((g) => g.qs.some((x) => inAtt(d._q[x]))).filter((g) => {
        const qs = g.qs.map((x) => d._q[x]);
        if (filter === "wrong") return qs.some((q) => a && chosen[q.n] !== q.ans);
        if (filter === "blank") return qs.some((q) => a && chosen[q.n] === -1);
        if (/^p\d$/.test(filter)) return g.part === +filter[1];
        return true;
      });
      $("#rr-list", el).innerHTML = groups.length ? groups.map((g) => groupHtml(d, g, { ans: chosen, show: true })).join("")
        .replace(/<div class="ets-q rd-q" data-qq="(\d+)">/g, (m, qn) => {
          const q = d._q[+qn], ok = a ? chosen[q.n] === q.ans : null, s = secs[q.n];
          return `<div class="ets-q rd-q ${ok == null ? "" : ok ? "ok" : "bad"}" data-qq="${qn}">${s ? `<span class="rd-sec ${s > TARGET[q.part] * 1.5 ? "slow" : ""}">${Math.round(s)}s</span>` : ""}`;
        }) : `<p class="card muted">Không có câu nào.</p>`;
    };
    const chips = [["all", "Tất cả"], ...(a ? [["wrong", "Câu sai"], ["blank", "Bỏ trống"]] : []), ["p5", "Part 5"], ["p6", "Part 6"], ["p7", "Part 7"]];
    el.innerHTML = html`<div class="crumbs"><a href="#/ets">Đề ETS</a> › ${d.title} › Xem lại</div>
      <h1>📖 ${d.title}${raw(a ? ` <span class="muted small">${fmtDate(a.at)}</span>` : "")}</h1>
      ${raw(a ? html`<div class="card result-big"><div><b>${a.raw}/${a.total}</b><span>câu đúng</span></div>
          ${raw(a.scaled != null ? html`<div><b>${a.scaled}</b><span>Reading quy đổi (±30)</span></div>` : "")}
          <div><b>${mmss(a.sec)}</b><span>thời gian làm</span></div></div>
        <div class="row2"><div class="card"><h3>Theo Part</h3>${raw(Object.keys(byPart).map((p) => html`<div class="skill"><span>${PARTN[p]}</span>${raw(U.bar(byPart[p].ok, byPart[p].n))}<span class="muted small">${byPart[p].ok}/${byPart[p].n}</span></div>`).join(""))}
            <h3>Tốc độ</h3>${raw(Object.keys(tPart).map((p) => { const avg = tPart[p].s / tPart[p].n; return html`<p class="small">${PARTN[p]}: <b class="${avg > TARGET[p] * 1.3 ? "bad-t" : avg <= TARGET[p] ? "good-t" : ""}">${Math.round(avg)} giây/câu</b> (mục tiêu ≤ ${TARGET[p]})</p>`; }).join(""))}</div>
          <div class="card"><h3>Theo dạng câu</h3>${raw(Object.keys(byTag).sort((x, y) => byTag[x].ok / byTag[x].n - byTag[y].ok / byTag[y].n).map((k) => html`<div class="skill"><span>${TAG[k] || k}</span>${raw(U.bar(byTag[k].ok, byTag[k].n))}<span class="muted small">${byTag[k].ok}/${byTag[k].n}</span></div>`).join(""))}</div></div>` : html`<p class="card muted">Chưa làm đề này — đang xem đáp án và giải thích.</p>`)}
      <div class="card"><div class="actions">${raw(chips.map(([k, lab]) => `<button class="chip ${k === filter ? "good" : ""}" data-f="${k}">${lab}</button>`).join(""))}</div>
        <p class="muted small">Chỗ trống Part 6 hiện đáp án đúng; mỗi câu có dịch 🇻🇳 và giải thích 💡; số giây = thời gian bạn dành cho câu (đỏ = chậm hơn mục tiêu 1.5 lần).</p></div>
      <div id="rr-list"></div>
      <div class="actions"><a class="btn ghost" href="#/ets">‹ Đề ETS</a><a class="btn ghost" href="#/ets/r/${book}/${n}/exam">${all.length ? "Thi lại" : "⏱ Thi đề này"}</a></div>`;
    $$("[data-f]", el).forEach((b) => (b.onclick = () => { filter = b.dataset.f; $$("[data-f]", el).forEach((x) => x.classList.toggle("good", x === b)); draw(); }));
    draw();
  };

  // =====================================================================
  // Phiên luyện từng nhóm (luyện Part; ability.js dùng lại)
  //   o: {title, mode: learn|practice|exam|cat, src, pick(res) → {d, g, qs}|null, counter(res), pct(res), done(res)}
  // =====================================================================
  function runSession(el, o) {
    const token = ++RUN;
    let res = [];
    let ended = false;
    const fb = o.mode !== "cat";
    // o.list: danh sách nhóm cố định → thanh chọn câu, nhảy tới nhóm bất kỳ; done[k] = kết quả nhóm k
    const L = o.list, done = [];
    let cur = 0;
    const syncRes = () => { if (L) res = done.filter(Boolean).flat(); };
    const nextTodo = () => { for (let k = 1; k <= L.length; k++) { const j = (cur + k) % L.length; if (!done[j]) return j; } return -1; };
    const step = (k) => {
      if (ended) return;
      let it;
      if (L) {
        if (k == null) { k = done[cur] ? nextTodo() : cur; if (k < 0) return finish(); }
        cur = Math.max(0, Math.min(L.length - 1, k)); it = L[cur];
      } else { it = o.pick(res); if (!it) return finish(); }
      const { d, g, qs } = it;
      el._abItem = it; // để test tự động biết câu đang hiện
      const ans = {}, t0 = Date.now();
      let checked = !!(L && done[cur]);
      const target = qs.reduce((s, q) => s + TARGET[q.part], 0);
      const nDone = L ? done.filter(Boolean).length : 0;
      el.innerHTML = html`<h1>${o.title} <span class="muted small">${L ? `${cur + 1}/${L.length}` : o.counter(res)}</span></h1>
        <div class="progress"><span style="width:${Math.max(0, Math.min(100, L ? (nDone / L.length) * 100 : o.pct(res)))}%"></span></div>
        ${raw(L ? Ets._ui.qnavHtml(L, done, cur) : "")}
        ${raw(o.mode !== "learn" && !checked ? html`<p class="small rd-timer">⏱ <b id="rs-t">0</b>s / mục tiêu ${target}s</p>` : "")}
        <div id="rs-g">${raw(groupHtml(d, g, { only: qs.map((q) => q.n) }))}</div>
        <div class="task-foot"><button class="btn" id="rs-check">${fb ? "Kiểm tra" : "Câu tiếp ›"}</button></div>
        <div class="actions">${raw(L ? `<button class="btn ghost small-btn" id="rs-prev" ${cur ? "" : "disabled"}>‹ Câu trước</button>
          <button class="btn ghost small-btn" id="rs-next" ${cur + 1 < L.length ? "" : "disabled"}>Bỏ qua / câu sau ›</button>` : "")}
          <button class="btn ghost small-btn" id="rs-stop" ${L && !nDone ? 'style="display:none"' : ""}>Kết thúc, xem kết quả${L ? ` (${nDone}/${L.length})` : ""}</button></div>`;
      if (L) {
        const bindNav = () => $$(".qn", el).forEach((b) => (b.onclick = () => step(+b.dataset.k)));
        bindNav(); el._bindNav = bindNav;
        $("#rs-prev", el).onclick = () => step(cur - 1);
        $("#rs-next", el).onclick = () => step(cur + 1);
      }
      const tm = setInterval(() => {
        if (checked || token !== RUN || !$("#rs-t", el)) return clearInterval(tm);
        const s = Math.round((Date.now() - t0) / 1000); $("#rs-t", el).textContent = s; $("#rs-t", el).classList.toggle("bad-t", s > target);
      }, 500);
      $$(".ets-opt", el).forEach((b) => (b.onclick = () => {
        if (checked) return;
        ans[+b.dataset.q] = +b.dataset.i;
        $$(`.ets-opt[data-q="${b.dataset.q}"]`, el).forEach((x) => x.classList.toggle("sel", x === b));
      }));
      if ($("#rs-stop", el)) $("#rs-stop", el).onclick = finish;
      const reveal = (a) => {
        $("#rs-g", el).innerHTML = groupHtml(d, g, { ans: a, show: true, only: qs.map((q) => q.n) });
        for (const q of qs) $(`[data-qq="${q.n}"]`, el)?.classList.add(a[q.n] === q.ans ? "ok" : "bad");
        $("#rs-check", el).textContent = L && nextTodo() < 0 ? "Xem kết quả" : "Tiếp ›";
        if (L) { const nav = $(".qnav", el); if (nav) nav.outerHTML = Ets._ui.qnavHtml(L, done, cur); el._bindNav();
          const sb = $("#rs-stop", el); sb.style.display = ""; sb.textContent = `Kết thúc, xem kết quả (${done.filter(Boolean).length}/${L.length})`; }
      };
      $("#rs-check", el).onclick = () => {
        if (checked) return step();
        if (qs.some((q) => ans[q.n] == null)) return U.toast("Hãy trả lời đủ các câu trước đã");
        checked = true;
        const sec = (Date.now() - t0) / 1000 / qs.length;
        const rows = qs.map((q) => { const ok = ans[q.n] === q.ans; record(q, ok); return { q, ok, chosen: ans[q.n], sec }; });
        if (L) { done[cur] = rows; syncRes(); } else res.push(...rows);
        if (!fb) return step();
        reveal(ans);
      };
      if (checked) reveal(Object.fromEntries(done[cur].map((r) => [r.q.n, r.chosen])));
    };
    function finish() {
      if (ended) return; ended = true;
      syncRes();
      if (res.length) {
        const byTest = {};
        for (const r of res) { const k = `${r.q._d.book}:${r.q._d.test}`; (byTest[k] = byTest[k] || []).push(itemRow(r.q, r.chosen, r.sec)); }
        for (const [k, its] of Object.entries(byTest)) {
          const [bk, tn] = k.split(":");
          S().att.push({ id: Date.now() + Math.random(), book: bk, n: +tn, at: Date.now(), mode: o.attMode || "drill", src: o.src, raw: its.filter((x) => x[1]).length, total: its.length, items: its });
        }
        Store.save();
      }
      o.done(res);
    }
    step();
    return () => { ended = true; RUN++; };
  }

  // =====================================================================
  // Luyện 1 Part #/ets/r/:book/:n/part/:p
  // =====================================================================
  Views.etsRPart = async ({ book, n, p }, el) => {
    const d = await load(book, n);
    if (!d) throw new Error("Chưa có dữ liệu Reading của đề này");
    if (reserved(d.book, d.test)) { el.innerHTML = html`<h1>🔒 ${d.title}</h1><div class="card"><p>Đề này đang được <b>giữ lại để thi định kỳ</b> — luyện trước thì điểm thi sau sẽ cao hơn thực lực.</p>
          <p class="muted small">Thi full đề này một lần (hoặc bỏ chọn "Giữ Test 9–10" trên trang Đề ETS) thì luyện từng Part được.</p>
          <div class="actions"><a class="btn" href="#/ets">‹ Đề ETS</a></div></div>`; return; }
    const list = d.groups.filter((g) => g.part === +p).map((g) => ({ d, g, qs: g.qs.map((x) => d._q[x]) }));
    return runSession(el, {
      title: `${d.title} · ${PARTN[p]}`, mode: "practice", src: "part", attMode: "part", list,
      done: (res) => {
        const ok = res.filter((r) => r.ok).length, avg = res.length ? res.reduce((s, r) => s + r.sec, 0) / res.length : 0;
        const tg = Ets._ui.groupAcc(res.map((r) => ({ ok: r.ok, tag: r.q.tag })), (x) => x.tag);
        el.innerHTML = html`<h1>${d.title} · ${PARTN[p]}</h1>
          <div class="card result-big"><div><b>${ok}/${res.length}</b><span>câu đúng</span></div><div><b>${Math.round(avg)}s</b><span>mỗi câu (mục tiêu ≤ ${TARGET[p]}s)</span></div></div>
          <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(tg).map(([k, v]) => html`<div class="skill"><span>${TAG[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
            <p class="muted small">Câu sai đã vào Sổ lỗi sai.</p>
            <div class="actions"><a class="btn" href="#/ets">‹ Đề ETS</a><a class="btn ghost" href="#/ets/r/${book}/${n}/review">Xem đáp án cả đề</a></div></div>`;
      },
    });
  };

  // ---------------- Luyện 1 Part trộn mọi đề #/ets/r/drill/:p ----------------
  // Part 5: 20 câu, Part 6: 4 đoạn, Part 7: 6 bài; ưu tiên câu chưa làm, rồi câu từng sai; bỏ đề 🔒.
  Views.etsRDrill = async ({ p }, el) => {
    await loadAll();
    p = +p;
    const st = (q) => S().q[refOf(q)];
    const pool = [];
    for (const d of Object.values(tests)) {
      if (reserved(d.book, d.test)) continue;
      for (const g of d.groups) if (g.part === p) {
        const qs = g.qs.map((x) => d._q[x]);
        const fresh = qs.every((q) => !st(q)), wrong = qs.some((q) => st(q) && !st(q).ok);
        pool.push({ d, g, qs, w: (fresh ? 0 : wrong ? 1 : 2) + Math.random() });
      }
    }
    pool.sort((a, b) => a.w - b.w);
    const list = pool.slice(0, { 5: 20, 6: 4, 7: 6 }[p]);
    if (!list.length) { el.innerHTML = html`<h1>📖 ${PARTN[p]}</h1><div class="card"><p>Không còn câu phù hợp (các đề 🔒 đang được giữ để thi định kỳ).</p><a class="btn" href="#/ets">‹ Đề ETS</a></div>`; return; }
    return runSession(el, {
      title: `📖 ${PARTN[p]} · trộn ${Object.keys(tests).length} đề`, mode: "practice", src: "drill", attMode: "drill",
      list: list.map((x) => ({ d: x.d, g: x.g, qs: x.qs })),
      done: (res) => {
        const ok = res.filter((r) => r.ok).length, avg = res.length ? res.reduce((s, r) => s + r.sec, 0) / res.length : 0;
        const tg = Ets._ui.groupAcc(res.map((r) => ({ ok: r.ok, tag: r.q.tag })), (x) => x.tag);
        el.innerHTML = html`<h1>📖 ${PARTN[p]}: kết quả</h1>
          <div class="card result-big"><div><b>${ok}/${res.length}</b><span>câu đúng</span></div><div><b>${Math.round(avg)}s</b><span>mỗi câu (mục tiêu ≤ ${TARGET[p]}s)</span></div></div>
          <div class="card"><h3>Theo dạng câu</h3>${raw(Object.entries(tg).map(([k, v]) => html`<div class="skill"><span>${TAG[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
            <p class="muted small">Câu sai đã vào Sổ lỗi sai.</p>
            <div class="actions"><a class="btn" href="#/ets">‹ Đề ETS</a><a class="btn ghost" href="#/ets/r/drill/${p}" onclick="setTimeout(()=>dispatchEvent(new HashChangeEvent('hashchange')),0)">Luyện tiếp</a></div></div>`;
      },
    });
  };

  // ---------------- Sổ lỗi sai (kind "er") ----------------
  function resolve(ref) {
    const m = String(ref).match(/^(\w+):R(\d+):(\d+)$/);
    if (!m) return null;
    const d = tests[`${m[1]}:${+m[2]}`];
    return d ? { d, q: d._q[+m[3]] } : null;
  }
  async function loadRefs(refs) {
    const need = new Set(refs.map((r) => String(r).match(/^(\w+):R(\d+):/)).filter(Boolean).map((m) => `${m[1]}:${m[2]}`));
    await Promise.all([...need].map((k) => load(...k.split(":"))));
  }
  function relistenCard(box, item, token, onGraded) {
    const r = resolve(item.ref);
    if (!r || !r.q) return false;
    const { d, q } = r, g = d._g[q.g];
    let chosen = null, done = false;
    const drawQ = (show) => groupHtml(d, g, { ans: chosen == null ? {} : { [q.n]: chosen }, show, only: [q.n] });
    box.innerHTML = `<p class="muted small">Câu Reading từng sai · ${esc(d.title)} · ${esc(TAG[q.tag] || "")}</p><div id="re-g">${drawQ(false)}</div>
      <div class="task-foot"><button class="btn" id="re-check">Kiểm tra</button></div>`;
    const bind = () => $$(".ets-opt", box).forEach((b) => (b.onclick = () => { if (done) return; chosen = +b.dataset.i; $$(".ets-opt", box).forEach((x) => x.classList.toggle("sel", x === b)); }));
    bind();
    $("#re-check", box).onclick = () => {
      if (done) return onGraded(null);
      if (chosen == null) return U.toast("Hãy trả lời câu hỏi trước đã");
      done = true; const ok = chosen === q.ans;
      record(q, ok, { review: true }); Store.reviewMistake(item.ref, ok);
      $("#re-g", box).innerHTML = drawQ(true);
      $(`[data-qq="${q.n}"]`, box)?.classList.add(ok ? "ok" : "bad");
      $("#re-check", box).textContent = "Tiếp ›";
      onGraded(ok, true);
    };
    return true;
  }

  // ---------------- Khối Reading trên trang #/ets ----------------
  function overviewHtml() {
    if (!IDX.length) return "";
    const last = latestFull(), est = estimate();
    const lEst = Insight.currentEstimate();
    const tot = est && lEst ? est.score + lEst.score : null;
    return html`<div class="card rd-overview"><h3>📖 Reading (Part 5–7)</h3>
      <p class="small">${raw(last ? html`Đề Reading gần nhất: <b>${last.scaled}</b> (${fmtDate(last.at)}).` : "Chưa thi đề Reading nào.")}
        ${raw(tot ? html` Ước lượng TOEIC tổng: <b>≈ ${tot}</b> (Listening ${lEst.score} + Reading ${est.score}).` : "")}</p>
      <p class="muted small">Đề Reading nằm trong từng thẻ Test ở trên (dòng 📖 Reading: thi 75 phút, đáp án, luyện P5–P7). Hiện có ${IDX.length} đề: ${[...new Set(IDX.map((t) => Ets.IDX.books.find((b) => b.id === t.book)?.title || t.book))].join(", ")}.</p></div>`;
  }

  // Dòng Reading trong thẻ Test của trang Đề ETS (null nếu đề chưa có Reading)
  function testRow(book, n) {
    const t = IDX.find((x) => x.book === book && x.n === +n);
    if (!t) return null;
    const as = S().att.filter((a) => a.book === book && a.n === +n), f = as.filter((a) => a.mode === "full").slice(-1)[0];
    const rsv = reserved(book, n);
    return { f, html: html`<div class="et-sec"><div class="et-sh"><span>📖 Reading <span class="lv" data-lv="R:${book}:${n}"></span></span>${raw(f ? html`<b class="et-sc">${f.scaled}</b>` : "")}</div>
      <div class="muted small">${f ? `${f.raw}/100 · ${fmtDate(f.at)}` : as.length ? `Đã luyện ${as.length} lần` : "Chưa làm"}</div>
      <div class="et-btns"><a class="btn small-btn" href="#/ets/r/${book}/${n}/exam">⏱ Thi 75′</a>
        <a class="btn ghost small-btn" href="#/ets/r/${book}/${n}/review${f ? "/" + f.id : ""}">📖 ${f ? "Xem lại" : "Đáp án"}</a>
        ${raw(rsv ? "" : [5, 6, 7].map((p) => `<a class="chip" href="#/ets/r/${book}/${n}/part/${p}" title="Luyện ${PARTN[p]}">P${p}</a>`).join(""))}</div></div>` };
  }

  window.EtsR = {
    IDX, TAG, PARTN, RECO, TARGET, scaled, load, loadAll, items, attemptsFull, latestFull, estimate, reserved, refOf,
    resolve, loadRefs, relistenCard, overviewHtml, testRow, runSession, groupHtml, record, itemRow, get tests() { return tests; },
    cancel: () => { RUN++; },
  };
})();
