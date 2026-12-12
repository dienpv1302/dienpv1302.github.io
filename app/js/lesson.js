// Trang Unit: 4 tab — Bài nghe (làm bài theo sách), Chép chính tả, Shadowing (shadow.js), Từ vựng.
(function () {
  const { html, raw, esc, $, $$ } = U;
  const KIND_ICON = { prep: "📝", listening: "🎧", pron: "🗣", dictation: "✍", test: "📋" };
  let CUR = null; // dữ liệu unit/test đang mở (cho nút ▶ dùng chung)

  const playLine = (ln, rate) => Player.play(ln._sec.track, ln.start, ln.end,
    `${ln._sec.title} · ${ln._item.item ? "#" + ln._item.item + " · " : ""}${ln.sp ? ln.sp + ": " : ""}${ln.text.slice(0, 50)}`)
    .then(() => { if (rate) Player.audio.playbackRate = rate; }).catch(() => {});
  const playItem = (sec, it) => Player.play(sec.track, it.start, it.end, `${sec.title} · #${it.item}`).catch(() => {});
  U.playLine = playLine;
  U.playItem = playItem;

  Views.unit = async ({ book, n, tab }, el) => {
    n = +n; tab = tab || "lesson";
    const b = Content.book(book);
    if (!b) throw new Error("Không có sách " + book);
    const meta = b.units[n - 1];
    if (!meta) throw new Error(`Không có ${Content.unitWord(book)} ${n}`);
    Store.data.lastUnit = { book, n }; Store.save();
    const u = await Content.load(book, n);
    const W = Content.unitWord(book);
    const tabs = [["lesson", "🎧 Bài nghe"], ["dict", "✍ Chép chính tả"], ["shadow", "🗣 Shadowing"], ["vocab", "🧠 Từ vựng"]];
    el.innerHTML = html`
      <div class="crumbs"><a href="#/books">Sách</a> › <a href="#/book/${book}">${b.title}</a> › ${W} ${n}</div>
      <header class="page-head" style="--c:${b.color}">
        <div><h1>${meta.title} ${raw(U.unitCefr(book, n))}</h1><div class="muted">${meta.topic}${raw(U.unitLevel(book, n) ? ` · nói ${U.unitLevel(book, n).wpm} từ/phút` : "")}</div></div>
        <div class="actions">
          ${raw(n > 1 ? html`<a class="btn ghost" href="#/book/${book}/unit/${n - 1}${tab !== "lesson" ? "/" + tab : ""}">‹ ${W} ${n - 1}</a>` : "")}
          <a class="btn ghost" href="#/guide/${book}/${n}" title="Các bước học unit này hiệu quả">💡 Cách học</a>
          ${raw(u && b.kind === "topics" ? html`<a class="btn ghost" href="#/exam/${book}/unit/${n}" title="Làm Practice 1–3 liên tục, không xem lời, không nghe lại">⏱ Thi thử</a>` : "")}
          ${raw((window.TFL_SECRETS || {})[n] && b.kind === "topics" ? html`<a class="btn ghost" href="#/book/${book}/secret/${n}" title="Chương “bí mật trí nhớ” (đọc thêm)">💡 Bí mật thứ ${n}</a>` : "")}
          ${raw(n < b.units.length ? html`<a class="btn ghost" href="#/book/${book}/unit/${n + 1}${tab !== "lesson" ? "/" + tab : ""}">${W} ${n + 1} ›</a>` : "")}
        </div>
      </header>
      ${raw(u ? html`<nav class="tabs">${tabs.map(([k, l]) => raw(html`<a class="${k === tab ? "active" : ""}" href="#/book/${book}/unit/${n}/${k}">${l}</a>`))}</nav>` : "")}
      <div id="unit-body"></div>`;
    const body = $("#unit-body", el);
    if (!u) {
      body.innerHTML = html`<div class="card"><p class="muted">${W} này chưa được soạn bài tập. Bạn vẫn nghe được audio bên dưới.</p>
        ${raw(U.trackList(meta.tracks))}</div>`;
      U.bindTracks(body);
      return;
    }
    if (tab === "dict") return renderDict(u, body, book, n);
    if (tab === "vocab") return renderVocab(u, body, book, n);
    if (tab === "shadow") { CUR = u; return Shadow.render(u, body, book, n, { playLine }); }
    return renderLesson(u, body, book, n);
  };

  Views.test = async ({ book, n, tab }, el) => {
    n = +n; tab = tab || "lesson";
    const b = Content.book(book);
    if (!b) throw new Error("Không có sách " + book);
    const t = b.tests[n - 1];
    if (!t) throw new Error("Không có bài Testing " + n);
    const u = await Content.loadTest(book, n);
    const key = "T" + n;
    el.innerHTML = html`
      <div class="crumbs"><a href="#/books">Sách</a> › <a href="#/book/${book}">${b.title}</a> › Testing ${t.units.join("–")}</div>
      <header class="page-head" style="--c:${b.color}">
        <div><div class="muted small">${b.title} · Tactics for Testing</div><h1>Units ${t.units[0]}–${t.units[1]} ${raw(U.unitCefr(book, "T" + n))}</h1>
          ${raw(u && u.focus ? html`<div class="muted">Testing focus: ${u.focus}</div>` : "")}</div>
        <div class="actions">${raw(u ? html`<a class="btn" href="#/exam/${book}/test/${n}" title="Nghe liên tục như phòng thi, không xem lời, không nghe lại">⏱ Thi thử tính giờ</a>` : "")}</div>
      </header>
      ${raw(u ? html`<nav class="tabs">${[["lesson", "📋 Bài thi"], ["dict", "✍ Chép chính tả"], ["shadow", "🗣 Shadowing"]].map(([k, l]) => raw(html`<a class="${k === tab ? "active" : ""}" href="#/book/${book}/test/${n}/${k}">${l}</a>`))}</nav>` : "")}
      <div id="unit-body"></div>`;
    const body = $("#unit-body", el);
    if (!u) {
      body.innerHTML = html`<div class="card"><p class="muted">Bài Testing này chưa được soạn câu hỏi. Bạn vẫn nghe được audio.</p>${raw(U.trackList(t.tracks))}</div>`;
      U.bindTracks(body);
      return;
    }
    if (u.tip) body.insertAdjacentHTML("beforebegin", html`<p class="tip">💡 ${u.tip}</p>`);
    if (tab === "shadow") { CUR = u; return Shadow.render(u, body, book, key, { playLine }); }
    return tab === "dict" ? renderDict(u, body, book, key) : renderLesson(u, body, book, key);
  };

  // =====================================================================
  // Tab 1: Bài nghe
  // =====================================================================
  function renderLesson(u, body, book, n) {
    CUR = u;
    const plays = {}; // số lần phát audio theo phần (trước khi bấm Kiểm tra) — đo "số lần nghe lại"
    const onPlay = () => { const c = Player.current; if (!c) return; for (const s of u.sections) if (s.track === c.trackId) { plays[s.id] = (plays[s.id] || 0) + 1; glStep(s.id, 1); } };
    // 🧭 Vòng nghe có hướng dẫn: 1 nghe không chữ → 2 trả lời & kiểm tra → 3 nghe chậm đoạn sai → 4 đọc lời thoại + dịch → 5 nghe lại không chữ
    const gl = {};
    const G = (sid) => (gl[sid] = gl[sid] || { step: 1, wrong: [], k: 0 });
    const glPaint = (sid) => {
      const box = $(`[data-gl="${sid}"]`, body); if (!box) return;
      const g = G(sid);
      $$("li[data-st]", box).forEach((li) => { const st = +li.dataset.st; li.classList.toggle("done", st < g.step); li.classList.toggle("now", st === g.step); });
      const now = $(".gl-now", box);
      const N = g.wrong.length;
      now.innerHTML = [null,
        "👉 Bấm <b>▶ Nghe cả bài</b> và nghe hết một lượt — <b>chưa mở lời thoại</b>. Nghe để hiểu ý chính: ai nói, ở đâu, chuyện gì.",
        "👉 Trả lời các câu rồi bấm <b>Kiểm tra</b>. Câu nào sai, chọn <b>Vì sao sai?</b> ngay dưới câu đó.",
        `👉 <button class="btn small-btn" data-gl-slow>🐢 Nghe chậm đoạn có câu sai (${Math.min(g.k + 1, N)}/${N})</button> <span class="muted">0.8x, chú ý đúng chỗ có đáp án. Vẫn chưa nghe ra? Chép câu đó ở tab ✍ Chép chính tả.</span>`,
        `👉 <button class="btn small-btn" data-gl-read>📜 Mở lời thoại + bản dịch</button> <span class="muted">Đọc, tìm câu chứa đáp án và chỗ mình không nghe ra / từ mới.</span>`,
        `👉 <button class="btn small-btn" data-gl-final>🎧 Nghe lại cả bài (ẩn chữ)</button> <span class="muted">Lần này em sẽ nghe ra nhiều hơn lần đầu.</span>`,
        `✅ <b>Xong vòng nghe!</b> <span class="muted">${g.allOk ? "Đúng hết ngay lần đầu — rất tốt." : "Ngày mai làm lại câu sai trong Sổ lỗi sai để nhớ lâu."}</span>`][g.step] || "";
      const slow = $("[data-gl-slow]", box), read = $("[data-gl-read]", box), fin = $("[data-gl-final]", box);
      if (slow) slow.onclick = () => {
        const s = u._sections[sid], item = g.wrong[g.k];
        const it = item != null && s.script.find((x) => String(x.item) === String(item));
        const p = it ? Player.play(s.track, it.start, it.end, `${s.title} · #${it.item} · chậm`) : Player.play(s.track, s.script[0].start || 0, null, `${s.title} · chậm`);
        p.then(() => { Player.audio.playbackRate = 0.8; }).catch(() => {});
        g.k++; if (g.k >= N) g.step = 4;
        glPaint(sid);
      };
      if (read) read.onclick = () => {
        const sc = $(`#script-${sid}`, body); if (sc) { sc.classList.toggle("hidden", false); sc.scrollIntoView({ behavior: "smooth", block: "start" }); }
        const tb = $(`[data-toggle-script="${sid}"]`, body); if (tb) tb.textContent = "📝 Ẩn lời thoại";
        if (Store.settings.showVi === false && hasVi(u._sections[sid])) U.toast("Bản dịch đang ẩn — bấm 🇻🇳 Hiện bản dịch nếu cần.");
        g.step = 5; glPaint(sid);
      };
      if (fin) fin.onclick = () => {
        const s = u._sections[sid], sc = $(`#script-${sid}`, body);
        if (sc) sc.classList.toggle("hidden", true);
        const tb = $(`[data-toggle-script="${sid}"]`, body); if (tb) tb.textContent = "📝 Hiện lời thoại";
        Player.play(s.track, s.script[0].start != null ? s.script[0].start : 0, null, `${s.title} · nghe lại`).catch(() => {});
        const done = () => { Player.audio.removeEventListener("pause", done); g.step = 6; Store.recordLoop(`${book}:${n}:${sid}`); glPaint(sid); };
        setTimeout(() => Player.audio.addEventListener("pause", done), 300);
        fin.disabled = true; fin.textContent = "🎧 Đang nghe lại…";
      };
    };
    const glStep = (sid, from) => { const g = G(sid); if (g.step === from) { g.step = from + 1; glPaint(sid); } };
    const glChecked = (sid, wrong) => {
      const g = G(sid); if (g.step > 2) return;
      g.wrong = [...new Set(wrong.map((q) => (q.item != null ? q.item : null)))];
      g.allOk = !wrong.length; g.k = 0;
      g.step = wrong.length ? 3 : 4; glPaint(sid);
    };
    Player.audio.addEventListener("play", onPlay);
    body.innerHTML = u.sections.map((s) => html`
      <section class="card section" id="sec-${s.id}">
        <div class="sec-head">
          <h2>${KIND_ICON[s.kind] || ""} ${s.title}</h2>
          ${raw((s.skills || []).map((k) => html`<span class="tag">${k}</span>`).join(""))}
          ${raw(s.track ? html`<span class="muted small">CD${Content.track(s.track).cd}-${Content.track(s.track).track}</span>` : "")}
        </div>
        ${raw(s.intro ? html`<p class="intro">${s.intro}</p>` : "")}
        ${raw(s.tip ? html`<p class="tip">💡 ${s.tip}</p>` : "")}
        ${raw(s.img ? html`<img class="sec-img" src="${raw(U.encPath(s.img))}" alt="">` : "")}
        ${raw(s.track ? html`<div class="sec-actions">
          <button class="btn" data-play-all="${s.id}">▶ Nghe cả bài</button>
          <button class="btn ghost" data-toggle-script="${s.id}">📝 ${s.kind === "pron" && !s.tasks.length ? "Ẩn" : "Hiện"} lời thoại</button>
          ${raw(hasVi(s) ? `<button class="btn ghost" data-toggle-vi>🇻🇳 ${Store.settings.showVi === false ? "Hiện" : "Ẩn"} bản dịch</button>` : "")}
        </div>` : "")}
        ${raw(loopable(s) ? loopHtml(s) : "")}
        ${raw(s.kind === "pron" && !s.tasks.length ? repeatGrid(s) : "")}
        ${raw(s.kind === "dictation" ? clozeTask(s, book, n) : "")}
        ${raw((s.tasks || []).map((t) => taskHtml(s, t, book, n)).join(""))}
        ${raw(s.script ? scriptHtml(s, s.kind === "pron" && !s.tasks.length ? false : true) : "")}
        ${raw(s.game && s.game.length ? gameHtml(s, book, n) : "")}
      </section>`).join("");
    body.classList.toggle("hide-vi", Store.settings.showVi === false);
    $$("[data-gl]", body).forEach((x) => glPaint(x.dataset.gl));
    $$(".gl-off", body).forEach((b) => (b.onclick = () => { Store.setSetting("gloop", false); $$("[data-gl]", body).forEach((x) => (x.style.display = "none")); U.toast("Đã ẩn 🧭 Vòng nghe — bật lại trong Cài đặt."); }));

    $$("[data-play-all]", body).forEach((btn) => (btn.onclick = () => {
      const s = u._sections[btn.dataset.playAll];
      const first = s.script[0];
      Player.play(s.track, first.start != null ? first.start : 0, null, `${s.title} · cả bài`).catch(() => {});
    }));
    $$("[data-toggle-script]", body).forEach((btn) => (btn.onclick = () => {
      const sc = $(`#script-${btn.dataset.toggleScript}`, body);
      sc.classList.toggle("hidden");
      btn.textContent = sc.classList.contains("hidden") ? "📝 Hiện lời thoại" : "📝 Ẩn lời thoại";
    }));
    $$("[data-play-item]", body).forEach((btn) => (btn.onclick = () => {
      const [sid, item] = btn.dataset.playItem.split("|");
      const s = u._sections[sid];
      playItem(s, s.script.find((it) => String(it.item) === item));
    }));
    $$("[data-line]", body).forEach((p) => (p.onclick = () => playLine(u._lines[p.dataset.line])));
    $$("[data-check-task]", body).forEach((btn) => (btn.onclick = () => { const box = btn.closest(".task"); const wrong = checkTask(box, u, book, n, plays[box.dataset.sec] || 0); plays[box.dataset.sec] = 0; if (wrong) glChecked(box.dataset.sec, wrong); }));
    $$("[data-reset-task]", body).forEach((btn) => (btn.onclick = () => resetTask(btn.closest(".task"))));
    $$("[data-check-cloze]", body).forEach((btn) => (btn.onclick = () => checkCloze(btn.closest(".cloze-task"), u, book, n)));
    $$("[data-check-game]", body).forEach((btn) => (btn.onclick = () => checkGame(btn.closest(".game-task"), u, book, n)));
    $$("[data-reset-game]", body).forEach((btn) => (btn.onclick = () => resetGame(btn.closest(".game-task"))));
    $$("[data-toggle-vi]", body).forEach((btn) => (btn.onclick = () => {
      Store.setSetting("showVi", Store.settings.showVi === false);
      body.classList.toggle("hide-vi", Store.settings.showVi === false);
      $$("[data-toggle-vi]", body).forEach((b) => (b.textContent = `🇻🇳 ${Store.settings.showVi === false ? "Hiện" : "Ẩn"} bản dịch`));
    }));
    $$(".task input[type=text], .cloze-task input, .game-task input", body).forEach((inp) => inp.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const box = inp.closest(".task, .cloze-task, .game-task");
      const all = $$("input[type=text], input.blank", box).filter((x) => !x.disabled);
      const i = all.indexOf(inp);
      if (i < all.length - 1) all[i + 1].focus(); else $("[data-check-task], [data-check-cloze], [data-check-game]", box).click();
    }));

    // Tô sáng câu đang phát trong lời thoại
    const off = Player.onChange(() => {
      const cur = Player.current; if (!cur) return;
      const t = Player.audio.currentTime;
      $$(".line.playing", body).forEach((x) => x.classList.remove("playing"));
      for (const s of u.sections) {
        if (s.track !== cur.trackId) continue;
        for (const it of s.script || []) for (const ln of it.lines)
          if (t >= ln.start && t < ln.end) $(`[data-line="${ln.id}"]`, body)?.classList.add("playing");
      }
    });
    return () => { off(); Player.audio.removeEventListener("play", onPlay); };
  }

  function scriptHtml(s, hidden) {
    return html`<div class="script ${hidden ? "hidden" : ""}" id="script-${s.id}">
      ${s.script.map((it) => raw(html`<div class="item">
        <button class="item-play" data-play-item="${s.id}|${it.item}" title="Nghe đoạn ${it.item}">▶ ${it.item}</button>
        <div>${it.lines.map((ln) => raw(html`<p class="line" data-line="${ln.id}" title="Bấm để nghe câu này">${raw(ln.sp ? `<b>${esc(ln.sp)}:</b> ` : "")}${ln.text}${raw(ln.vi ? html`<span class="vi">${ln.vi}</span>` : "")}</p>`))}</div>
      </div>`))}</div>`;
  }

  function repeatGrid(s) {
    return html`<div class="repeat-grid">${s.script.map((it) => raw(html`
      <button class="repeat" data-play-item="${s.id}|${it.item}"><span class="muted">${it.item}.</span> ${it.lines.map((l) => l.text).join(" ")}</button>`))}</div>
      <p class="muted small">Bấm từng mục để nghe rồi nhắc lại to, rõ.</p>`;
  }

  // ----- câu hỏi -----
  function taskHtml(s, t, book, n) {
    const prev = t.q.filter((q) => !q.example).map((q) => Store.data.quiz[`${book}:${n}:${q.id}`]);
    const tried = prev.filter(Boolean).length, okN = prev.filter((r) => r && r.ok).length;
    let lastItem = null;
    const rows = t.q.map((q) => {
      const showItem = q.item != null && q.item !== lastItem && s.track;
      lastItem = q.item;
      const name = `q-${q.id}`;
      let input;
      if (q.type === "text") {
        input = html`<input type="text" name="${name}" autocomplete="off" spellcheck="false" ${q.example ? raw(`value="${esc(q.ans[0])}" disabled`) : ""}>`;
      } else if (q.type === "multi") {
        input = html`<div class="opts">${q.opts.map((o, i) => raw(html`<label class="opt"><input type="checkbox" name="${name}" value="${i}"
          ${q.example && q.ans.includes(i) ? "checked" : ""} ${q.example ? "disabled" : ""}><span>${o}</span></label>`))}</div>`;
      } else {
        const opts = q.type === "tf" ? ["True", "False"] : q.opts;
        const ans = q.type === "tf" ? (q.ans ? 0 : 1) : q.ans;
        input = html`<div class="opts">${opts.map((o, i) => raw(html`<label class="opt"><input type="radio" name="${name}" value="${i}"
          ${q.example && i === ans ? "checked" : ""} ${q.example ? "disabled" : ""}><span>${q.type === "choice" && opts.length > 2 ? String.fromCharCode(97 + i) + ". " : ""}${o}</span></label>`))}</div>`;
      }
      return html`<div class="q ${q.example ? "example" : ""}" data-q="${q.id}">
        <div class="q-item">${raw(showItem ? html`<button class="item-play small" data-play-item="${s.id}|${q.item}" title="Nghe đoạn ${q.item}">▶ ${q.item}</button>` : "")}</div>
        <div class="q-label">${q.label}${raw(q.example ? ` <span class="tag">ví dụ</span>` : "")}${raw(q.img ? html`<img class="q-img" src="${raw(U.encPath(q.img))}" alt="">` : "")}</div>
        <div class="q-input">${raw(input)}<div class="q-fb"></div></div>
      </div>`;
    }).join("");
    return html`<div class="task" data-sec="${s.id}" data-task="${t.id}">
      <h3>${t.title} <span class="muted small">${t.prompt}</span></h3>
      ${raw(t.img ? html`<img class="task-img" src="${raw(U.encPath(t.img))}" alt="">` : "")}
      ${raw(rows)}
      <div class="task-foot"><button class="btn" data-check-task>Kiểm tra</button><button class="btn ghost" data-reset-task>Làm lại</button>
        <span class="score">${tried ? `Lần trước: ${okN}/${prev.length} đúng` : ""}</span></div>
    </div>`;
  }

  function checkTask(box, u, book, n, plays = 0) {
    const s = u._sections[box.dataset.sec], t = s.tasks.find((x) => x.id === box.dataset.task);
    // còn câu bỏ trống: nhắc 1 lần, bấm Kiểm tra lần nữa thì chấm luôn (câu trống tính sai)
    const blank = t.q.filter((q) => !q.example).filter((q) => { const row = $(`[data-q="${q.id}"]`, box); return q.type === "text" ? !$("input", row).value.trim() : !$("input:checked", row); }).length;
    if (blank && box.dataset.warned !== "1") { box.dataset.warned = "1"; return U.toast(`Còn ${blank} câu chưa trả lời — bấm Kiểm tra lần nữa để chấm luôn (câu trống tính là sai).`, 4000); }
    box.dataset.warned = "";
    let ok = 0, total = 0; const wrong = [];
    for (const q of t.q) {
      if (q.example) continue;
      total++;
      const row = $(`[data-q="${q.id}"]`, box), fb = $(".q-fb", row);
      let good, shown;
      if (q.type === "text") {
        const v = $("input", row).value;
        good = U.matchAnswer(v, q.ans); shown = q.ans[0];
      } else if (q.type === "multi") {
        const sel = $$("input:checked", row).map((x) => +x.value).sort().join(",");
        good = sel === q.ans.slice().sort().join(",");
        shown = q.ans.map((i) => q.opts[i]).join(", ");
        $$(".opt", row).forEach((l, i) => l.classList.toggle("right", q.ans.includes(i)));
      } else {
        const sel = $("input:checked", row);
        const ans = q.type === "tf" ? (q.ans ? 0 : 1) : q.ans;
        good = sel && +sel.value === ans;
        shown = (q.type === "tf" ? ["True", "False"] : q.opts)[ans];
        $$(".opt", row).forEach((l, i) => l.classList.toggle("right", i === ans));
      }
      row.classList.toggle("ok", !!good); row.classList.toggle("bad", !good);
      fb.innerHTML = (good ? "✓" : html`✗ <span class="muted">Đáp án: <b>${shown}</b></span>`)
        + (q.note ? html`<div class="muted small">ℹ ${q.note}</div>` : "")
        + (good || !s.track ? "" : U.whyHtml(`${book}:${n}:${q.id}`));
      if (good) ok++; else wrong.push(q);
      Store.recordQuiz(`${book}:${n}:${q.id}`, !!good, { plays });
    }
    Insight.markUnitDone(book, n);
    $(".score", box).textContent = `${ok}/${total} đúng`;
    $(".score", box).className = "score " + (ok === total ? "good" : "");
    if (s.script) $(`#script-${s.id}`).classList.remove("hidden");
    U.toast(ok === total ? "Tuyệt vời! Đúng hết 🎉" : `Đúng ${ok}/${total}. Bấm ▶ ở từng câu để nghe lại đoạn chứa đáp án.`);
    App.updateNavBadge();
    return wrong;
  }
  function resetTask(box) {
    $$(".q", box).forEach((row) => {
      if (row.classList.contains("example")) return;
      row.classList.remove("ok", "bad"); $(".q-fb", row).innerHTML = "";
      $$("input[type=text]", row).forEach((i) => (i.value = ""));
      $$("input[type=radio], input[type=checkbox]", row).forEach((i) => (i.checked = false));
      $$(".opt", row).forEach((l) => l.classList.remove("right"));
    });
    $(".score", box).textContent = "";
  }

  const hasVi = (s) => (s.script || []).some((it) => it.lines.some((l) => l.vi));
  const GL_STEPS = ["Nghe, không xem chữ", "Trả lời & Kiểm tra", "Nghe chậm đoạn sai", "Đọc lời thoại + dịch", "Nghe lại, không xem chữ"];
  const loopable = (s) => Store.settings.gloop !== false && s.track && (s.tasks || []).length && (s.script || []).length && ["listening", "test", "prep"].includes(s.kind);
  const loopHtml = (s) => `<div class="gloop" data-gl="${s.id}"><div class="gl-head"><b>🧭 Vòng nghe 5 bước</b> <span class="muted small">nghe hiểu thật, không chỉ chọn đúng</span>
      <button class="gl-off" title="Ẩn vòng nghe (bật lại trong Cài đặt)">✕</button></div>
    <ol class="gl-steps">${GL_STEPS.map((l, i) => `<li data-st="${i + 1}">${l}</li>`).join("")}</ol><div class="gl-now small"></div></div>`;

  // ----- Trò chơi tư duy (sách TOEIC): câu tiếng Anh có cụm tiếng Việt → gõ cụm tiếng Anh -----
  // Cú pháp nguồn: "Hello, {this is|đây là} Jane" — vế trái là đáp án (nhiều đáp án cách nhau "/"), vế phải là gợi ý tiếng Việt.
  function gameParts(text) {
    const out = []; let last = 0; const re = /\{([^{}|]+)\|([^{}]+)\}/g; let m;
    while ((m = re.exec(text))) { if (m.index > last) out.push({ t: text.slice(last, m.index) }); out.push({ ans: m[1].split("/").map((x) => x.trim()), vi: m[2].trim() }); last = re.lastIndex; }
    if (last < text.length) out.push({ t: text.slice(last) });
    return out;
  }
  function gameHtml(s, book, n) {
    const prev = Store.data.quiz[`${book}:${n}:${s.id}.game`];
    return html`<div class="game-task" data-sec="${s.id}">
      <h3>🧠 Trò chơi tư duy <span class="muted small">Nói to rồi gõ cụm tiếng Anh thay cho phần tiếng Việt (ô có chữ nghiêng).</span></h3>
      ${s.game.map(([sp, text]) => raw(html`<p class="cloze-line game-line">${raw(sp ? `<b>${esc(sp)}:</b> ` : "")}${raw(gameParts(text).map((p) => p.ans
        // ô đủ rộng để hiện trọn nghĩa tiếng Việt (chữ mờ) lẫn đáp án tiếng Anh; rê chuột vẫn xem được nghĩa sau khi đã gõ
        ? html`<input class="blank" data-ans="${p.ans.join("\u0001")}" placeholder="${p.vi}" title="${p.vi}" style="width:${Math.min(42, Math.max(6, p.vi.length + 3, ...p.ans.map((a) => a.length + 2)))}ch" autocomplete="off" spellcheck="false">`
        : esc(p.t)).join(""))}</p>`))}
      <div class="task-foot"><button class="btn" data-check-game>Kiểm tra</button><button class="btn ghost" data-reset-game>Làm lại</button>
        <span class="score">${prev ? (prev.ok ? "Lần trước: đúng hết" : "Lần trước: còn sai") : ""}</span></div>
    </div>`;
  }
  function checkGame(box, u, book, n) {
    let ok = 0, total = 0; const missed = [];
    $$("input.blank", box).forEach((inp) => {
      total++;
      const ans = inp.dataset.ans.split("\u0001");
      const good = U.matchAnswer(inp.value, ans);
      inp.classList.toggle("ok", good); inp.classList.toggle("bad", !good);
      if (good) ok++; else missed.push(...U.tokens(ans[0]));
      const fix = inp.nextElementSibling;
      if (!good && !(fix && fix.classList.contains("fix"))) inp.insertAdjacentHTML("afterend", html`<span class="fix">${ans[0]}</span>`);
    });
    missed.forEach((t) => (Store.data.missed[t] = (Store.data.missed[t] || 0) + 1));
    $(".score", box).textContent = `${ok}/${total} đúng`;
    Store.recordQuiz(`${book}:${n}:${box.dataset.sec}.game`, ok === total);
    U.toast(ok === total ? "Tuyệt vời! Đúng hết 🎉" : `Đúng ${ok}/${total}. Đọc lại lời thoại song ngữ rồi làm lại.`);
  }
  function resetGame(box) {
    $$("input.blank", box).forEach((i) => { i.value = ""; i.classList.remove("ok", "bad"); });
    $$(".fix", box).forEach((x) => x.remove());
    $(".score", box).textContent = "";
  }

  // ----- Dictation trong sách: điền chỗ trống -----
  function clozeParts(text) {
    const out = []; let last = 0; const re = /\[([^\]]+)\]/g; let m;
    while ((m = re.exec(text))) { if (m.index > last) out.push({ t: text.slice(last, m.index) }); out.push({ blank: m[1] }); last = re.lastIndex; }
    if (last < text.length) out.push({ t: text.slice(last) });
    return out;
  }
  function clozeTask(s, book, n) {
    const lines = s.script.flatMap((it) => it.lines);
    return html`<div class="cloze-task" data-sec="${s.id}">
      ${lines.map((ln) => raw(html`<p class="cloze-line" data-lid="${ln.id}"><button class="mini" data-line-play="${ln.id}" title="Nghe câu">▶</button>
        ${raw(ln.sp ? `<b>${esc(ln.sp)}:</b> ` : "")}${raw(ln.cloze ? clozeParts(ln.cloze).map((p) => p.blank
          ? html`<input class="blank" data-ans="${p.blank}" style="width:${Math.max(4, p.blank.length + 2)}ch" autocomplete="off" spellcheck="false">`
          : esc(p.t)).join("") : esc(ln.text))}</p>`))}
      <div class="task-foot"><button class="btn" data-check-cloze>Kiểm tra</button><span class="score"></span></div>
    </div>`;
  }
  function checkCloze(box, u, book, n) {
    const s = u._sections[box.dataset.sec];
    let ok = 0, total = 0;
    $$(".cloze-line", box).forEach((p) => {
      const ins = $$("input.blank", p);
      if (!ins.length) return;
      let lineOk = 0, tok = 0; const missed = [], cats = [];
      ins.forEach((inp, k) => {
        total++; tok += U.tokens(inp.dataset.ans).length;
        const good = U.matchAnswer(inp.value, inp.dataset.ans);
        inp.classList.toggle("ok", good); inp.classList.toggle("bad", !good);
        if (good) { ok++; lineOk++; } else { missed.push(...U.tokens(inp.dataset.ans)); cats.push(...Insight.classifyBlank(inp.dataset.ans, inp.value, false)); }
        if (!good && !inp.nextElementSibling?.classList.contains("fix")) inp.insertAdjacentHTML("afterend", html`<span class="fix">${inp.dataset.ans}</span>`);
      });
      Store.recordDict(`${book}:${n}:${p.dataset.lid}`, lineOk / ins.length, missed, { cats, tok });
    });
    $(".score", box).textContent = `${ok}/${total} đúng`;
    Store.recordQuiz(`${book}:${n}:${s.id}.cloze`, ok === total);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-line-play]");
    if (!b) return;
    if (CUR && CUR._lines[b.dataset.linePlay]) playLine(CUR._lines[b.dataset.linePlay]);
  });

  // =====================================================================
  // Tab 2: Chép chính tả từng câu
  // =====================================================================
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

  function renderDict(u, body, book, n) {
    CUR = u;
    const secs = u.sections.filter((s) => s.script && s.track);
    const st = (Store.data.dictUI = Store.data.dictUI || {});
    const key = `${book}:${n}`;
    let cur = st[key] || { sec: (secs.find((s) => s.kind === "dictation") || secs[0]).id, i: 0, mode: Store.settings.dictLevel || "full" };
    if (!u._sections[cur.sec]) cur.sec = secs[0].id;
    let lines, ln, checked = false, plays = 0;
    const onPlay = () => { plays++; };
    Player.audio.addEventListener("play", onPlay);

    body.innerHTML = html`
      <div class="card dict-top">
        <label>Phần: <select id="d-sec">${secs.map((s) => raw(html`<option value="${s.id}">${s.title}</option>`))}</select></label>
        <div class="seg" id="d-mode">
          <button data-mode="full">Gõ cả câu</button><button data-mode="cloze">Điền từ còn thiếu</button></div>
        <div class="dots" id="d-dots"></div>
      </div>
      <div class="card dict">
        <div class="dict-meta" id="d-meta"></div>
        <div class="dict-play">
          <button class="btn big" id="d-play">▶ Nghe <span class="muted small">Ctrl+Space</span></button>
          <button class="btn ghost" id="d-slow">🐢 Nghe chậm 0.75x</button>
          <button class="btn ghost" id="d-ctx">Nghe cả đoạn #</button>
        </div>
        <div id="d-input"></div>
        <div id="d-result" class="dict-result"></div>
        <div class="dict-nav">
          <button class="btn ghost" id="d-prev" title="Câu trước (Ctrl+↑)">‹ Câu trước <span class="muted small">Ctrl+↑</span></button>
          <button class="btn" id="d-check">Kiểm tra <span class="muted small">Enter</span></button>
          <button class="btn ghost" id="d-show">Xem đáp án</button>
          <button class="btn ghost" id="d-next" title="Câu sau (Ctrl+↓ hoặc Ctrl+Enter)">Câu sau › <span class="muted small">Ctrl+↓</span></button>
        </div>
      </div>
      <p class="muted small">Mẹo: nghe 2–3 lần trước khi gõ. Số có thể gõ bằng chữ hoặc số (sixteenth = 16th). Không cần đúng dấu câu, chữ hoa.</p>`;

    const save = () => { st[key] = cur; Store.save(); };
    const scoreOf = (l) => Store.data.dict[`${book}:${n}:${l.id}`];

    function dots() {
      $("#d-dots", body).innerHTML = lines.map((l, i) => {
        const r = scoreOf(l);
        const cls = !r ? "" : r.best >= 0.999 ? "good" : r.best >= 0.7 ? "mid" : "low";
        return `<button class="dot ${cls} ${i === cur.i ? "cur" : ""}" data-i="${i}" title="Câu ${i + 1}${r ? " · tốt nhất " + Math.round(r.best * 100) + "%" : ""}"></button>`;
      }).join("");
      $$("#d-dots .dot", body).forEach((d) => (d.onclick = () => go(+d.dataset.i)));
    }

    function blanksFor(l) {
      if (l.cloze) return null; // dùng ngoặc vuông của sách
      const words = l.text.split(/\s+/);
      const cand = words.map((w, i) => ({ w, i, core: w.replace(/^[^\w']+|[^\w']+$/g, "") }))
        .filter((x) => x.core.length >= 4 || /\d/.test(x.core));
      let pick = cand.filter((x) => hash(l.id + x.i) % 100 < 45);
      if (!pick.length && cand.length) pick = [cand[hash(l.id) % cand.length]];
      if (!pick.length) pick = [{ i: 0 }];
      return new Set(pick.map((x) => x.i));
    }

    function renderInput() {
      const box = $("#d-input", body);
      if (cur.mode === "full") {
        box.innerHTML = `<textarea id="d-text" rows="2" placeholder="Gõ lại câu bạn nghe được rồi nhấn Enter…" spellcheck="false"></textarea>`;
        const ta = $("#d-text", box);
        ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); checked ? go(cur.i + 1) : check(); } };
        setTimeout(() => ta.focus(), 30);
      } else {
        let parts;
        if (ln.cloze) parts = clozeParts(ln.cloze).map((p) => (p.blank ? { blank: p.blank } : { t: p.t }));
        else {
          const set = blanksFor(ln);
          parts = [];
          ln.text.split(/(\s+)/).forEach((w, k) => {
            if (k % 2) return parts.push({ t: w });
            const idx = k / 2;
            if (!set.has(idx)) return parts.push({ t: w });
            const m = w.match(/^([^\w']*)(.*?)([^\w']*)$/);
            parts.push({ t: m[1] }, { blank: m[2] }, { t: m[3] });
          });
        }
        box.innerHTML = `<p class="cloze-line big">${ln.sp ? `<b>${esc(ln.sp)}:</b> ` : ""}${parts.map((p) => p.blank
          ? `<input class="blank" data-ans="${esc(p.blank)}" style="width:${Math.max(4, p.blank.length + 2)}ch" autocomplete="off" spellcheck="false">`
          : esc(p.t)).join("")}</p>`;
        const ins = $$("input.blank", box);
        ins.forEach((inp, k) => (inp.onkeydown = (e) => {
          if (e.key !== "Enter") return; e.preventDefault();
          if (checked) return go(cur.i + 1);
          if (k < ins.length - 1 && !inp.value) return ins[k + 1].focus();
          if (k < ins.length - 1 && ins.slice(k + 1).some((x) => !x.value)) return ins.find((x, j) => j > k && !x.value).focus();
          check();
        }));
        setTimeout(() => ins[0]?.focus(), 30);
      }
    }

    function go(i, autoplay = true) {
      lines = u._sections[cur.sec].script.flatMap((it) => it.lines);
      cur.i = Math.max(0, Math.min(lines.length - 1, i));
      ln = lines[cur.i]; checked = false; plays = 0; save();
      $("#d-sec", body).value = cur.sec;
      $$("#d-mode button", body).forEach((b) => b.classList.toggle("active", b.dataset.mode === cur.mode));
      const r = scoreOf(ln);
      $("#d-meta", body).innerHTML = html`Câu <b>${cur.i + 1}</b>/${lines.length} · Đoạn #${ln._item.item}${ln.sp ? " · Người nói " + ln.sp : ""}
        ${raw(r ? html` · <span class="muted">đã thử ${r.tries} lần, tốt nhất ${Math.round(r.best * 100)}%</span>` : "")}`;
      $("#d-ctx", body).textContent = `Nghe cả đoạn #${ln._item.item}`;
      $("#d-result", body).innerHTML = "";
      renderInput(); dots();
      if (autoplay && Store.settings.autoPlay) playLine(ln);
    }

    function check() {
      let score, missed = [], out, cats = [], tok = 0;
      if (cur.mode === "full") {
        const typed = $("#d-text", body).value;
        if (!typed.trim()) return U.toast("Hãy gõ câu bạn nghe được trước đã");
        const d = U.wordDiff(ln.text, typed);
        score = d.score; cats = Insight.classifyDiff(d); tok = d.total;
        missed = d.words.filter((w) => w.s === "miss").flatMap((w) => U.tokens(w.t));
        out = html`<p class="diff">${raw(d.words.map((w) => `<span class="w ${w.s}">${esc(w.t)}</span>`).join(" "))}</p>
          ${raw(d.extra.length ? html`<p class="muted small">Từ thừa/sai: <s>${d.extra.join(" ")}</s></p>` : "")}`;
      } else {
        const ins = $$("input.blank", body); let ok = 0;
        ins.forEach((inp) => {
          const good = U.matchAnswer(inp.value, inp.dataset.ans);
          inp.classList.toggle("ok", good); inp.classList.toggle("bad", !good);
          tok += U.tokens(inp.dataset.ans).length;
          if (!good) cats.push(...Insight.classifyBlank(inp.dataset.ans, inp.value, false));
          if (good) ok++; else { missed.push(...U.tokens(inp.dataset.ans)); inp.insertAdjacentHTML("afterend", html`<span class="fix">${inp.dataset.ans}</span>`); }
          inp.disabled = true;
        });
        score = ins.length ? ok / ins.length : 1;
        out = html`<p class="diff">${ln.text}</p>`;
      }
      if (ln.vi) out += html`<p class="muted small">🇻🇳 ${ln.vi}</p>`;
      checked = true;
      Store.recordDict(`${book}:${n}:${ln.id}`, score, missed, { plays, cats, tok });
      const pc = Math.round(score * 100);
      $("#d-result", body).innerHTML = html`<div class="verdict ${pc === 100 ? "good" : pc >= 70 ? "mid" : "low"}">${pc === 100 ? "✓ Chính xác!" : pc + "% đúng"}
        <span class="muted small">— Enter để sang câu sau</span></div>${raw(out)}`;
      dots();
      if (cur.mode === "full") $("#d-text", body).onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(cur.i + 1); } };
    }

    $("#d-sec", body).onchange = (e) => { cur.sec = e.target.value; go(0); };
    $$("#d-mode button", body).forEach((b) => (b.onclick = () => { cur.mode = b.dataset.mode; Store.setSetting("dictLevel", cur.mode); go(cur.i, false); }));
    $("#d-play", body).onclick = () => playLine(ln);
    $("#d-slow", body).onclick = () => playLine(ln, 0.75);
    $("#d-ctx", body).onclick = () => playItem(ln._sec, ln._item);
    $("#d-prev", body).onclick = () => go(cur.i - 1);
    $("#d-next", body).onclick = () => go(cur.i + 1);
    // Phím tắt: Ctrl+↓ / Ctrl+Enter câu sau, Ctrl+↑ câu trước (chỉ khi tab Chép chính tả đang hiện)
    if (window._dictKeys) document.removeEventListener("keydown", window._dictKeys);
    window._dictKeys = (e) => {
      const nx = $("#d-next", body);
      if (!nx || !nx.isConnected) { document.removeEventListener("keydown", window._dictKeys); window._dictKeys = null; return; }
      if (!e.ctrlKey || e.altKey || e.metaKey || !nx.offsetParent) return;
      if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); go(cur.i + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); go(cur.i - 1); }
    };
    document.addEventListener("keydown", window._dictKeys, true);
    $("#d-check", body).onclick = () => (checked ? go(cur.i + 1) : check());
    $("#d-show", body).onclick = () => {
      if (!checked) { checked = true; Store.recordDict(`${book}:${n}:${ln.id}`, 0, U.tokens(ln.text), { plays }); dots(); }
      $("#d-result", body).innerHTML = html`<div class="verdict low">Đáp án <span class="muted small">— nghe lại vài lần rồi thử câu sau</span></div><p class="diff">${ln.text}</p>${raw(ln.vi ? html`<p class="muted small">🇻🇳 ${ln.vi}</p>` : "")}`;
    };
    go(cur.i, false);
    return () => Player.audio.removeEventListener("play", onPlay);
  }

  // =====================================================================
  // Tab 3: Từ vựng
  // =====================================================================
  function renderVocab(u, body, book, n) {
    CUR = u;
    const draw = () => {
      const on = SRS.isEnabled(book, n);
      body.innerHTML = html`
        <div class="card srs-toggle ${on ? "on" : ""}">
          <div><h3>${on ? "✓ Đang ôn tập theo SRS" : "Chưa đưa vào ôn tập"}</h3>
          <p class="muted small">${u.vocab.length} từ/cụm từ. ${on ? "Thẻ mới sẽ xuất hiện dần trong mục Ôn từ vựng (giới hạn mỗi ngày trong Cài đặt)." : "Bật để học các từ này bằng lặp lại ngắt quãng."}</p></div>
          <div class="actions"><button class="btn ${on ? "ghost" : ""}" id="v-toggle">${on ? "Tắt" : "Đưa vào ôn tập"}</button>
          ${raw(on ? `<a class="btn" href="#/review">Ôn ngay →</a>` : "")}</div>
        </div>
        <div class="card"><table class="vocab">
          <thead><tr><th>Từ / cụm từ</th><th>Phát âm</th><th>Nghĩa</th><th>Ví dụ trong bài nghe</th><th>Thẻ</th></tr></thead>
          <tbody>${u.vocab.map((v) => {
            const c = Store.data.srs[v.id];
            const state = !c || c.state === "new" ? `<span class="muted">mới</span>`
              : c.state === "review" ? `ôn sau ${SRS.fmtIvl(Math.max(0, c.due - Date.now()))}` : `đang học`;
            return raw(html`<tr>
              <td><button class="mini" data-say="${v.w.replace(/\s*\(.*?\)/g, "")}">🔈</button> <b>${v.w}</b> <span class="muted small">${v.pos || ""}</span></td>
              <td class="muted">${v.ipa || ""}</td>
              <td>${v.vi}</td>
              <td class="small">${raw(v.ex ? (v.ex.line ? html`<button class="mini" data-line-play="${v.ex.line}">▶</button> ` : "") + esc(v.ex.text) : "")}</td>
              <td class="small">${raw(state)}</td></tr>`);
          })}</tbody></table></div>`;
      $("#v-toggle", body).onclick = () => { SRS.setEnabled(book, n, !on); draw(); App.updateNavBadge(); };
      $$("[data-say]", body).forEach((b) => (b.onclick = () => Player.speak(b.dataset.say)));
    };
    draw();
  }

  // ---------------- Sách TOEIC: chương "Bí mật trí nhớ" (ảnh, tools/render_secrets.py) ----------------
  Views.secret = async ({ book, n }, el) => {
    n = +n;
    const S = (window.TFL_SECRETS || {})[n], b = Content.book(book);
    if (!S || !b) throw new Error("Không có chương này");
    const W = Content.unitWord(book), last = Object.keys(window.TFL_SECRETS).length;
    el.innerHTML = html`<div class="crumbs"><a href="#/books">Sách</a> › <a href="#/book/${book}">${b.title}</a> › <a href="#/book/${book}/unit/${n}">${W} ${n}</a> › Bí mật thứ ${n}</div>
      <header class="page-head" style="--c:${b.color}"><div><div class="muted small">${b.fullTitle || b.title} · đọc thêm</div><h1>💡 Bí mật thứ ${n}</h1>
        <div class="muted">${S.title} · trang ${S.pages[0]}–${S.pages[1]} · ${S.img.length} trang</div></div>
        <div class="actions">${raw(n > 1 ? html`<a class="btn ghost" href="#/book/${book}/secret/${n - 1}">‹ Bí mật ${n - 1}</a>` : "")}
          <a class="btn" href="#/book/${book}/unit/${n}">🎧 Học ${W} ${n}</a>
          ${raw(n < last ? html`<a class="btn ghost" href="#/book/${book}/secret/${n + 1}">Bí mật ${n + 1} ›</a>` : "")}</div></header>
      <div class="secret-pages">${raw(S.img.map((src, i) => `<figure><img loading="lazy" src="${U.encPath(src)}" alt="Trang ${S.pages[0] + i}"><figcaption class="muted small">Trang ${S.pages[0] + i}</figcaption></figure>`).join(""))}</div>
      <div class="actions"><a class="btn" href="#/book/${book}/unit/${n}">🎧 Học ${W} ${n}</a>${raw(n < last ? html`<a class="btn ghost" href="#/book/${book}/secret/${n + 1}">Bí mật ${n + 1} ›</a>` : "")}</div>`;
  };
})();
