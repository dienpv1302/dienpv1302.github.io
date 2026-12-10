// Tab "Luyện tập": kiểm tra đầu vào (ước lượng điểm), Sổ lỗi sai + ôn bài cũ (độ nhớ 7/30 ngày),
// Phản xạ Part 2 (nghe câu hỏi → chọn câu đáp), Thi thử tính giờ (nghe liên tục, không xem lời, không nghe lại).
(function () {
  const { html, raw, esc, $, $$ } = U;
  let RUN = 0; // mỗi lần mở trang tăng lên → vòng phát audio cũ tự dừng
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pctTxt = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");

  // ---------- Audio ----------
  function segOf(q) {
    const s = q._sec, sc = s.script || [];
    const it = sc.find((x) => String(x.item) === String(q.item));
    if (it && it.start != null && it.end > it.start) return { track: s.track, start: it.start, end: it.end, item: it };
    const first = sc.find((x) => x.start != null), last = [...sc].reverse().find((x) => x.end != null);
    return first && last ? { track: s.track, start: first.start, end: last.end, item: null } : null;
  }
  // Phát 1 đoạn và chờ phát xong (hoặc người dùng dừng / rời trang)
  async function playWait(track, start, end, label, token) {
    try { await Player.play(track, start, end, label); } catch { return; }
    while (token === RUN) {
      await sleep(150);
      if (Player.audio.paused) return;
    }
  }

  // ---------- Câu hỏi đơn lẻ ----------
  function qInput(q, name) {
    if (q.type === "text") return html`<input type="text" class="q-text" name="${name}" autocomplete="off" spellcheck="false">`;
    if (q.type === "multi") return html`<div class="opts">${q.opts.map((o, i) => raw(html`<label class="opt"><input type="checkbox" name="${name}" value="${i}"><span>${o}</span></label>`))}</div>`;
    const opts = q.type === "tf" ? ["True", "False"] : q.opts;
    return html`<div class="opts">${opts.map((o, i) => raw(html`<label class="opt"><input type="radio" name="${name}" value="${i}"><span>${q.type === "choice" && opts.length > 2 ? String.fromCharCode(65 + i) + ". " : ""}${o}</span></label>`))}</div>`;
  }
  function qBlock(q, name, withPrompt = true) {
    const img = q.img || q._task?.img;
    return html`<div class="q pq" data-q="${name}">
      ${raw(withPrompt && q._task?.prompt ? html`<div class="muted small">${q._task.prompt}</div>` : "")}
      <div class="q-label">${q.label}${raw(img ? html`<img class="q-img" src="${raw(U.encPath(img))}" alt="">` : "")}</div>
      <div class="q-input">${raw(qInput(q, name))}<div class="q-fb"></div></div></div>`;
  }
  function qGrade(q, row, show = true) {
    let good, shown;
    if (q.type === "text") { const v = $("input", row).value; good = U.matchAnswer(v, q.ans); shown = q.ans[0]; }
    else if (q.type === "multi") {
      const sel = $$("input:checked", row).map((x) => +x.value).sort().join(",");
      good = sel === q.ans.slice().sort().join(","); shown = q.ans.map((i) => q.opts[i]).join(", ");
      if (show) $$(".opt", row).forEach((l, i) => l.classList.toggle("right", q.ans.includes(i)));
    } else {
      const sel = $("input:checked", row), ans = q.type === "tf" ? (q.ans ? 0 : 1) : q.ans;
      good = !!sel && +sel.value === ans; shown = (q.type === "tf" ? ["True", "False"] : q.opts)[ans];
      if (show) $$(".opt", row).forEach((l, i) => l.classList.toggle("right", i === ans));
    }
    if (show) {
      row.classList.toggle("ok", good); row.classList.toggle("bad", !good);
      $(".q-fb", row).innerHTML = good ? "✓" : html`✗ <span class="muted">Đáp án: <b>${shown}</b></span>`;
    }
    return good;
  }
  const answered = (q, row) => q.type === "text" ? !!$("input", row).value.trim() : !!$("input:checked", row);
  const where = (q) => {
    const b = Content.book(q._book), k = String(q._key);
    return k[0] === "T" ? `${b.title} · Testing ${k.slice(1)}` : `${b.title} · ${Content.unitWord(q._book)} ${k}`;
  };
  const hrefOf = (book, key) => String(key)[0] === "T" ? `#/book/${book}/test/${String(key).slice(1)}` : `#/book/${book}/unit/${key}`;

  // =====================================================================
  // Trang tổng hợp
  // =====================================================================
  Views.practice = async (p, el) => {
    await Content.loadAll(); Insight.index();
    const pl = Store.data.placement.slice(-1)[0];
    const due = Insight.relistenDue().length, ret = Insight.retentionDue().length;
    const active = Object.values(Store.data.relisten).filter((m) => !m.done).length;
    const grad = Object.values(Store.data.relisten).filter((m) => m.done).length;
    const dr = Insight.sumDays(0, Date.now() + 864e5);
    const est = Insight.currentEstimate();
    const lastExam = (book, key) => Store.data.exams.filter((e) => e.book === book && String(e.key) === String(key)).slice(-1)[0];
    const examChips = Content.books.map((b) => {
      const list = b.kind === "topics" ? b.units.filter((u) => Content.hasContent(b.id, u.n)).map((u) => ["unit", u.n, "CĐ" + u.n])
        : b.tests.filter((t) => Content.hasTest(b.id, t.n)).map((t) => ["test", t.n, "T" + t.n]);
      if (!list.length) return "";
      return html`<div class="exam-row"><b style="color:${b.color}">${b.title}</b> ${raw(list.map(([kind, n, lab]) => {
        const e = lastExam(b.id, kind === "test" ? "T" + n : n);
        return html`<a class="chip ${e ? (e.ok / e.total >= 0.8 ? "good" : "") : ""}" href="#/exam/${b.id}/${kind}/${n}">${lab}${raw(e ? ` <b>${Math.round((e.ok / e.total) * 100)}%</b>` : "")}</a>`;
      }).join(""))}</div>`;
    }).join("");
    el.innerHTML = html`<h1>🎯 Luyện tập</h1>
      <section class="row2">
        <a class="card action" href="#/placement"><h3>📏 Kiểm tra đầu vào</h3>
          <p>${pl ? html`Lần gần nhất: Listening ≈ <b>${pl.est}</b> (${new Date(pl.at).toLocaleDateString("vi-VN")})` : "Chưa làm — 14 đoạn nghe, khoảng 15 phút"}</p>
          <p class="muted small">Ước lượng điểm TOEIC Listening và gợi ý cấu hình lộ trình theo trình độ.</p></a>
        <a class="card action" href="#/relisten"><h3>📒 Sổ lỗi sai & ôn bài cũ ${raw(due + ret ? `<span class="badge">${due + ret}</span>` : "")}</h3>
          <p>${due} câu đến hạn ôn · ${ret} bài cần kiểm tra lại độ nhớ</p>
          <p class="muted small">Đang theo dõi ${active} câu · đã thuộc ${grad} câu (ôn đúng 5 lần: 1-3-7-21-60 ngày).</p></a>
      </section>
      <section class="row2">
        <a class="card action" href="#/reflex"><h3>⚡ Phản xạ Part 2</h3>
          <p>Nghe 1 câu hỏi → chọn câu đáp đúng trong vài giây.</p>
          <p class="muted small">${dr.p2 ? `Đã làm ${dr.p2} câu · đúng ${pctTxt(dr.p2Ok, dr.p2)}` : "Chưa làm"}</p></a>
        <a class="card action" href="#/stats"><h3>📊 Báo cáo tuần</h3>
          <p>${est ? html`Listening ước lượng ≈ <b>${est.score}</b> <span class="muted small">(${est.src})</span>` : "Làm bài hoặc kiểm tra đầu vào để có ước lượng điểm."}</p>
          <p class="muted small">Điểm mạnh, điểm yếu theo dạng câu hỏi, loại lỗi chép chính tả, gợi ý tuần tới.</p></a>
      </section>
      ${raw(window.Ability ? `<a class="card action" href="#/ability"><h3>🧭 Luyện theo năng lực</h3><p class="muted small">Đánh giá nhanh 20 câu ETS thích ứng, bản đồ năng lực từng dạng câu, app tự chọn bài vừa sức.</p></a>` : "")}
      ${raw(window.Ets && Ets.IDX.tests.length ? (() => { const l = Ets.latestFull(); return html`<a class="card action" href="#/ets"><h3>🏆 Đề ETS 2023 · 2024 <span class="muted small">${Ets.IDX.tests.length} đề Listening${window.EtsR && EtsR.IDX ? ` + ${EtsR.IDX.length} đề Reading` : ""}</span></h3>
        <p>${l ? html`Điểm ETS gần nhất: <b>${l.scaled}</b> (${new Date(l.at).toLocaleDateString("vi-VN")})` : "Thi 1 đề full 45 phút để có điểm quy đổi và chẩn đoán điểm yếu."}</p>
        <p class="muted small">Thi thật · xem lại từng câu với lời thoại · luyện theo Part và theo dạng câu yếu · từ vựng ETS.</p></a>`; })() : "")}
      <a class="card action" href="#/guide"><h3>💡 Cách học 1 unit hiệu quả</h3><p class="muted small">Quy trình 8 bước và cách xử lý từng điểm yếu.</p></a>
      <div class="card"><h3>⏱ Thi thử tính giờ</h3>
        <p class="muted small">Audio phát liên tục như phòng thi, không xem lời thoại, không nghe lại; nộp bài khi hết giờ. Câu sai được đưa vào Sổ lỗi sai.</p>
        ${raw(examChips)}</div>`;
  };

  // =====================================================================
  // Kiểm tra đầu vào
  // =====================================================================
  const PLACE = [["basic", 4], ["developing", 4], ["expanding", 4], ["toeic", 2]];
  const LEVEL_NAME = { basic: "Basic", developing: "Developing", expanding: "Expanding", toeic: "TOEIC" };
  function clipsOf(book) {
    const b = Content.book(book); if (!b) return [];
    const units = b.kind === "topics" ? b.units.map((u) => Content.get(book, u.n)) : b.tests.map((t) => Content.getTest(book, t.n));
    const clips = [];
    for (const u of units.filter(Boolean)) for (const s of u.sections) {
      if (!s.track || !s.tasks || !s.script) continue;
      if (b.kind === "topics" && !/TOEIC Part/.test((s.skills || []).join(" "))) continue;
      const by = {};
      for (const t of s.tasks) for (const q of t.q) if (!q.example && (q.type === "choice" || q.type === "tf")) (by[q.item] = by[q.item] || []).push(q);
      for (const qs of Object.values(by)) { const sg = segOf(qs[0]); if (sg && sg.end - sg.start < 120) clips.push({ book, qs: qs.slice(0, 3), seg: sg }); }
    }
    return clips;
  }
  Views.placement = async (p, el) => {
    await Content.loadAll(); Insight.index();
    const token = ++RUN;
    const clips = PLACE.flatMap(([bk, k]) => U.shuffle(clipsOf(bk)).slice(0, k));
    const res = []; // {q, ok}
    let i = -1, left = 2;
    const intro = () => {
      el.innerHTML = html`<h1>📏 Kiểm tra đầu vào</h1>
        <div class="card"><p>${clips.length} đoạn nghe từ dễ đến khó (Basic → Developing → Expanding → TOEIC), ${clips.reduce((a, c) => a + c.qs.length, 0)} câu hỏi, khoảng 15 phút.</p>
        <ul class="small"><li>Mỗi đoạn được nghe tối đa <b>2 lần</b>. Đọc câu hỏi trước khi nghe.</li>
          <li>Không biết thì chọn đáp án bạn đoán — app đã tính xác suất đoán trúng.</li>
          <li>Kết quả là <b>ước lượng thô</b> điểm TOEIC Listening (không phải điểm ETS) để chọn cấu hình lộ trình.</li></ul>
        <button class="btn big" id="pl-go">Bắt đầu</button></div>`;
      $("#pl-go", el).onclick = () => next();
    };
    const next = () => {
      i++; left = 2;
      if (i >= clips.length) return finish();
      const c = clips[i];
      el.innerHTML = html`<h1>📏 Kiểm tra đầu vào <span class="muted small">đoạn ${i + 1}/${clips.length} · mức ${LEVEL_NAME[c.book]}</span></h1>
        <div class="progress"><span style="width:${(i / clips.length) * 100}%"></span></div>
        <div class="card">
          <button class="btn" id="pl-play">▶ Nghe <span id="pl-left"></span></button>
          ${raw(c.qs.map((q, k) => qBlock(q, "p" + k, k === 0 || q._task !== c.qs[k - 1]._task)).join(""))}
          <div class="task-foot"><button class="btn" id="pl-next">${i === clips.length - 1 ? "Xem kết quả" : "Tiếp ›"}</button></div></div>`;
      const upd = () => { $("#pl-left", el).textContent = `(còn ${left} lượt)`; $("#pl-play", el).disabled = left <= 0; };
      const play = () => { if (left <= 0) return; left--; upd(); playWait(c.seg.track, c.seg.start, c.seg.end, "Kiểm tra đầu vào", token); };
      $("#pl-play", el).onclick = play; upd(); play();
      $("#pl-next", el).onclick = () => {
        c.qs.forEach((q, k) => res.push({ q, ok: qGrade(q, $(`[data-q="p${k}"]`, el), false) }));
        Player.stop(); next();
      };
    };
    const finish = () => {
      const items = res.map((r) => Insight.itemFor(r.q, r.ok));
      const e = Insight.estimate(items);
      const acc = {}; res.forEach((r) => { const a = (acc[r.q._book] = acc[r.q._book] || [0, 0]); a[1]++; if (r.ok) a[0]++; });
      if (!e) { el.innerHTML = `<div class="card error">Không đủ câu để ước lượng.</div>`; return; }
      Store.data.placement.push({ at: Date.now(), est: e.score, n: items.length, acc });
      Store.save();
      const pr = Plan.profileFor(e.score);
      el.innerHTML = html`<h1>📏 Kết quả kiểm tra đầu vào</h1>
        <div class="card result-big"><div><b>${e.score}</b><span>TOEIC Listening ước lượng (5–495)</span></div>
          <div><b>${res.filter((r) => r.ok).length}/${res.length}</b><span>câu đúng</span></div>
          <div><b>${pr.name}</b><span>cấu hình gợi ý</span></div></div>
        <div class="card"><h3>Theo mức độ</h3>
          ${raw(PLACE.map(([bk]) => acc[bk] ? html`<div class="skill"><span>${LEVEL_NAME[bk]}</span>${raw(U.bar(acc[bk][0], acc[bk][1]))}<span class="muted small">${acc[bk][0]}/${acc[bk][1]}</span></div>` : "").join(""))}
          <p class="muted small">${pr.note}</p>
          <p class="muted small">Ước lượng thô từ ${res.length} câu (mô hình có tính xác suất đoán). Sai số có thể ±60 điểm; làm lại sau 4–6 tuần để theo dõi tiến bộ.</p>
          <div class="actions"><a class="btn" href="#/plan/placement">Tạo lộ trình theo kết quả này ›</a><a class="btn ghost" href="#/practice">Về Luyện tập</a></div></div>
        <div class="card"><h3>Đáp án</h3>${raw(res.map((r) => {
          const q = r.q, ans = q.type === "tf" ? (q.ans ? "True" : "False") : q.opts[q.ans];
          return html`<p class="small ${r.ok ? "good-text" : "bad-text"}">${r.ok ? "✓" : "✗"} <span class="muted">${where(q)}</span> · ${q.label} → <b>${ans}</b></p>`;
        }).join(""))}</div>`;
    };
    intro();
    return () => { RUN++; Player.stop(); };
  };

  // =====================================================================
  // Sổ lỗi sai + ôn bài cũ
  // =====================================================================
  Views.relisten = async (p, el) => {
    await Content.loadAll(); const idx = Insight.index();
    const token = ++RUN;
    const queue = [];
    for (const m of Insight.relistenDue().sort((a, b) => a.due - b.due).slice(0, 20)) {
      if (m.kind === "e" || m.kind === "ed" || m.kind === "er") { if (window.Ets) queue.push({ type: "ets", ref: m.ref, mistake: true }); continue; }
      if (m.kind === "q" && idx[m.ref]) queue.push({ type: "q", q: idx[m.ref], ref: m.ref, mistake: true });
      else if (m.kind === "d") { const ln = Insight.lineOf(m.ref); if (ln && ln.start != null) queue.push({ type: "d", ln, ref: m.ref, mistake: true }); }
      else if (m.kind === "q") Store.data.relisten[m.ref].done = Date.now(); // câu không còn trong nội dung
    }
    if (window.Ets) await Ets.loadRefs(queue.filter((x) => x.type === "ets").map((x) => x.ref));
    for (const r of Insight.retentionDue().slice(0, 3)) {
      const [bk, key] = r.k.split(":");
      const u = key[0] === "T" ? Content.getTest(bk, +key.slice(1)) : Content.get(bk, +key);
      if (!u) continue;
      const qs = U.shuffle(u._questions.filter((q) => !q.example && segOf(q))).slice(0, 4);
      const grp = { k: r.k, stage: r.stage, ok: 0, n: 0, total: qs.length };
      qs.forEach((q) => queue.push({ type: "q", q: idx[`${bk}:${key}:${q.id}`] || q, ref: `${bk}:${key}:${q.id}`, ret: grp }));
    }
    if (!queue.length) {
      const all = Object.values(Store.data.relisten), next = all.filter((m) => !m.done).sort((a, b) => a.due - b.due)[0];
      const rs = Insight.retentionStats();
      el.innerHTML = html`<h1>📒 Sổ lỗi sai & ôn bài cũ</h1><div class="card">
        <p>🎉 Không có câu nào đến hạn.</p>
        <p class="muted">Đang theo dõi ${all.filter((m) => !m.done).length} câu${raw(next ? ` · câu kế tiếp đến hạn ${new Date(next.due).toLocaleString("vi-VN")}` : "")} · đã thuộc ${all.filter((m) => m.done).length} câu.</p>
        <p class="muted small">Câu trả lời sai và câu chép chính tả dưới 70% được tự đưa vào sổ, ôn lại sau 1-3-7-21-60 ngày. Unit làm xong (≥ 90% câu) được kiểm tra lại độ nhớ sau 7 và 30 ngày.</p>
        ${raw(rs.r7.n ? html`<p>Độ nhớ sau 7 ngày: <b>${Math.round(rs.r7.avg * 100)}%</b> (lúc học ${Math.round(rs.r7.base * 100)}%)${raw(rs.r30.n ? html` · sau 30 ngày: <b>${Math.round(rs.r30.avg * 100)}%</b>` : "")}</p>` : "")}
        <a class="btn ghost" href="#/practice">‹ Luyện tập</a></div>`;
      return;
    }
    let i = -1, okN = 0;
    const next = () => {
      i++;
      if (i >= queue.length) {
        el.innerHTML = html`<h1>📒 Xong phiên ôn</h1><div class="card"><p>Đúng <b>${okN}/${queue.length}</b>.</p>
          <p class="muted small">Câu đúng được hẹn ôn lại xa hơn; câu sai quay lại sau nửa ngày.</p>
          <a class="btn" href="#/practice">Về Luyện tập</a> <a class="btn ghost" href="#/relisten">Ôn tiếp</a></div>`;
        return;
      }
      const it = queue[i];
      const head = html`<h1>📒 Sổ lỗi sai & ôn bài cũ <span class="muted small">${i + 1}/${queue.length}</span></h1>
        <div class="progress"><span style="width:${(i / queue.length) * 100}%"></span></div>`;
      if (it.type === "ets") {
        el.innerHTML = head + `<div id="r-ets"></div>`;
        const shown = Ets.relistenCard($("#r-ets", el), it, token, (ok) => { if (ok === null) return next(); if (ok) okN++; });
        if (!shown) { Store.data.relisten[it.ref].done = Date.now(); Store.save(); return next(); }
        return;
      }
      if (it.type === "q") {
        const q = it.q, sg = segOf(q);
        const book = it.ref.split(":")[0], key = it.ref.split(":")[1];
        el.innerHTML = head + html`<div class="card">
          <p class="muted small">${it.ret ? `Kiểm tra độ nhớ sau ${it.ret.stage === "r7" ? 7 : 30} ngày` : "Câu từng làm sai"} · <a href="${hrefOf(book, key)}">${where(Object.assign({ _book: book, _key: key }, q))}</a> · ${q._sec.title}</p>
          <button class="btn" id="r-play">▶ Nghe đoạn</button>
          ${raw(qBlock(q, "r0"))}
          <div id="r-script"></div>
          <div class="task-foot"><button class="btn" id="r-check">Kiểm tra</button></div></div>`;
        const play = () => sg && playWait(sg.track, sg.start, sg.end, "Ôn lỗi sai", token);
        $("#r-play", el).onclick = play; play();
        let done = false;
        $("#r-check", el).onclick = () => {
          if (done) return next();
          const row = $('[data-q="r0"]', el);
          if (!answered(q, row)) return U.toast("Chọn hoặc gõ đáp án trước");
          const good = qGrade(q, row); done = true; if (good) okN++;
          Store.recordQuiz(it.ref, good, { review: true });
          if (it.mistake) Store.reviewMistake(it.ref, good);
          if (it.ret) {
            const g = it.ret; g.n++; if (good) g.ok++;
            if (g.n === g.total) { const ud = Store.data.unitDone[g.k]; if (ud) ud[g.stage] = { at: Date.now(), ok: g.ok, n: g.n }; Store.save(); }
          }
          if (sg && sg.item) $("#r-script", el).innerHTML = html`<div class="script">${sg.item.lines.map((ln) => raw(html`<p class="line">${raw(ln.sp ? `<b>${esc(ln.sp)}:</b> ` : "")}${ln.text}${raw(ln.vi ? html`<span class="vi">${ln.vi}</span>` : "")}</p>`))}</div>`;
          $("#r-check", el).textContent = "Tiếp ›";
        };
      } else {
        const ln = it.ln; let plays = 0, done = false;
        el.innerHTML = head + html`<div class="card dict">
          <p class="muted small">Câu chép chính tả từng sai · ${ln._sec.title}</p>
          <div class="dict-play"><button class="btn big" id="r-play">▶ Nghe</button><button class="btn ghost" id="r-slow">🐢 0.75x</button></div>
          <textarea id="r-text" rows="2" placeholder="Gõ lại câu bạn nghe được rồi nhấn Enter…" spellcheck="false"></textarea>
          <div id="r-res" class="dict-result"></div>
          <div class="task-foot"><button class="btn" id="r-check">Kiểm tra</button></div></div>`;
        const play = (rate) => { plays++; playWait(ln._sec.track, ln.start, ln.end, "Ôn chép chính tả", token).then(() => {}); if (rate) setTimeout(() => (Player.audio.playbackRate = rate), 50); };
        $("#r-play", el).onclick = () => play(); $("#r-slow", el).onclick = () => play(0.75); play();
        const check = () => {
          if (done) return next();
          const typed = $("#r-text", el).value; if (!typed.trim()) return U.toast("Gõ câu bạn nghe được trước");
          const d = U.wordDiff(ln.text, typed); done = true;
          const good = d.score >= 0.8; if (good) okN++;
          Store.recordDict(it.ref, d.score, d.words.filter((w) => w.s === "miss").flatMap((w) => U.tokens(w.t)), { review: true, plays, cats: Insight.classifyDiff(d), tok: d.total });
          Store.reviewMistake(it.ref, good);
          $("#r-res", el).innerHTML = html`<div class="verdict ${good ? "good" : "low"}">${Math.round(d.score * 100)}% đúng</div>
            <p class="diff">${raw(d.words.map((w) => `<span class="w ${w.s}">${esc(w.t)}</span>`).join(" "))}</p>${raw(ln.vi ? html`<p class="muted small">🇻🇳 ${ln.vi}</p>` : "")}`;
          $("#r-check", el).textContent = "Tiếp ›";
        };
        $("#r-check", el).onclick = check;
        $("#r-text", el).onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); check(); } };
        setTimeout(() => $("#r-text", el)?.focus(), 50);
      }
    };
    next();
    return () => { RUN++; Player.stop(); };
  };

  // =====================================================================
  // Phản xạ Part 2: nghe câu hỏi → chọn câu đáp (A/B/C)
  // =====================================================================
  function p2Pool() {
    const pool = [];
    for (const b of Content.books) for (const u of [...b.units.map((x) => Content.get(b.id, x.n)), ...b.tests.map((t) => Content.getTest(b.id, t.n))]) {
      if (!u) continue;
      for (const s of u.sections) {
        if (!s.track || s.kind === "pron") continue;
        for (const it of s.script || []) for (let k = 0; k + 1 < it.lines.length; k++) {
          const a = it.lines[k], r = it.lines[k + 1];
          if (!/\?\s*$/.test(a.text) || !a.sp || !r.sp || a.sp === r.sp) continue;
          if (a.start == null || r.start == null || !(a.end > a.start) || !(r.end > r.start)) continue;
          const na = a.text.split(/\s+/).length, nr = r.text.split(/\s+/).length;
          if (na < 3 || na > 18 || nr < 2 || nr > 20) continue;
          pool.push({ book: b.id, unit: `${b.id}:${u.unit ?? "T" + u.test}`, q: a, r });
        }
      }
    }
    return pool;
  }
  Views.reflex = async (p, el) => {
    await Content.loadAll();
    const token = ++RUN;
    const pool = p2Pool();
    const S = (Store.data.reflexUI = Store.data.reflexUI || { book: "all", mode: "text", n: 10 });
    const setup = () => {
      const cnt = (bk) => pool.filter((x) => bk === "all" || x.book === bk).length;
      el.innerHTML = html`<h1>⚡ Phản xạ Part 2</h1>
        <div class="card form">
          <p>Giống TOEIC Part 2: nghe <b>1 câu hỏi</b>, chọn câu đáp phù hợp nhất trong 3 lựa chọn — phải trả lời trong vài giây.
            Câu hỏi và câu đáp lấy từ hội thoại thật của các sách (${pool.length} cặp).</p>
          <label>Nguồn <select id="x-book">${raw([["all", "Tất cả"], ...Content.books.map((b) => [b.id, b.title])].map(([v, l]) => `<option value="${v}" ${S.book === v ? "selected" : ""}>${esc(l)} (${cnt(v)})</option>`).join(""))}</select></label>
          <label>Cách hiện lựa chọn <select id="x-mode"><option value="text" ${raw(S.mode === "text" ? "selected" : "")}>Chữ (dễ hơn)</option>
            <option value="audio" ${raw(S.mode === "audio" ? "selected" : "")}>Nghe A/B/C bằng audio (giống đề thi)</option></select></label>
          <label>Số câu <input type="number" id="x-n" min="5" max="30" value="${S.n}"></label>
          <button class="btn big" id="x-go">Bắt đầu</button></div>`;
      $("#x-go", el).onclick = () => {
        S.book = $("#x-book", el).value; S.mode = $("#x-mode", el).value; S.n = Math.max(5, Math.min(30, +$("#x-n", el).value || 10)); Store.save();
        run();
      };
    };
    const run = () => {
      const src = pool.filter((x) => S.book === "all" || x.book === S.book);
      if (src.length < 4) return U.toast("Không đủ câu cho nguồn này");
      const qs = U.shuffle(src).slice(0, S.n);
      let i = -1, ok = 0;
      const next = async () => {
        i++;
        if (i >= qs.length) {
          el.innerHTML = html`<h1>⚡ Kết quả</h1><div class="card result-big"><div><b>${ok}/${qs.length}</b><span>câu đúng</span></div></div>
            <div class="card"><a class="btn" href="#/reflex">Làm lượt mới</a> <a class="btn ghost" href="#/practice">Về Luyện tập</a></div>`;
          return;
        }
        const x = qs[i];
        const others = U.shuffle(pool.filter((y) => y.unit !== x.unit && y.r.text !== x.r.text)).slice(0, 2);
        const opts = U.shuffle([{ ln: x.r, good: true }, ...others.map((o) => ({ ln: o.r, good: false }))]);
        el.innerHTML = html`<h1>⚡ Phản xạ Part 2 <span class="muted small">${i + 1}/${qs.length} · đúng ${ok}</span></h1>
          <div class="progress"><span style="width:${(i / qs.length) * 100}%"></span></div>
          <div class="card reflex">
            <p class="muted small" id="x-status">Nghe câu hỏi…</p>
            <div class="reflex-opts">${raw(opts.map((o, k) => html`<button class="btn ghost ropt" data-k="${k}" disabled><b>${String.fromCharCode(65 + k)}</b>
              <span class="rtext ${S.mode === "audio" ? "hidden" : ""}">${o.ln.text}</span></button>`).join(""))}</div>
            <div class="timer"><span id="x-timer"></span></div>
            <div id="x-fb"></div>
            <div class="task-foot"><button class="btn ghost" id="x-replay">▶ Nghe lại câu hỏi</button><button class="btn" id="x-next" disabled>Tiếp ›</button></div></div>`;
        let answeredK = null, timer = null;
        const finish = (k) => {
          if (answeredK != null) return; answeredK = k; clearInterval(timer); RUN === token && Player.stop();
          const good = k != null && opts[k].good; if (good) ok++;
          const d = Store.day(); d.p2 = (d.p2 || 0) + 1; if (good) d.p2Ok = (d.p2Ok || 0) + 1;
          Store.log("p2", x.q.id, good);
          $$(".ropt", el).forEach((b, j) => { b.disabled = true; b.classList.add(opts[j].good ? "right" : j === k ? "wrong" : "dim"); $(".rtext", b).classList.remove("hidden"); });
          $("#x-fb", el).innerHTML = html`<p class="${good ? "good-text" : "bad-text"}">${good ? "✓ Đúng" : k == null ? "⏰ Hết giờ" : "✗ Chưa đúng"}</p>
            <p><b>${x.q.sp}:</b> ${x.q.text}${raw(x.q.vi ? html` <span class="muted small">(${x.q.vi})</span>` : "")}<br><b>${x.r.sp}:</b> ${x.r.text}</p>`;
          $("#x-next", el).disabled = false; $("#x-next", el).focus();
        };
        $$(".ropt", el).forEach((b) => (b.onclick = () => finish(+b.dataset.k)));
        $("#x-next", el).onclick = () => next();
        $("#x-replay", el).onclick = () => playWait(x.q._sec.track, x.q.start, x.q.end, "Part 2", token);
        await playWait(x.q._sec.track, x.q.start, x.q.end, "Part 2 · câu hỏi", token);
        if (S.mode === "audio") for (let k = 0; k < opts.length && answeredK == null && token === RUN; k++) {
          $("#x-status", el).textContent = `Lựa chọn ${String.fromCharCode(65 + k)}…`;
          $$(".ropt", el)[k].classList.add("speaking");
          await sleep(400);
          await playWait(opts[k].ln._sec.track, opts[k].ln.start, opts[k].ln.end, "Part 2 · " + String.fromCharCode(65 + k), token);
          $$(".ropt", el)[k]?.classList.remove("speaking");
        }
        if (token !== RUN || answeredK != null) return;
        $$(".ropt", el).forEach((b) => (b.disabled = false));
        let left = S.mode === "audio" ? 6 : 8;
        $("#x-status", el).textContent = "Chọn câu đáp phù hợp nhất (phím A/B/C hoặc 1/2/3)";
        $("#x-timer", el).textContent = left + "s";
        timer = setInterval(() => { left--; if ($("#x-timer", el)) $("#x-timer", el).textContent = left + "s"; if (left <= 0) finish(null); }, 1000);
      };
      next();
    };
    const onKey = (e) => {
      if (!location.hash.startsWith("#/reflex") || e.target.matches("input, select, textarea")) return;
      const k = { a: 0, b: 1, c: 2, 1: 0, 2: 1, 3: 2 }[e.key.toLowerCase()];
      const btn = k != null ? $$(".ropt", el)[k] : null;
      if (btn && !btn.disabled) btn.click();
      else if (e.key === "Enter" && $("#x-next", el) && !$("#x-next", el).disabled) $("#x-next", el).click();
    };
    document.addEventListener("keydown", onKey);
    setup();
    return () => { RUN++; Player.stop(); document.removeEventListener("keydown", onKey); };
  };

  // =====================================================================
  // Thi thử tính giờ
  // =====================================================================
  Views.exam = async ({ book, kind, n }, el) => {
    n = +n;
    const token = ++RUN;
    const u = kind === "test" ? await Content.loadTest(book, n) : await Content.load(book, n);
    await Content.loadAll(); const idx = Insight.index();
    if (!u) throw new Error("Chưa có nội dung bài này");
    const key = kind === "test" ? "T" + n : n;
    const b = Content.book(book);
    const secs = u.sections.filter((s) => s.track && s.tasks && s.tasks.length && s.script && s.script.length &&
      (kind === "test" || /TOEIC Part/.test((s.skills || []).join(" "))));
    const qs = secs.flatMap((s) => s.tasks.flatMap((t) => t.q.filter((q) => !q.example))).map((q) => idx[`${book}:${key}:${q.id}`] || q);
    const segs = secs.map((s) => {
      const first = s.script.find((x) => x.start != null), last = [...s.script].reverse().find((x) => x.end != null);
      const dur = Content.track(s.track)?.dur || 0;
      return { s, start: first ? first.start : 0, end: Math.max(last ? last.end + 6 : 0, Math.min(dur, (last ? last.end : 0) + 25)) };
    });
    const total = Math.round(segs.reduce((a, x) => a + (x.end - x.start), 0) + 30);
    const title = kind === "test" ? `${b.title} · Testing ${n}` : `${b.title} · ${Content.unitWord(book)} ${n}`;
    const back = kind === "test" ? `#/book/${book}/test/${n}` : `#/book/${book}/unit/${n}`;
    el.innerHTML = html`<div class="crumbs"><a href="#/practice">Luyện tập</a> › Thi thử › ${title}</div>
      <h1>⏱ Thi thử: ${title}</h1>
      <div class="card"><p>${qs.length} câu · audio khoảng <b>${Math.ceil(total / 60)} phút</b>, phát liên tục ${secs.length} phần.</p>
        <ul class="small"><li>Đọc trước câu hỏi trong lúc chờ. Không xem lời thoại, không nghe lại, không tua.</li>
          <li>Hết audio có thêm 30 giây rồi tự nộp bài. Có thể nộp sớm.</li>
          <li>Câu sai được đưa vào Sổ lỗi sai; kết quả tính vào thống kê.</li></ul>
        <button class="btn big" id="e-go">Bắt đầu thi</button> <a class="btn ghost" href="${back}">Quay lại bài</a></div>`;
    let t0 = 0, tick = null, submitted = false;
    const submit = () => {
      if (submitted) return; submitted = true; RUN++; clearInterval(tick); Player.stop(); document.body.classList.remove("exam-mode");
      let ok = 0;
      const items = [];
      qs.forEach((q, k) => { const good = qGrade(q, $(`[data-q="e${k}"]`, el)); if (good) ok++; Store.recordQuiz(`${book}:${key}:${q.id}`, good); items.push(Insight.itemFor(q, good)); });
      const sec = Math.round((Date.now() - t0) / 1000);
      Store.data.exams.push({ book, key, at: Date.now(), ok, total: qs.length, sec });
      Insight.markUnitDone(book, key); Store.save();
      const types = Insight.byType(items);
      $("#e-top", el).innerHTML = html`<div class="card result-big"><div><b>${ok}/${qs.length}</b><span>câu đúng (${pctTxt(ok, qs.length)})</span></div>
        <div><b>${U.fmtTime(sec)}</b><span>thời gian làm</span></div></div>
        <div class="card"><h3>Theo dạng câu hỏi</h3>${raw(Object.entries(types).map(([k, v]) => html`<div class="skill"><span>${Insight.QTYPE[k]}</span>${raw(U.bar(v.ok, v.n))}<span class="muted small">${v.ok}/${v.n}</span></div>`).join(""))}
          <div class="actions"><a class="btn" href="${back}">Xem lời thoại & nghe lại ở bài học</a><a class="btn ghost" href="#/exam/${book}/${kind}/${n}">Thi lại</a><a class="btn ghost" href="#/practice">Luyện tập</a></div></div>`;
      $("#e-submit", el)?.remove();
      window.scrollTo(0, 0);
    };
    $("#e-go", el).onclick = async () => {
      document.body.classList.add("exam-mode");
      el.innerHTML = html`<div id="e-top"></div>
        <div class="exam-bar card"><b>⏱ <span id="e-clock">0:00</span></b> / ${U.fmtTime(total)} · <span id="e-status">Đang phát phần 1/${secs.length}</span>
          <button class="btn" id="e-submit">Nộp bài</button></div>
        ${raw(secs.map((s, si) => html`<section class="card section"><h2>${s.title}</h2>
          ${raw(s.img ? html`<img class="sec-img" src="${raw(U.encPath(s.img))}" alt="">` : "")}
          ${raw(qs.map((q, k) => (q._sec === s ? qBlock(q, "e" + k, k === 0 || qs[k - 1]._task !== q._task) : "")).join(""))}</section>`).join(""))}`;
      t0 = Date.now();
      tick = setInterval(() => { const c = $("#e-clock", el); if (c) c.textContent = U.fmtTime((Date.now() - t0) / 1000); }, 500);
      $("#e-submit", el).onclick = () => { if (!Player.audio.paused && !confirm("Audio vẫn đang phát. Nộp bài ngay?")) return; submit(); };
      for (let i = 0; i < segs.length && token === RUN && !submitted; i++) {
        $("#e-status", el) && ($("#e-status", el).textContent = `Đang phát phần ${i + 1}/${segs.length}: ${segs[i].s.title}`);
        await playWait(segs[i].s.track, segs[i].start, segs[i].end, "Thi thử · " + segs[i].s.title, token);
        if (Player.audio.paused && Player.audio.currentTime < segs[i].end - 0.5 && !submitted && token === RUN) {
          // người dùng bấm tạm dừng ở thanh phát → chờ phát tiếp
          while (token === RUN && !submitted && Player.audio.paused && Player.audio.currentTime < segs[i].end - 0.5) await sleep(300);
          while (token === RUN && !submitted && !Player.audio.paused) await sleep(300);
        }
      }
      if (submitted || token !== RUN) return;
      let left = 30;
      const cd = setInterval(() => {
        if (submitted || token !== RUN) return clearInterval(cd);
        $("#e-status", el) && ($("#e-status", el).textContent = `Hết audio — tự nộp sau ${left}s`);
        if (--left < 0) { clearInterval(cd); submit(); }
      }, 1000);
    };
    return () => { RUN++; clearInterval(tick); Player.stop(); document.body.classList.remove("exam-mode"); };
  };
})();
