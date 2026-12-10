// Lộ trình học theo ngày: người học nhập tham số → sinh danh sách "buổi học" (hàng đợi, không khoá cứng ngày).
// - Luồng chính: Tactics Basic → Developing → Expanding (bài nghe, chép chính tả, shadowing, Testing sau mỗi 4 unit).
// - Luồng phụ: sách TOEIC (13 chuyên đề, mỗi chuyên đề: bài nghe + trò chơi, chép chính tả, shadowing),
//   chạy song song theo tỉ lệ thời gian khi đến mốc bắt đầu.
// - Việc đã xong được nhận tự động từ kết quả học (bài tập, chép chính tả, shadowing); có thể đánh dấu tay.
// - Lỡ buổi thì lịch tự dời: "buổi hôm nay" luôn là buổi đầu tiên còn việc chưa xong.
(function () {
  const { html, raw, esc, $, $$ } = U;
  const T = () => Content.book("toeic");
  const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const DEF = {
    start: U.today(), days: [1, 2, 3, 4, 5, 6], minutes: 60, srsMin: 10,
    books: ["basic", "developing", "expanding"], dict: true, shadow: true, tests: true,
    toeic: true, toeicAfter: "basic", toeicShare: 35, exam: "",
    // Lọc bài theo trình độ (xem PROFILES): score/target theo scoreType ("L" Listening 0–495 | "T" tổng L+R 10–990)
    filter: false, score: "", scoreType: "L", target: "", lv: null, unitOn: {},
  };
  // Cấu hình mặc định theo điểm Listening. lv: mức lọc từng cuốn 0 = bỏ, 1 = chỉ bài cốt lõi TOEIC, 2 = cốt lõi + hữu ích, 3 = tất cả
  const PROFILES = [
    { max: 150, name: "Nền tảng (A1–A2)", lv: { basic: 3, developing: 2, expanding: 1, toeic: 3 }, toeicAfter: "developing", toeicShare: 25,
      note: "Học kỹ Basic để nghe được số, ngày, giá và câu ngắn; Developing và Expanding chỉ lấy bài quan trọng." },
    { max: 250, name: "Sơ – trung cấp (A2)", lv: { basic: 1, developing: 3, expanding: 2, toeic: 3 }, toeicAfter: "basic", toeicShare: 35,
      note: "Basic chỉ ôn bài cốt lõi (số, giá, chỉ đường…); Developing là trọng tâm; TOEIC chạy song song sau phần Basic." },
    { max: 350, name: "Trung cấp (B1)", lv: { basic: 0, developing: 1, expanding: 3, toeic: 3 }, toeicAfter: "none", toeicShare: 45,
      note: "Bỏ Basic; Developing lấy bài cốt lõi; Expanding đầy đủ; học TOEIC ngay từ đầu." },
    { max: 999, name: "Khá (B1+ – B2)", lv: { basic: 0, developing: 0, expanding: 1, toeic: 3 }, toeicAfter: "none", toeicShare: 60,
      note: "Tập trung sách TOEIC và bài Expanding cốt lõi, kết hợp thi thử tính giờ." },
  ];
  const LV_LABEL = ["Không học", "Chỉ bài cốt lõi TOEIC", "Cốt lõi + hữu ích", "Tất cả"];
  const toL = (v, type) => (v === "" || v == null || isNaN(+v) ? null : type === "T" ? Math.round(+v * 0.55) : +v); // tổng → Listening ≈ 55%
  const profileFor = (L) => PROFILES.find((x) => L < x.max) || PROFILES[PROFILES.length - 1];
  const unitIn = (p, bid, n) => {
    const o = p.unitOn && p.unitOn[`${bid}:${n}`];
    if (o != null) return o;
    if (!p.filter) return bid === "toeic" ? true : p.books.includes(bid);
    const lv = (p.lv || {})[bid] ?? 3;
    return lv > 0 && Insight.unitTag(bid, n).prio <= lv;
  };
  const st = () => (Store.data.plan = Store.data.plan || { manual: {} });
  const pad = (n) => String(n).padStart(2, "0");
  const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fmtD = (d) => `${WD[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

  // ---------- Danh mục việc ----------
  const audioMin = (ids) => ids.reduce((s, id) => s + (Content.track(id)?.dur || 0), 0) / 60;
  const linesOf = (sec) => (sec ? sec.script.flatMap((it) => it.lines) : []);
  const dictSec = (u) => u.sections.find((s) => s.kind === "dictation" && s.script) || u.sections.find((s) => s.kind === "listening" && s.script);
  const shadowSec = (u) => u.sections.find((s) => s.kind === "listening" && s.script) || u.sections.find((s) => s.script);

  function unitTasks(b, meta, p, isTest, stream = "main") {
    const key = isTest ? "T" + meta.n : meta.n;
    const u = isTest ? Content.getTest(b.id, meta.n) : Content.get(b.id, meta.n);
    const base = isTest ? `#/book/${b.id}/test/${meta.n}` : `#/book/${b.id}/unit/${meta.n}`;
    const name = isTest ? `${b.title} · Testing ${meta.units.join("–")}` : `${b.title} · ${Content.unitWord(b.id)} ${meta.n}: ${meta.title}`;
    const id = `${b.id}:${isTest ? "T" + meta.n : "u" + meta.n}`;
    const out = [{ id: id + ":lesson", stream, kind: "lesson", book: b.id, key, label: name + (isTest ? " — làm bài thi" : b.kind === "topics" ? " — bài nghe, song ngữ, trò chơi tư duy" : " — làm bài nghe"),
      est: Math.round(audioMin(meta.tracks) * (isTest ? 2 : 2.5) + (isTest ? 8 : b.kind === "topics" ? 25 : 12)), href: base }];
    if (!u || isTest) return out;
    const ds = dictSec(u), ss = shadowSec(u);
    if (p.dict && ds) out.push({ id: id + ":dict", stream, kind: "dict", book: b.id, key, sec: ds.id, label: `${name} — chép chính tả (${ds.title})`,
      est: Math.max(8, Math.round(linesOf(ds).length * 1.2)), href: base + "/dict" });
    if (p.shadow && ss) out.push({ id: id + ":shadow", stream, kind: "shadow", book: b.id, key, sec: ss.id, label: `${name} — shadowing (${ss.title})`,
      est: Math.max(8, Math.round(linesOf(ss).length * 0.8)), href: base + "/shadow" });
    return out;
  }

  function catalog(p) {
    const main = [];
    const marks = {}; // book id -> chỉ số việc cuối cùng của cuốn đó trong luồng chính
    for (const bid of ["basic", "developing", "expanding"]) {
      const b = Content.book(bid);
      if (!b) continue;
      for (const meta of b.units) {
        if (unitIn(p, bid, meta.n)) main.push(...unitTasks(b, meta, p, false));
        // bài Testing: giữ nếu có ít nhất 1 unit trong phạm vi được chọn
        const t = b.tests.find((x) => x.units[1] === meta.n);
        if (p.tests && t) {
          let any = false; for (let k = t.units[0]; k <= t.units[1]; k++) any = any || unitIn(p, bid, k);
          if (any) main.push(...unitTasks(b, t, p, true));
        }
      }
      marks[bid] = main.length;
    }
    const toeic = [];
    const tb = T();
    if (p.toeic && tb) for (const meta of tb.units) if (unitIn(p, "toeic", meta.n)) toeic.push(...unitTasks(tb, meta, p, false, "toeic"));
    // TOEIC bắt đầu khi luồng chính đi qua mốc
    const startAt = p.toeicAfter === "none" ? 0 : marks[p.toeicAfter] != null ? marks[p.toeicAfter] : 0;
    return { main, toeic, startAt };
  }

  // ---------- Xếp việc vào từng buổi ----------
  function generate(p) {
    const { main, toeic, startAt } = catalog(p);
    const cap = Math.max(15, p.minutes - p.srsMin);
    const share = Math.min(80, Math.max(10, p.toeicShare)) / 100;
    const sessions = [];
    let mi = 0, ti = 0, usedMain = 0, usedToeic = 0;
    while (mi < main.length || ti < toeic.length) {
      const day = []; let left = cap;
      while (true) {
        const toeicOn = ti < toeic.length && mi >= startAt;
        let pick = null;
        if (toeicOn && (mi >= main.length || usedToeic < share * (usedMain + usedToeic + 1))) pick = "toeic";
        else if (mi < main.length) pick = "main";
        else break;
        const t = pick === "toeic" ? toeic[ti] : main[mi];
        // vượt quá thời lượng buổi: chỉ nhận nếu buổi còn trống hoặc chỉ lố ≤ 15%
        if (day.length && t.est > left + cap * 0.15) {
          // thử luồng còn lại nếu vừa
          const other = pick === "toeic" ? (mi < main.length ? main[mi] : null) : (toeicOn ? toeic[ti] : null);
          if (other && other.est <= left + cap * 0.15) {
            day.push(other.id); left -= other.est;
            if (other.stream === "toeic") { ti++; usedToeic += other.est; } else { mi++; usedMain += other.est; }
            continue;
          }
          break;
        }
        day.push(t.id); left -= t.est;
        if (pick === "toeic") { ti++; usedToeic += t.est; } else { mi++; usedMain += t.est; }
        if (left <= 4) break;
      }
      if (!day.length) break;
      sessions.push(day);
    }
    const tasks = {};
    [...main, ...toeic].forEach((t) => (tasks[t.id] = t));
    return { params: p, sessions, tasks, created: Date.now() };
  }

  // ---------- Trạng thái hoàn thành ----------
  function isDone(t) {
    const P = st();
    if (P.manual[t.id] != null) return !!P.manual[t.id];
    const u = typeof t.key === "string" ? Content.getTest(t.book, +t.key.slice(1)) : Content.get(t.book, t.key);
    if (!u) return false;
    if (t.kind === "lesson") {
      const qs = u._questions.filter((q) => !q.example);
      if (!qs.length) return false;
      const tried = qs.filter((q) => Store.data.quiz[`${t.book}:${t.key}:${q.id}`]).length;
      return tried / qs.length >= 0.9;
    }
    const lines = linesOf(u._sections[t.sec]);
    if (!lines.length) return false;
    const map = t.kind === "dict" ? Store.data.dict : Store.data.shadow || {};
    const tried = lines.filter((l) => map[`${t.book}:${t.key}:${l.id}`]).length;
    return tried / lines.length >= (t.kind === "dict" ? 0.8 : 0.6);
  }

  // Ngày học kế tiếp (tính từ d, gồm cả d nếu là ngày học)
  function studyDays(from, days, count) {
    const out = []; const d = new Date(from);
    for (let guard = 0; out.length < count && guard < 4000; guard++) {
      if (days.includes(d.getDay())) out.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  function status() {
    const P = st();
    if (!P.sessions) return null;
    const done = P.sessions.map((s) => s.map((id) => P.tasks[id] && isDone(P.tasks[id])));
    let cur = done.findIndex((s) => s.some((x) => !x));
    if (cur < 0) cur = P.sessions.length;
    // so với kế hoạch gốc: chậm nếu còn nợ buổi của những ngày trước; vượt nếu đã xong cả buổi của hôm nay
    const p = P.params, today = parseDate(U.today()), start = parseDate(p.start);
    const planned = today >= start ? studyDays(start, p.days, P.sessions.length) : [];
    const before = planned.filter((d) => d < today).length, upto = planned.filter((d) => d <= today).length;
    const lag = cur < before ? before - cur : cur > upto ? -(cur - upto) : 0; // > 0: chậm, < 0: vượt
    const proj = studyDays(today, p.days, P.sessions.length - cur + 1); // buổi cur rơi vào ngày học gần nhất
    return { done, cur, lag, proj };
  }

  // ---------- Trang Lộ trình ----------
  Views.plan = async (args, el) => {
    await Content.loadAll();
    const P = st();
    const p = Object.assign({}, DEF, P.params || {});
    const books = Content.books;
    el.innerHTML = html`
      <h1>📅 Lộ trình học</h1>
      <div class="card form plan-form level-form" id="p-level"></div>
      <div class="card form plan-form">
        <div class="grid2">
          <label>Ngày bắt đầu <input type="date" id="p-start" value="${p.start}"></label>
          <label>Ngày thi dự kiến (tuỳ chọn) <input type="date" id="p-exam" value="${p.exam}"></label>
          <label>Phút học mỗi ngày <input type="number" id="p-min" min="20" max="300" step="5" value="${p.minutes}"></label>
          <label>Trong đó ôn thẻ từ vựng (phút) <input type="number" id="p-srs" min="0" max="60" step="5" value="${p.srsMin}"></label>
        </div>
        <div class="row"><b>Ngày học trong tuần:</b>
          ${raw([1, 2, 3, 4, 5, 6, 0].map((d) => html`<label class="chk"><input type="checkbox" class="p-day" value="${d}" ${raw(p.days.includes(d) ? "checked" : "")}> ${WD[d]}</label>`).join(""))}</div>
        <div class="row ${raw(p.filter ? "hidden" : "")}" id="p-books-row"><b>Sách Tactics:</b>
          ${raw(books.filter((b) => b.kind !== "topics").map((b) => html`<label class="chk"><input type="checkbox" class="p-book" value="${b.id}" ${raw(p.books.includes(b.id) ? "checked" : "")}> ${b.title}</label>`).join(""))}
        </div><div class="row"><b>Gồm:</b>
          <label class="chk"><input type="checkbox" id="p-dict" ${raw(p.dict ? "checked" : "")}> Chép chính tả</label>
          <label class="chk"><input type="checkbox" id="p-shadow" ${raw(p.shadow ? "checked" : "")}> Shadowing</label>
          <label class="chk"><input type="checkbox" id="p-tests" ${raw(p.tests ? "checked" : "")}> Bài Testing</label></div>
        ${raw(T() ? html`<div class="row"><label class="chk"><input type="checkbox" id="p-toeic" ${raw(p.toeic ? "checked" : "")}> <b>Sách TOEIC</b> (13 chuyên đề)</label>
          <label>bắt đầu <select id="p-after">
            ${raw([["none", "ngay từ đầu"], ["basic", "sau khi xong Basic"], ["developing", "sau khi xong Developing"]].map(([v, l]) => html`<option value="${v}" ${raw(p.toeicAfter === v ? "selected" : "")}>${l}</option>`).join(""))}
          </select></label>
          <label>chiếm <input type="number" id="p-share" min="10" max="80" step="5" value="${p.toeicShare}" style="width:5em">% thời gian khi học song song</label></div>` : "")}
        <div class="row"><button class="btn" id="p-gen">${P.sessions ? "Tạo lại lộ trình" : "Tạo lộ trình"}</button>
          ${raw(P.sessions ? `<span class="muted small">Tạo lại vẫn giữ các việc đã xong.</span>` : "")}</div>
      </div>
      <div id="p-out"></div>`;

    const read = () => ({
      start: $("#p-start", el).value || U.today(), exam: $("#p-exam", el).value,
      minutes: +$("#p-min", el).value || 60, srsMin: +$("#p-srs", el).value || 0,
      days: $$(".p-day", el).filter((x) => x.checked).map((x) => +x.value),
      books: $$(".p-book", el).filter((x) => x.checked).map((x) => x.value),
      dict: $("#p-dict", el).checked, shadow: $("#p-shadow", el).checked, tests: $("#p-tests", el).checked,
      toeic: T() ? $("#p-toeic", el).checked : false, toeicAfter: T() ? $("#p-after", el).value : "none",
      toeicShare: T() ? +$("#p-share", el).value || 35 : 35,
      filter: lvState.filter, score: lvState.score, scoreType: lvState.scoreType, target: lvState.target, lv: lvState.lv, unitOn: lvState.unitOn,
    });
    $("#p-gen", el).onclick = () => {
      const np = read();
      if (!np.days.length) return U.toast("Chọn ít nhất 1 ngày học trong tuần");
      if (!np.filter && !np.books.length && !np.toeic) return U.toast("Chọn ít nhất 1 cuốn sách");
      if (np.filter && toL(np.score, np.scoreType) == null) return U.toast("Nhập điểm hiện tại (hoặc làm bài kiểm tra đầu vào) để lọc bài theo trình độ");
      if (np.minutes - np.srsMin < 15) return U.toast("Thời gian học (trừ ôn thẻ) nên từ 15 phút trở lên");
      Object.assign(st(), generate(np)); Store.save();
      U.toast("Đã tạo lộ trình");
      if (args && args.fromPlacement) location.hash = "#/plan"; else Views.plan(args, el);
    };
    if (P.sessions) drawPlan($("#p-out", el));

    // ---------- Khối "Trình độ & lọc bài" ----------
    const lvState = {
      filter: p.filter, score: p.score, scoreType: p.scoreType, target: p.target,
      lv: Object.assign({}, p.lv || {}), unitOn: Object.assign({}, p.unitOn || {}),
    };
    const pl = args && args.fromPlacement === "ets" && window.Ets ? Ets.asPlacement() : (Store.data.placement || []).slice(-1)[0];
    if (args && args.fromPlacement && pl) { lvState.filter = true; lvState.score = pl.est; lvState.scoreType = "L"; lvState.lv = {}; lvState.unitOn = {}; }
    const applyProfile = () => {
      const L = toL(lvState.score, lvState.scoreType); if (L == null) return;
      const pr = profileFor(L);
      lvState.lv = Object.assign({}, pr.lv); lvState.unitOn = {};
      if (T()) { $("#p-after", el).value = pr.toeicAfter; $("#p-share", el).value = pr.toeicShare; $("#p-toeic", el).checked = true; }
    };
    if (args && args.fromPlacement && pl) applyProfile();
    if (lvState.filter && !Object.keys(lvState.lv).length) applyProfile();
    const levelBox = $("#p-level", el);
    function drawLevel() {
      const L = toL(lvState.score, lvState.scoreType), pr = L != null ? profileFor(L) : null;
      const Lt = toL(lvState.target, lvState.scoreType);
      const bookRows = Content.books.map((b) => {
        const lv = lvState.lv[b.id] ?? 3;
        const units = b.units.map((u) => {
          const on = unitIn(Object.assign({}, p, lvState, { books: p.books }), b.id, u.n);
          const tag = Insight.unitTag(b.id, u.n);
          const ov = lvState.unitOn[`${b.id}:${u.n}`] != null;
          return html`<label class="lv-unit ${on ? "on" : ""} ${ov ? "ov" : ""}" title="${["", "Cốt lõi TOEIC", "Hữu ích", "Giao tiếp chung"][tag.prio]}${tag.parts.length ? " · " + tag.parts.join(", ") : ""}${ov ? " · đã chỉnh tay" : ""}">
            <input type="checkbox" data-unit="${b.id}:${u.n}" ${raw(on ? "checked" : "")}> <span class="pr pr${tag.prio}">${tag.prio === 1 ? "★" : tag.prio === 2 ? "◆" : "·"}</span> ${u.n}. ${u.title}</label>`;
        }).join("");
        const cnt = b.units.filter((u) => unitIn(Object.assign({}, p, lvState), b.id, u.n)).length;
        return html`<div class="lv-book" style="--c:${b.color}">
          <div class="lv-head"><b>${b.title}</b>
            <select data-lv="${b.id}">${raw(LV_LABEL.map((l, i) => `<option value="${i}" ${i === lv ? "selected" : ""}>${l}</option>`).join(""))}</select>
            <span class="muted small">${cnt}/${b.units.length} ${b.kind === "topics" ? "chuyên đề" : "unit"}</span>
            <button class="mini" data-show-units="${b.id}">Xem / chỉnh từng bài</button></div>
          <div class="lv-units hidden" id="lv-units-${b.id}">${raw(units)}</div></div>`;
      }).join("");
      levelBox.innerHTML = html`
        <h3>🎯 Trình độ & lọc bài</h3>
        <div class="grid2">
          <label>Điểm hiện tại
            <span class="row tight"><input type="number" id="lv-score" min="0" max="990" step="5" value="${lvState.score}" placeholder="vd: 300">
            <select id="lv-type"><option value="L" ${raw(lvState.scoreType === "L" ? "selected" : "")}>Listening (5–495)</option>
              <option value="T" ${raw(lvState.scoreType === "T" ? "selected" : "")}>Tổng 2 kỹ năng (10–990)</option></select></span></label>
          <label>Mục tiêu <input type="number" id="lv-target" min="0" max="990" step="5" value="${lvState.target}" placeholder="vd: 550"></label>
        </div>
        <p class="small">${raw(pl ? html`${pl.src === "ets-cat" ? "Đánh giá nhanh gần nhất" : args && args.fromPlacement === "ets" ? "Đề ETS gần nhất" : "Kiểm tra đầu vào gần nhất"}: <b>Listening ≈ ${pl.est}</b> (${new Date(pl.at).toLocaleDateString("vi-VN")}) <button class="mini" id="lv-use-pl">Dùng điểm này</button> · ` : "")}
          <a href="#/placement">${pl ? "Làm lại bài kiểm tra đầu vào" : "Chưa biết điểm? Làm bài kiểm tra đầu vào (~15 phút)"} ›</a></p>
        <label class="chk"><input type="checkbox" id="lv-filter" ${raw(lvState.filter ? "checked" : "")}> <b>Lọc bài theo trình độ</b> (bỏ chọn = học tất cả các bài của sách đã chọn)</label>
        ${raw(lvState.filter ? html`
          ${raw(pr ? html`<p class="lv-profile">Listening ≈ <b>${L}</b>${raw(Lt ? html` → mục tiêu <b>${Lt}</b> (cần +${Math.max(0, Lt - L)})` : "")} · cấu hình mặc định: <b>${pr.name}</b><br><span class="muted small">${pr.note}</span></p>`
            : `<p class="bad-text small">Nhập điểm hiện tại để app chọn cấu hình mặc định.</p>`)}
          <div class="lv-books">${raw(bookRows)}</div>
          <p class="muted small">★ cốt lõi TOEIC (số, giá, chỉ đường, công sở, du lịch, thông báo…) · ◆ hữu ích · · giao tiếp chung. Tích/bỏ từng bài để chỉnh tay.
            <button class="mini" id="lv-core">Rút gọn: chỉ bài cốt lõi</button> <button class="mini" id="lv-reset">↺ Về cấu hình mặc định</button></p>` : "")}`;
      $("#lv-score", levelBox).onchange = (e) => { lvState.score = e.target.value; if (lvState.score !== "") { lvState.filter = true; applyProfile(); } drawLevel(); };
      $("#lv-type", levelBox).onchange = (e) => { lvState.scoreType = e.target.value; applyProfile(); drawLevel(); };
      $("#lv-target", levelBox).onchange = (e) => { lvState.target = e.target.value; drawLevel(); };
      $("#lv-filter", levelBox).onchange = (e) => { lvState.filter = e.target.checked; if (lvState.filter && !Object.keys(lvState.lv).length) applyProfile(); $("#p-books-row", el).classList.toggle("hidden", lvState.filter); drawLevel(); };
      $("#lv-use-pl", levelBox)?.addEventListener("click", () => { lvState.score = pl.est; lvState.scoreType = "L"; lvState.filter = true; applyProfile(); drawLevel(); });
      $("#lv-core", levelBox)?.addEventListener("click", () => { for (const b of Content.books) if (b.kind !== "topics" && (lvState.lv[b.id] ?? 3) > 1) lvState.lv[b.id] = 1; lvState.unitOn = {}; drawLevel(); });
      $("#lv-reset", levelBox)?.addEventListener("click", () => { applyProfile(); drawLevel(); });
      $$("[data-lv]", levelBox).forEach((s) => (s.onchange = () => {
        lvState.lv[s.dataset.lv] = +s.value;
        Object.keys(lvState.unitOn).filter((k) => k.startsWith(s.dataset.lv + ":")).forEach((k) => delete lvState.unitOn[k]);
        drawLevel();
      }));
      $$("[data-show-units]", levelBox).forEach((b) => (b.onclick = (e) => { e.preventDefault(); $("#lv-units-" + b.dataset.showUnits, levelBox).classList.toggle("hidden"); }));
      $$("[data-unit]", levelBox).forEach((c) => (c.onchange = () => {
        const k = c.dataset.unit; delete lvState.unitOn[k];
        const [bid, n] = k.split(":");
        if (unitIn(Object.assign({}, p, lvState), bid, +n) !== c.checked) lvState.unitOn[k] = c.checked;
        const open = $$(".lv-units:not(.hidden)", levelBox).map((x) => x.id);
        drawLevel(); open.forEach((id) => $("#" + id, levelBox)?.classList.remove("hidden"));
      }));
    }
    drawLevel();
  };

  function drawPlan(box) {
    const P = st(), S = status(), p = P.params;
    const total = P.sessions.length, start = parseDate(p.start);
    const planDays = studyDays(start, p.days, total);
    const end = S.proj[S.proj.length - 1] || planDays[planDays.length - 1];
    const doneTasks = S.done.flat().filter(Boolean).length, allTasks = S.done.flat().length;
    const lag = S.lag;
    let examNote = "";
    if (p.exam) {
      const exam = parseDate(p.exam);
      const avail = studyDays(parseDate(U.today()), p.days, 5000).filter((d) => d < exam).length;
      const need = total - S.cur;
      examNote = avail >= need
        ? html`<p class="good-text">✓ Kịp ngày thi ${fmtD(exam)}: còn ${need} buổi, có ${avail} ngày học.</p>`
        : html`<p class="bad-text">⚠ Không kịp ngày thi ${fmtD(exam)}: còn ${need} buổi nhưng chỉ có ${avail} ngày học.
            Tăng lên khoảng <b>${Math.ceil((p.minutes - p.srsMin) * need / Math.max(1, avail)) + p.srsMin} phút/ngày</b>, thêm ngày học, hoặc bớt phần (shadowing/Expanding).</p>`;
    }
    const tasksOf = (i) => P.sessions[i].map((id) => P.tasks[id]).filter(Boolean);
    const weeks = [];
    P.sessions.forEach((s, i) => {
      const w = Math.floor((planDays[i] - start) / (7 * 864e5));
      (weeks[w] = weeks[w] || []).push(i);
    });
    box.innerHTML = html`
      <div class="card">
        <div class="today wide">
          <div class="stat"><b>${S.cur < total ? S.cur + 1 : total}/${total}</b><span>buổi hiện tại</span></div>
          <div class="stat"><b>${U.pct(doneTasks, allTasks)}%</b><span>${doneTasks}/${allTasks} việc xong</span></div>
          <div class="stat"><b>${Math.ceil(total / Math.max(1, p.days.length))}</b><span>tuần theo kế hoạch</span></div>
          <div class="stat"><b>${end ? pad(end.getDate()) + "/" + pad(end.getMonth() + 1) + "/" + end.getFullYear() : "—"}</b><span>dự kiến xong</span></div>
          <div class="stat"><b class="${lag > 0 ? "bad-text" : "good-text"}">${lag > 0 ? "chậm " + lag : lag < 0 ? "vượt " + -lag : "đúng"}</b><span>${lag ? "buổi so với kế hoạch" : "tiến độ"}</span></div>
        </div>
        ${raw(examNote)}
        <p class="muted small">Mỗi buổi khoảng ${p.minutes} phút: ${p.srsMin ? `ôn thẻ từ vựng ${p.srsMin} phút trước, rồi ` : ""}làm các việc bên dưới.
          Việc tự đánh dấu ✓ khi bạn làm (bài nghe ≥ 90% số câu, chép chính tả ≥ 80% số câu, shadowing ≥ 60% số câu); cũng có thể tích tay.
          Lỡ buổi nào thì lịch tự dời sang ngày học kế tiếp.</p>
      </div>
      ${raw(weeks.map((idx, w) => idx && html`<div class="card plan-week ${idx.includes(S.cur) ? "open" : ""}">
        <h3 class="pw-head">Tuần ${w + 1} <span class="muted small">${fmtD(planDays[idx[0]])} – ${fmtD(planDays[idx[idx.length - 1]])}
          · ${idx.filter((i) => S.done[i].every(Boolean)).length}/${idx.length} buổi xong</span></h3>
        <div class="pw-body">${raw(idx.map((i) => html`<div class="plan-day ${i === S.cur ? "cur" : ""} ${S.done[i].every(Boolean) ? "done" : ""}">
          <div class="pd-date">Buổi ${i + 1}<br><span class="muted small">${i >= S.cur && S.proj[i - S.cur] ? fmtD(S.proj[i - S.cur]) : fmtD(planDays[i])}</span></div>
          <div class="pd-tasks">${raw(tasksOf(i).map((t) => taskRow(t)).join(""))}</div></div>`).join(""))}</div></div>`).join(""))}`;
    bindTaskRows(box, () => drawPlan(box));
    $$(".pw-head", box).forEach((h) => (h.onclick = () => h.parentElement.classList.toggle("open")));
  }

  function taskRow(t) {
    const done = isDone(t), manual = st().manual[t.id];
    const icon = (t.book === "toeic" ? "📗" : "") + { lesson: "🎧", dict: "✍", shadow: "🗣" }[t.kind];
    return html`<div class="ptask ${done ? "done" : ""}">
      <input type="checkbox" data-task="${t.id}" ${raw(done ? "checked" : "")} title="Tự đánh dấu khi làm bài; bấm để đánh dấu tay">
      <a href="${t.href}">${icon} ${t.label}</a> <span class="muted small">~${t.est}′${manual != null ? " · đánh dấu tay" : ""}</span></div>`;
  }
  function bindTaskRows(root, redraw) {
    $$("input[data-task]", root).forEach((c) => (c.onchange = () => {
      const P = st(), t = P.tasks[c.dataset.task];
      P.manual[t.id] = c.checked;
      // việc Tactics: nếu tích tay trùng với trạng thái tự động thì bỏ ghi đè
      delete P.manual[t.id]; if (isDone(t) !== c.checked) P.manual[t.id] = c.checked;
      Store.save(); redraw();
    }));
  }

  // ---------- Thẻ "Hôm nay" trên trang chủ ----------
  const Plan = {
    homeCard() {
      const P = st();
      if (!P.sessions) return html`<a class="card action" href="#/plan"><h3>📅 Lộ trình học</h3><p>Chưa có lộ trình. Nhập số phút mỗi ngày, ngày thi… để tạo lịch học từng buổi.</p></a>`;
      const S = status();
      if (S.cur >= P.sessions.length) return html`<a class="card action" href="#/plan"><h3>🎉 Đã hoàn thành lộ trình!</h3><p>Tạo lộ trình mới để học tiếp.</p></a>`;
      const ts = P.sessions[S.cur].map((id) => P.tasks[id]).filter(Boolean);
      const lag = S.lag;
      return html`<div class="card plan-today"><h3>📅 Hôm nay · buổi ${S.cur + 1}/${P.sessions.length}
          <span class="muted small">${lag > 0 ? `· chậm ${lag} buổi` : lag < 0 ? `· vượt ${-lag} buổi` : "· đúng tiến độ"}</span></h3>
        ${raw(P.params.srsMin ? `<div class="ptask"><span>🧠</span> <a href="#/review">Ôn thẻ từ vựng đến hạn</a> <span class="muted small">~${P.params.srsMin}′</span></div>` : "")}
        <div id="today-tasks">${raw(ts.map((t) => taskRow(t)).join(""))}</div>
        <p class="small"><a href="#/plan">Xem cả lộ trình ›</a></p></div>`;
    },
    bindHome(root) { bindTaskRows(root, () => App.route()); },
    status, generate, PROFILES, profileFor, toL,
  };
  window.Plan = Plan;

  // Đường dẫn cũ #/toeic/:n → trang chuyên đề trong sách TOEIC
  Views.toeic = async ({ n }) => { location.replace(`#/book/toeic/unit/${n}`); };
})();
