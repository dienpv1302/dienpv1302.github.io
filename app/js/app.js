// Điều hướng (hash router) + các trang: Trang chủ, Sách, Testing, Thống kê, Cài đặt.
(function () {
  const { html, raw, esc, $, $$ } = U;
  const Views = (window.Views = window.Views || {});
  let cleanup = null;

  // ---------------- Router ----------------
  const ROUTES = [
    [/^$/, "home"],
    [/^books$/, "books"],
    [/^book\/(\w+)$/, "book", ["book"]],
    [/^book\/(\w+)\/unit\/(\d+)(?:\/(\w+))?$/, "unit", ["book", "n", "tab"]],
    [/^book\/(\w+)\/test\/(\d+)(?:\/(\w+))?$/, "test", ["book", "n", "tab"]],
    [/^review$/, "review"],
    [/^plan$/, "plan"],
    [/^plan\/(placement|ets)$/, "plan", ["fromPlacement"]],
    [/^ets$/, "ets"],
    [/^ets\/r\/(ets\d+)\/(\d+)\/exam$/, "etsRExam", ["book", "n"]],
    [/^ets\/r\/(ets\d+)\/(\d+)\/review(?:\/([\d.]+))?$/, "etsRReview", ["book", "n", "id"]],
    [/^ets\/r\/(ets\d+)\/(\d+)\/part\/([5-7])$/, "etsRPart", ["book", "n", "p"]],
    [/^ability$/, "ability"],
    [/^ability\/check$/, "abilityCheck"],
    [/^ability\/read\/check$/, "abilityReadCheck"],
    [/^ability\/read\/train\/([\w-]+)(?:\/(learn|practice|exam))?$/, "abilityReadTrain", ["tag", "mode"]],
    [/^ability\/train\/([\w-]+)(?:\/(learn|practice|exam))?$/, "abilityTrain", ["tag", "mode"]],
    [/^ets\/vocab$/, "etsVocab"],
    [/^ets\/r\/drill\/([5-7])$/, "etsRDrill", ["p"]],
    [/^ets\/drill\/(part|tag|acc|wrong)\/([\w-]+)$/, "etsDrill", ["kind", "val"]],
    [/^ets\/(ets\d+)\/(\d+)\/exam$/, "etsExam", ["book", "n"]],
    [/^ets\/(ets\d+)\/(\d+)\/review(?:\/([\d.]+))?$/, "etsReview", ["book", "n", "id"]],
    [/^ets\/(ets\d+)\/(\d+)\/part\/([1-4])$/, "etsPart", ["book", "n", "p"]],
    [/^practice$/, "practice"],
    [/^guide$/, "guide"],
    [/^guide\/(\w+)\/(\d+)$/, "guide", ["book", "n"]],
    [/^placement$/, "placement"],
    [/^relisten$/, "relisten"],
    [/^exam\/(\w+)\/(unit|test)\/(\d+)$/, "exam", ["book", "kind", "n"]],
    [/^toeic\/(\d+)$/, "toeic", ["n"]],
    [/^book\/(\w+)\/secret\/(\d+)$/, "secret", ["book", "n"]],
    [/^stats$/, "stats"],
    [/^teacher$/, "teacher"],
    [/^ai$/, "ai"],
    [/^settings$/, "settings"],
  ];
  const SUBNAV = [
    [["#/review", "🧠 Thẻ từ vựng"], ["#/relisten", "📒 Sổ lỗi sai & bài cũ"]],
    [["#/ets", "🏆 Đề ETS"], ["#/ability", "🧭 Năng lực"]],
    [["#/stats", "📊 Thống kê"], ["#/plan", "📅 Lộ trình"], ["#/teacher", "👩‍🏫 Cô giáo"], ["#/ai", "🤖 Gia sư AI"]],
  ];
  async function route() {
    const path = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    let view = "home", params = {};
    for (const [re, name, keys] of ROUTES) {
      const m = path.match(re);
      if (m) { view = name; (keys || []).forEach((k, i) => (params[k] = m[i + 1])); break; }
    }
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    const el = $("#view");
    if (!Auth.current()) { document.body.classList.add("logged-out"); return Views.login({}, el); }
    el.innerHTML = `<div class="loading">Đang tải…</div>`;
    const seg = path.split("/")[0];
    // Menu 5 mục theo việc người học làm:
    //   Hôm nay · Sách (bài học, Cách học, thi thử bài sách) · Ôn tập (Thẻ từ vựng, Sổ lỗi sai & bài cũ)
    //   · Luyện đề (Đề ETS, Năng lực, kiểm tra đầu vào) · Tiến độ (Thống kê, Lộ trình, Cô giáo, Gia sư AI)
    const top = !path ? "#/" : ["book", "books", "guide", "exam"].includes(seg) ? "#/books"
      : ["review", "relisten", "practice"].includes(seg) ? "#/review"
      : ["ets", "ability", "placement"].includes(seg) ? "#/ets"
      : ["stats", "plan", "teacher", "ai"].includes(seg) ? "#/stats" : "#/" + seg;
    // index.html cũ còn trong bộ nhớ đệm (điện thoại) có menu "Luyện tập/Từ vựng" → dựng lại menu 5 mục cho khớp router
    const nav = $(".nav");
    if (nav && [...nav.querySelectorAll("a")].map((a) => a.getAttribute("href")).join() !== "#/,#/books,#/review,#/ets,#/stats") {
      nav.innerHTML = [["#/", "🏠", "Hôm nay"], ["#/books", "📚", "Sách"], ["#/review", "🔁", "Ôn tập", "nav-review-badge"], ["#/ets", "🏆", "Luyện đề"], ["#/stats", "📊", "Tiến độ"]]
        .map(([h, i, lab, bid]) => `<a href="${h}"><i>${i}</i><span>${lab}</span>${bid ? `<span class="badge" id="${bid}" style="display:none"></span>` : ""}</a>`).join("");
    }
    $$(".nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === top));
    try {
      const r = await Views[view](params, el);
      if (typeof r === "function") cleanup = r;
      // thanh chuyển phụ trên các trang chính của nhóm (không hiện trong lúc làm bài)
      const grp = SUBNAV.find((g) => g.some(([h]) => h === "#/" + path));
      if (grp) el.insertAdjacentHTML("afterbegin", `<nav class="subnav">${grp.map(([h, lab]) => `<a href="${h}" class="${h === "#/" + path ? "active" : ""}">${lab}</a>`).join("")}</nav>`);
    } catch (e) {
      console.error(e);
      el.innerHTML = html`<div class="card error">Lỗi: ${e.message}</div>`;
    }
    window.scrollTo(0, 0);
    updateNavBadge();
    if (window.Teacher) Teacher.onRoute(path).catch((e) => console.error(e));
  }
  window.addEventListener("hashchange", route);

  function updateNavBadge() {
    const st = SRS.stats(Content.allVocab().filter((v) => SRS.isEnabled(v.book, v.unit)));
    // badge Ôn tập = thẻ từ đến hạn + mục Sổ lỗi sai / kiểm tra độ nhớ đến hạn
    const m = window.Insight ? Insight.relistenDue().length + Insight.retentionDue().length : 0;
    const n = st.due + st.learning + st.newToday + m;
    const b = $("#nav-review-badge");
    if (b) { b.textContent = n || ""; b.style.display = n ? "" : "none"; b.title = `${st.due + st.learning + st.newToday} thẻ từ · ${m} mục Sổ lỗi sai`; }
  }
  window.App = { route, updateNavBadge };

  // ---------------- Tiện ích hiển thị ----------------
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const bar = (a, b, color) => `<div class="bar"><span style="width:${pct(a, b)}%;${color ? "background:" + color : ""}"></span></div>`;
  const streak = () => {
    let s = 0; const d = new Date();
    const active = (k) => { const x = Store.data.days[k]; return x && (x.quiz || x.dict || x.review || x.shadow); };
    if (!active(U.today(d))) d.setDate(d.getDate() - 1);
    while (active(U.today(d))) { s++; d.setDate(d.getDate() - 1); }
    return s;
  };
  U.bar = bar; U.pct = pct;

  // ---------------- Trang chủ ----------------
  Views.home = async (p, el) => {
    await Content.loadAll();
    const today = Store.day();
    const st = SRS.stats(Content.allVocab().filter((v) => SRS.isEnabled(v.book, v.unit)));
    const last = Store.data.lastUnit;
    Insight.index();
    const est = Insight.currentEstimate();
    const dueRel = Insight.relistenDue().length, dueRet = Insight.retentionDue().length;
    const nextCard = window.Ability ? await Ability.cardHtml().catch(() => "") : "";
    const teacherCard = window.Teacher ? await Teacher.homeCard().catch(() => "") : "";
    const isNew = !(Store.data.log || []).length && !last;
    const dn = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][new Date().getDay()];
    const contCard = last ? html`<a class="card action continue" href="#/book/${last.book}/unit/${last.n}">
          <h3>▶ Học tiếp: ${Content.book(last.book).title} · ${Content.unitWord(last.book)} ${last.n}</h3><p>${Content.book(last.book).units[last.n - 1].title} — mở lại đúng chỗ đang học dở.</p></a>`
      : html`<a class="card action continue" href="#/book/basic/unit/1"><h3>▶ Bắt đầu học: Basic · Unit 1</h3><p>Hoặc làm Đánh giá nhanh / tạo Lộ trình để được xếp bài vừa sức.</p></a>`;
    el.innerHTML = html`
      <section class="hero">
        <div>
          ${raw(isNew ? html`<h1>ListenPath</h1>
          <p class="tagline">Lộ trình luyện nghe tiếng Anh &amp; TOEIC</p>
          <p class="muted">Học theo bộ Tactics for Listening (Basic · Developing · Expanding) và sách từ vựng TOEIC — nghe, làm bài, chép chính tả, shadowing và ôn từ vựng ngắt quãng. Mọi tiến độ lưu trên máy này.</p>`
          : html`<div class="home-head"><h1>Hôm nay</h1><span class="muted">${dn}, ${new Date().toLocaleDateString("vi-VN")}</span></div>`)}
        </div>
        <div class="today">
          <div class="stat"><b>${streak()}</b><span>ngày liên tiếp</span></div>
          <div class="stat"><b>${Math.round((today.sec || 0) / 60)}</b><span>phút hôm nay</span></div>
          <div class="stat"><b>${today.quizOk}/${today.quiz}</b><span>câu đúng</span></div>
          <div class="stat"><b>${today.dict}</b><span>câu chép</span></div>
          <div class="stat"><b>${today.shadow || 0}</b><span>câu shadowing</span></div>
          <div class="stat"><b>${est ? est.score : "—"}</b><span>Listening ước lượng</span></div>
        </div>
      </section>
      ${raw(teacherCard)}
      ${raw(contCard)}
      ${raw(window.Plan ? Plan.homeCard() : "")}
      ${raw(nextCard)}
      ${raw(dueRel + dueRet ? html`<a class="card action" href="#/relisten"><h3>📒 Sổ lỗi sai: ${dueRel + dueRet} mục cần ôn hôm nay</h3><p class="muted small">Câu từng làm sai, câu chép chính tả chưa tốt và bài cũ cần kiểm tra lại độ nhớ — khoảng ${Math.max(3, Math.round((dueRel + dueRet * 4) * 0.7))} phút.</p></a>`
        : "")}
      <section class="row2">
        <a class="card action" href="#/review">
          <h3>🧠 Ôn từ vựng</h3>
          <p>${st.due + st.learning} thẻ đến hạn · ${st.newToday} thẻ mới hôm nay</p>
          <p class="muted small">${st.total} thẻ đã học · ${st.mature} thẻ đã nhớ lâu (≥ 21 ngày)</p>
        </a>
        <a class="card action" href="#/ets"><h3>🏆 Luyện đề</h3><p>Đề ETS 2023 · 2024 (thi, luyện từng Part) · luyện theo năng lực</p></a>
      </section>
      <a class="card action" href="${last ? `#/guide/${last.book}/${last.n}` : "#/guide"}"><h3>💡 Cách học 1 unit hiệu quả</h3>
        <p class="muted small">8 bước, khoảng 60 phút: nghe như đi thi → xem lời thoại → chép chính tả → shadowing → ôn lại đúng lúc.</p></a>
      ${raw(window.Ets && Ets.IDX.tests.length ? (() => { const l = Ets.latestFull(), nT = Ets.IDX.tests.filter((t) => t.timed).length;
        return html`<a class="card action" href="#/ets"><h3>🏆 Đề ETS 2023 · 2024</h3>
          <p class="muted small">${Ets.IDX.tests.length} đề Listening${window.EtsR && EtsR.IDX ? ` + ${EtsR.IDX.length} đề Reading` : ""} — thi như thật, điểm quy đổi, xem lại từng câu, luyện theo Part. ${l ? `Lần gần nhất: ${l.scaled} điểm.` : "Chưa thi đề nào."}</p></a>`; })() : "")}
      <a class="card action" href="#/books"><h3>📚 Sách</h3>
        <p>${Content.books.map((b) => b.title).join(" · ")} — chọn sách, unit/chuyên đề để học.</p></a>`;
    if (window.Plan) Plan.bindHome(el);
  };

  // ---------------- Thư viện: 4 cuốn sách ----------------
  Views.books = async (p, el) => {
    await Content.loadAll();
    el.innerHTML = html`<h1>📚 Sách</h1>
      <p class="muted">Lộ trình gợi ý: <b>Basic → Developing → Expanding</b> để xây nền kỹ năng nghe; học <b>TOEIC</b> song song sau khi xong Basic để vào từ vựng các chủ đề thi.</p>
      <section class="books">
        ${Content.books.map((b) => {
          const withC = b.units.filter((u) => Content.hasContent(b.id, u.n));
          let done = 0, total = 0;
          withC.forEach((u) => { const pr = Content.unitProgress(b.id, u.n); if (pr) { done += pr.done; total += pr.total; } });
          const mins = Math.round(b.tracks.reduce((s, t) => s + (t.dur || 0), 0) / 60);
          const topics = b.kind === "topics";
          return raw(html`<a class="card book" href="#/book/${b.id}" style="--c:${b.color}">
            <div class="book-level">${topics ? "Chủ đề TOEIC" : "Cấp " + b.level}${raw(U.bookBand(b.id) ? ` · <span title="Trình độ CEFR ước lượng của các bài trong cuốn">CEFR ${U.bookBand(b.id)}</span>` : "")}</div>
            <h3>${b.fullTitle || b.title}</h3>
            <p class="muted small">${b.units.length} ${topics ? "chuyên đề" : "unit"}${b.tests.length ? ` · ${b.tests.length} bài Testing` : ""} · ${b.tracks.length} track · ${mins} phút audio</p>
            <p class="small">Đã soạn bài tập: <b>${withC.length}/${b.units.length}</b> ${topics ? "chuyên đề" : "unit"}</p>
            ${raw(bar(done, total, b.color))}
            <p class="muted small">${done}/${total} câu bài tập đã làm đúng</p>
          </a>`);
        })}
      </section>`;
  };
  const bookSwitch = (cur) => html`<nav class="book-switch">${Content.books.map((b) =>
    raw(html`<a class="${b.id === cur ? "active" : ""}" href="#/book/${b.id}" style="--c:${b.color}">${b.title}</a>`))}</nav>`;
  U.bookSwitch = bookSwitch;

  // ---------------- Trang sách ----------------
  Views.book = async ({ book }, el) => {
    const b = Content.book(book);
    if (!b) throw new Error("Không có sách " + book);
    Store.setSetting("lastBook", book);
    await Content.loadBook(book);
    el.innerHTML = html`
      ${raw(bookSwitch(book))}
      <div class="crumbs"><a href="#/books">Sách</a> › ${b.title}</div>
      <header class="page-head" style="--c:${b.color}">
        <div><h1>${b.kind === "topics" ? b.fullTitle : "Tactics for Listening · " + b.title}</h1>
          ${raw(U.bookBand(book) ? html`<p class="muted small">Trình độ CEFR ước lượng: <b>${U.bookBand(book)}</b> — nhãn từng bài tính theo tốc độ nói, độ dài câu và độ khó từ (không phải nhãn chính thức của sách).</p>` : "")}</div>
      </header>
      <section class="units">
        ${b.units.map((u) => {
          const has = Content.hasContent(book, u.n);
          const pr = has ? Content.unitProgress(book, u.n) : null;
          const srsOn = SRS.isEnabled(book, u.n);
          return raw(html`<a class="card unit ${has ? "" : "audio-only"}" href="#/book/${book}/unit/${u.n}" style="--c:${b.color}">
            <div class="unit-n">${u.n}</div>
            <div class="unit-body">
              <h3>${u.title} ${raw(U.unitCefr(book, u.n))}</h3>
              <p class="muted small">${u.topic} · ${u.tracks.length} track</p>
              ${raw(has ? bar(pr.done, pr.total, b.color) + html`<p class="small muted">Bài tập ${pr.done}/${pr.total} · Chính tả ${pr.dictDone}/${pr.dictTotal}${srsOn ? " · 🧠" : ""}</p>`
                : `<p class="small muted tag">Chỉ có audio — chưa soạn bài tập</p>`)}
            </div>
          </a>`);
        })}
      </section>
      ${raw(b.tests.length ? html`<h2>Tactics for Testing</h2>
      <section class="units">
        ${b.tests.map((t) => {
          const has = Content.hasTest(book, t.n), pr = has ? Content.unitProgress(book, "T" + t.n) : null;
          return raw(html`<a class="card unit ${has ? "" : "audio-only"}" href="#/book/${book}/test/${t.n}" style="--c:${b.color}">
          <div class="unit-n">T${t.n}</div>
          <div class="unit-body"><h3>Units ${t.units[0]}–${t.units[1]} ${raw(U.unitCefr(book, "T" + t.n))}</h3><p class="muted small">${t.tracks.length} track</p>
          ${raw(has ? bar(pr.done, pr.total, b.color) + html`<p class="small muted">Đúng ${pr.done}/${pr.total} câu</p>` : `<p class="small muted tag">Chỉ có audio</p>`)}</div></a>`);
        })}
      </section>` : "")}`;
  };

  // Danh sách track (dùng cho unit chưa có bài tập và trang Testing)
  U.trackList = (ids) => html`<div class="tracklist">${ids.map((id) => {
    const t = Content.track(id);
    return raw(html`<button class="track" data-track="${id}"><span class="play">▶</span>
      <span>CD${t.cd} · Track ${t.track}</span><span class="muted">${U.fmtTime(t.dur)}</span></button>`);
  })}</div>`;
  U.bindTracks = (root) => $$("[data-track]", root).forEach((btn) => (btn.onclick = () => Player.play(btn.dataset.track)));

  // ---------------- Thống kê ----------------
  const signed = (x, unit = "") => (x > 0 ? "+" : "") + x + unit;
  const delta = (cur, prev, fmt = (x) => x) => prev == null || cur == null ? "" : cur === prev ? "" :
    `<span class="${cur > prev ? "good-text" : "bad-text"} small"> ${cur > prev ? "▲" : "▼"} ${fmt(Math.abs(cur - prev))}</span>`;
  Views.stats = async (p, el) => {
    await Content.loadAll(); Insight.index();
    const abilityCard = window.Ability ? await Ability.statsHtml().catch(() => "") : "";
    const S = Store.data;
    const days = [];
    for (let i = 29; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(U.today(d)); }
    const maxMin = Math.max(10, ...days.map((k) => (S.days[k]?.sec || 0) / 60));
    const fc = SRS.forecast(14), maxF = Math.max(1, ...fc);
    const missed = Object.entries(S.missed).sort((a, b) => b[1] - a[1]).slice(0, 30);
    const tot = Object.values(S.days).reduce((a, d) => ({ sec: a.sec + (d.sec || 0), quiz: a.quiz + d.quiz, ok: a.ok + d.quizOk, dict: a.dict + d.dict, rev: a.rev + d.review, sh: a.sh + (d.shadow || 0) }), { sec: 0, quiz: 0, ok: 0, dict: 0, rev: 0, sh: 0 });
    const R = Insight.weeklyReport(0);
    const est = Insight.currentEstimate();
    const series = Insight.weeklyEstimates(12);
    const target = (() => { const pp = S.plan?.params; return pp && pp.target ? (Plan.toL(pp.target, pp.scoreType)) : null; })();
    const maxS = Math.max(target || 0, ...series.map((x) => x.score || 0), 300);
    const items4 = Insight.firstAttempts(Date.now() - 28 * 864e5);
    const allItems = Insight.firstAttempts();
    const etsItems = window.Ets ? Ets.items() : [];
    const types = Insight.byType(allItems.concat(etsItems)), parts = Insight.byPart(allItems.concat(etsItems));
    const etsLast = window.Ets && Ets.latestFull();
    const errTot = Object.values(S.errs).reduce((a, b) => a + b, 0);
    const sp = Insight.speedProfile();
    const rs = Insight.retentionStats(), sr = Insight.srsRetention();
    const relAll = Object.values(S.relisten);
    const firstAll = allItems.length ? allItems.filter((x) => x.ok).length / allItems.length : null;
    const plays = Object.values(S.days).reduce((a, d) => [a[0] + (d.plays || 0), a[1] + (d.playLines || 0)], [0, 0]);
    // heatmap 16 tuần
    const heat = []; const h0 = new Date(); h0.setDate(h0.getDate() - h0.getDay() - 7 * 15);
    for (let i = 0; i < 16 * 7; i++) { const d = new Date(h0); d.setDate(h0.getDate() + i); const k = U.today(d); heat.push([k, Math.round((S.days[k]?.sec || 0) / 60), d > new Date()]); }
    const lvl = (m) => (m === 0 ? 0 : m < 15 ? 1 : m < 30 ? 2 : m < 60 ? 3 : 4);
    const grp = (g, labels) => Object.entries(g).filter(([, v]) => v.n).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).map(([k, v]) =>
      html`<div class="skill"><span>${labels[k] || k}</span>${raw(bar(v.ok, v.n, v.ok / v.n >= 0.75 ? "var(--good)" : v.ok / v.n < 0.6 ? "var(--bad)" : ""))}<span class="muted small">${pct(v.ok, v.n)}% · ${v.n}</span></div>`).join("");
    const wk = (ts) => { const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1}`; };
    el.innerHTML = html`
      <h1>Thống kê</h1>
      <section class="today wide">
        <div class="stat"><b>${est ? est.score : "—"}</b><span>Listening ước lượng</span></div>
        <div class="stat"><b>${streak()}</b><span>ngày liên tiếp</span></div>
        <div class="stat"><b>${Math.round(tot.sec / 3600 * 10) / 10}</b><span>giờ học</span></div>
        <div class="stat"><b>${firstAll == null ? "—" : Math.round(firstAll * 100) + "%"}</b><span>đúng lần đầu (${allItems.length} câu)</span></div>
        <div class="stat"><b>${plays[1] ? (plays[0] / plays[1]).toFixed(1) : "—"}</b><span>lần nghe / câu chép</span></div>
        <div class="stat"><b>${tot.dict}</b><span>câu chép chính tả</span></div>
        <div class="stat"><b>${tot.sh}</b><span>lượt shadowing</span></div>
        <div class="stat"><b>${tot.rev}</b><span>lượt ôn thẻ</span></div>
      </section>

      <div class="card report" id="weekly">
        <h3>🗓 Báo cáo tuần <span class="muted small">${wk(R.from)} – ${wk(R.to)} · so với tuần trước</span></h3>
        <div class="today wide">
          <div class="stat"><b>${R.cur.active}/7${raw(delta(R.cur.active, R.prev.active))}</b><span>ngày học</span></div>
          <div class="stat"><b>${Math.round(R.cur.sec / 60)}${raw(delta(Math.round(R.cur.sec / 60), Math.round(R.prev.sec / 60)))}</b><span>phút</span></div>
          <div class="stat"><b>${R.firstAcc == null ? "—" : Math.round(R.firstAcc * 100) + "%"}${raw(delta(R.firstAcc == null ? null : Math.round(R.firstAcc * 100), R.firstAccPrev == null ? null : Math.round(R.firstAccPrev * 100), (x) => x + "%"))}</b><span>đúng lần đầu (${R.nFirst} câu mới)</span></div>
          <div class="stat"><b>${R.cur.dict ? pct(R.cur.dictOk, R.cur.dict) + "%" : "—"}</b><span>câu chép đúng 100% (${R.cur.dict})</span></div>
          <div class="stat"><b>${R.cur.playLines ? (R.cur.plays / R.cur.playLines).toFixed(1) : "—"}${raw(R.prev.playLines && R.cur.playLines ? delta(-(R.cur.plays / R.cur.playLines).toFixed(1), -(R.prev.plays / R.prev.playLines).toFixed(1), (x) => x.toFixed(1)) : "")}</b><span>lần nghe / câu</span></div>
          <div class="stat"><b>${R.cur.relisten ? pct(R.cur.relistenOk, R.cur.relisten) + "%" : "—"}</b><span>ôn lỗi sai (${R.cur.relisten})</span></div>
        </div>
        <div class="row3">
          <div><h4>💪 Điểm mạnh</h4>${raw(R.strengths.length ? R.strengths.map((g) => html`<p class="small">✓ ${g.label} <b>${Math.round(g.acc * 100)}%</b> <span class="muted">(${g.n} câu)</span></p>`).join("") : `<p class="muted small">Cần thêm dữ liệu (≥ 5 câu mỗi nhóm trong 4 tuần).</p>`)}</div>
          <div><h4>⚠ Điểm yếu</h4>${raw(R.weak.length ? R.weak.map((g) => html`<p class="small">✗ ${g.label} <b>${Math.round(g.acc * 100)}%</b> <span class="muted">(${g.n} câu)</span></p>`).join("") : `<p class="muted small">Chưa thấy nhóm nào dưới 70%.</p>`)}
            ${raw(R.errs.length ? html`<p class="small">Lỗi chép chính tả nhiều nhất: <b>${R.errs[0].label}</b> (${Math.round(R.errs[0].share * 100)}%)</p>` : "")}</div>
          <div><h4>👉 Gợi ý tuần tới</h4>${raw(R.reco.length ? R.reco.slice(0, 5).map((r) => html`<p class="small"><span class="muted">${r.why}:</span> ${raw(r.href ? html`<a href="${r.href}">${r.what}</a>` : esc(r.what))}</p>`).join("") : `<p class="muted small">Giữ nhịp hiện tại 👍</p>`)}</div>
        </div>
      </div>

      <div class="row2">
        <div class="card"><h3>📈 Listening ước lượng theo tuần ${raw(target ? html`<span class="muted small">· mục tiêu ${target}</span>` : "")}</h3>
          <div class="chart score-chart">${raw(series.map((x) => `<div class="col" title="Tuần đến ${wk(x.end)}: ${x.score ?? "chưa đủ dữ liệu"}${x.placement ? ` (${x.plSrc || "kiểm tra đầu vào"})` : ""}${x.ets ? " (điểm đề ETS)" : ""} · ${x.n} câu">
            ${x.score ? `<span class="${x.placement ? "alt" : x.ets ? "ets" : ""}" style="height:${(x.score / maxS) * 100}%"><i>${x.score}</i></span>` : ""}</div>`).join(""))}
            ${raw(target ? `<div class="target-line" style="bottom:${(target / maxS) * 100}%"></div>` : "")}</div>
          <div class="chart-x"><span>${wk(series[0].end)}</span><span>tuần này</span></div>
          <p class="muted small">${est ? `Hiện tại ≈ ${est.score} (${est.src}).` : ""} Ước lượng thô từ câu làm lần đầu trong 6 tuần (mô hình có tính xác suất đoán, sách khó hơn được tính nặng hơn) — không phải điểm ETS; cột xanh = điểm đề ETS thật (quy đổi). ${raw(etsLast ? html`Đề ETS gần nhất: <b>${etsLast.scaled}</b> (${new Date(etsLast.at).toLocaleDateString("vi-VN")}).` : "")} <a href="#/ets">Đề ETS</a> · <a href="#/placement">Kiểm tra đầu vào</a></p></div>
        <div class="card"><h3>📅 Lịch học 16 tuần</h3>
          <div class="heatmap">${raw(heat.map(([k, m, fut]) => `<span class="h${fut ? " fut" : " l" + lvl(m)}" title="${k}: ${m} phút"></span>`).join(""))}</div>
          <p class="muted small">Ô đậm = học nhiều phút hơn (0 · &lt;15 · &lt;30 · &lt;60 · ≥60 phút).</p></div>
      </div>
      ${raw(abilityCard)}

      <div class="row2">
        <div class="card"><h3>Độ chính xác theo dạng câu hỏi <span class="muted small">lần làm đầu</span></h3>
          ${raw(Object.keys(types).length ? grp(types, Insight.QTYPE) : `<p class="muted">Chưa có dữ liệu.</p>`)}</div>
        <div class="card"><h3>Theo Part TOEIC</h3>
          ${raw(Object.keys(parts).length ? grp(parts, Insight.PART) : `<p class="muted">Chưa có dữ liệu.</p>`)}
          <p class="muted small">Unit Tactics được gắn Part gần nhất (app/data/toeic_map.js); sách TOEIC theo Practice 1–3.</p></div>
      </div>

      <div class="row2">
        <div class="card"><h3>Loại lỗi khi chép chính tả <span class="muted small">${errTot} từ sai / ${S.errTok || 0} từ</span></h3>
          ${raw(errTot ? Object.entries(S.errs).sort((a, b) => b[1] - a[1]).map(([k, n]) => html`<div class="skill"><span>${Insight.ERR[k] || k}</span>${raw(bar(n, errTot, "var(--bad)"))}<span class="muted small">${pct(n, errTot)}%</span></div>`).join("")
            : `<p class="muted">Chưa có dữ liệu — làm tab Chép chính tả.</p>`)}</div>
        <div class="card"><h3>Tốc độ nghe hiểu</h3>
          ${raw(sp.buckets.map((x) => html`<div class="skill"><span>${x.label} từ/phút</span>${raw(x.n ? bar(Math.round(x.avg * 100), 100, x.avg >= 0.8 ? "var(--good)" : "") : `<div class="bar"></div>`)}<span class="muted small">${x.n ? Math.round(x.avg * 100) + "% · " + x.n : "—"}</span></div>`).join(""))}
          <p class="small">${raw(sp.max ? html`Bạn chép đúng ≥ 80% ở tốc độ tới <b>${sp.max.label} từ/phút</b>.` : "Chưa đủ dữ liệu (cần ≥ 5 câu mỗi mức, chép đúng ≥ 80% lần đầu).")}
            <span class="muted">Đề TOEIC thật khoảng 150–180 từ/phút.</span></p></div>
      </div>

      <div class="row2">
        <div class="card"><h3>Ghi nhớ</h3>
          <div class="skill"><span>Sổ lỗi sai</span><span>${relAll.filter((m) => !m.done).length} đang ôn · ${relAll.filter((m) => m.done).length} đã thuộc · ${Insight.relistenDue().length} đến hạn</span></div>
          <div class="skill"><span>Độ nhớ sau 7 ngày</span><span>${rs.r7.n ? `${Math.round(rs.r7.avg * 100)}% (lúc học ${Math.round(rs.r7.base * 100)}%, ${rs.r7.n} bài)` : "—"}</span></div>
          <div class="skill"><span>Độ nhớ sau 30 ngày</span><span>${rs.r30.n ? `${Math.round(rs.r30.avg * 100)}% (${rs.r30.n} bài)` : "—"}</span></div>
          <div class="skill"><span>Thẻ từ vựng nhớ khi ôn</span><span>${sr.rate == null ? "—" : Math.round(sr.rate * 100) + "%"} · ${sr.total} thẻ · ${sr.mature} thẻ nhớ lâu</span></div>
          <p class="muted small"><a href="#/relisten">Mở Sổ lỗi sai ›</a></p></div>
        <div class="card"><h3>Thi thử gần đây</h3>
          ${raw(S.exams.length ? S.exams.slice(-8).reverse().map((e) => { const b = Content.book(e.book); return html`<div class="skill"><span>${b ? b.title : e.book} · ${String(e.key)[0] === "T" ? "Testing " + String(e.key).slice(1) : Content.unitWord(e.book) + " " + e.key}</span>${raw(bar(e.ok, e.total))}<span class="muted small">${e.ok}/${e.total} · ${new Date(e.at).toLocaleDateString("vi-VN")}</span></div>`; }).join("")
            : `<p class="muted">Chưa thi thử. Mở bài Testing hoặc chuyên đề TOEIC rồi bấm ⏱ Thi thử.</p>`)}</div>
      </div>

      <div class="row2">
        <div class="card"><h3>Thời gian học 30 ngày (phút)</h3>
          <div class="chart">${days.map((k) => { const m = (S.days[k]?.sec || 0) / 60; return raw(`<div class="col" title="${k}: ${Math.round(m)} phút"><span style="height:${(m / maxMin) * 100}%"></span></div>`); })}</div>
          <div class="chart-x"><span>${days[0].slice(5)}</span><span>hôm nay</span></div></div>
        <div class="card"><h3>Thẻ đến hạn 14 ngày tới</h3>
          <div class="chart">${fc.map((n, i) => raw(`<div class="col" title="+${i} ngày: ${n} thẻ"><span class="alt" style="height:${(n / maxF) * 100}%"></span></div>`))}</div>
          <div class="chart-x"><span>hôm nay</span><span>+13</span></div></div>
      </div>
      <div class="card"><h3>Từ hay nghe sai khi chép chính tả</h3>
        ${missed.length ? raw(`<div class="chips">${missed.map(([w, c]) => html`<span class="chip" data-say="${w}">${w} <b>${c}</b></span>`).join("")}</div><p class="muted small">Bấm để nghe phát âm.</p>`)
          : raw(`<p class="muted">Chưa có dữ liệu.</p>`)}</div>`;
    $$("[data-say]", el).forEach((c) => (c.onclick = () => Player.speak(c.dataset.say)));
    void items4; void signed;
  };

  // ---------------- Cài đặt ----------------
  Views.settings = async (p, el) => {
    const s = Store.settings;
    const voices = (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter((v) => /^en/i.test(v.lang));
    const me = Auth.current();
    el.innerHTML = html`
      <h1>Cài đặt</h1>
      <div class="card form" id="acc">
        <h3>👤 Tài khoản: ${me.id} <span class="tag">${me.role === "admin" ? "quản trị" : "người học"}</span></h3>
        <p class="muted small">Tiến độ, lộ trình, thống kê và cài đặt được lưu riêng cho tài khoản này (trên trình duyệt của máy này).</p>
        <div class="row">
          <input type="password" id="a-old" placeholder="Mật khẩu hiện tại" autocomplete="current-password">
          <input type="password" id="a-new" placeholder="Mật khẩu mới (≥ 6 ký tự)" autocomplete="new-password">
          <input type="password" id="a-new2" placeholder="Nhập lại mật khẩu mới" autocomplete="new-password">
          <button class="btn" id="a-change">Đổi mật khẩu</button>
          <button class="btn danger" id="a-logout">Đăng xuất</button>
        </div>
      </div>
      ${raw(me.role === "admin" ? html`<div class="card" id="adm">
        <h3>🔑 Quản lý tài khoản</h3>
        <table class="users"><thead><tr><th>Tài khoản</th><th>Tên</th><th>Vai trò</th><th></th></tr></thead><tbody>
          ${Auth.list().map((u) => raw(html`<tr><td><b>${u.id}</b></td><td>${u.name}</td><td>${u.role === "admin" ? "quản trị" : "người học"}</td>
            <td><button class="mini" data-reset-pw="${u.id}">Đặt lại mật khẩu</button>
            ${raw(u.id !== me.id ? html`<button class="mini" data-del-user="${u.id}">Xoá</button>` : "")}</td></tr>`))}
        </tbody></table>
        <div class="row">
          <input type="text" id="n-id" placeholder="tên đăng nhập (vd: lan.nguyen)">
          <input type="text" id="n-name" placeholder="Tên hiển thị">
          <select id="n-role"><option value="user">người học</option><option value="admin">quản trị</option></select>
          <button class="btn" id="n-add">Thêm tài khoản</button>
        </div>
        <p class="muted small">Tài khoản mới và mật khẩu đặt lại dùng mật khẩu mặc định <b>${Auth.DEFAULT_PASSWORD}</b> — nhắc người dùng đổi sau khi đăng nhập.</p>
      </div>` : "")}
      <div class="card form">
        <label>Số thẻ từ vựng mới mỗi ngày <input type="number" id="s-new" min="0" max="200" value="${s.newPerDay}"></label>
        <label>Giọng đọc từ vựng (giọng máy)
          <select id="s-voice"><option value="">Mặc định (en-US)</option>${voices.map((v) => raw(html`<option ${v.name === s.voice ? "selected" : ""}>${v.name}</option>`))}</select>
          <button class="btn ghost" id="s-test">🔈 Thử</button></label>
        <label><input type="checkbox" id="s-auto" ${s.autoPlay ? "checked" : ""}> Tự phát audio khi sang câu mới (chép chính tả)</label>
      </div>
      <div class="card">
        <h3>Sao lưu dữ liệu</h3>
        <p class="muted">Tiến độ lưu trong trình duyệt trên máy này. Nếu xoá dữ liệu duyệt web hoặc đổi trình duyệt sẽ mất — hãy xuất file định kỳ.</p>
        <div class="actions">
          <button class="btn" id="s-export">⬇ Xuất file sao lưu</button>
          <label class="btn ghost">⬆ Nhập file sao lưu<input type="file" id="s-import" accept=".json" hidden></label>
          <button class="btn danger" id="s-reset">Xoá toàn bộ tiến độ</button>
        </div>
      </div>
      <div class="card muted small">
        <h3>Phím tắt</h3>
        <p><kbd>Ctrl</kbd>+<kbd>Space</kbd> nghe lại đoạn · <kbd>Ctrl</kbd>+<kbd>.</kbd> phát/dừng · <kbd>Ctrl</kbd>+<kbd>←</kbd> lùi 3 giây ·
        <kbd>Enter</kbd> kiểm tra / sang câu sau (chép chính tả, shadowing) · Chép chính tả: <kbd>Ctrl</kbd>+<kbd>↓</kbd> (hoặc <kbd>Ctrl</kbd>+<kbd>Enter</kbd>) câu sau, <kbd>Ctrl</kbd>+<kbd>↑</kbd> câu trước ·
        Shadowing: <kbd>←</kbd>/<kbd>→</kbd> câu trước/sau · Ôn thẻ: <kbd>Space</kbd> lật thẻ, <kbd>1</kbd>–<kbd>4</kbd> chấm điểm.
        Khi đang thi, các phím nghe lại / tua bị khoá.</p>
      </div>`;
    $("#a-change", el).onclick = () => {
      const o = $("#a-old", el).value, n1 = $("#a-new", el).value, n2 = $("#a-new2", el).value;
      if (n1 !== n2) return U.toast("Hai lần nhập mật khẩu mới không giống nhau");
      try { Auth.changePassword(o, n1); U.toast("Đã đổi mật khẩu"); ["#a-old", "#a-new", "#a-new2"].forEach((x) => ($(x, el).value = "")); }
      catch (e) { U.toast(e.message); }
    };
    $("#a-logout", el).onclick = () => { if (confirm("Đăng xuất?")) { Auth.logout(); location.hash = "#/"; location.reload(); } };
    if (me.role === "admin") {
      $("#n-add", el).onclick = () => {
        try { Auth.addUser($("#n-id", el).value, $("#n-name", el).value, $("#n-role", el).value); U.toast("Đã thêm tài khoản"); route(); }
        catch (e) { U.toast(e.message); }
      };
      $$("[data-reset-pw]", el).forEach((b) => (b.onclick = () => {
        const self = b.dataset.resetPw === me.id;
        if (!confirm(`Đặt lại mật khẩu của ${b.dataset.resetPw} về mặc định?${self ? "\n\nĐây là tài khoản bạn đang dùng: bạn sẽ bị đăng xuất và phải đăng nhập lại bằng mật khẩu mặc định." : ""}`)) return;
        try { Auth.resetPassword(b.dataset.resetPw); U.toast("Đã đặt lại mật khẩu"); if (b.dataset.resetPw === me.id) location.reload(); }
        catch (e) { U.toast(e.message); }
      }));
      $$("[data-del-user]", el).forEach((b) => (b.onclick = () => {
        if (!confirm(`Xoá tài khoản ${b.dataset.delUser}? (Dữ liệu học của tài khoản này vẫn còn trong trình duyệt, tạo lại cùng tên sẽ thấy lại.)`)) return;
        try { Auth.removeUser(b.dataset.delUser); U.toast("Đã xoá"); route(); } catch (e) { U.toast(e.message); }
      }));
    }
    $("#s-new", el).onchange = (e) => Store.setSetting("newPerDay", Math.max(0, parseInt(e.target.value) || 0));
    $("#s-voice", el).onchange = (e) => Store.setSetting("voice", e.target.value);
    $("#s-test", el).onclick = (e) => { e.preventDefault(); Player.speak("When did you get here? It's on August sixteenth."); };
    $("#s-auto", el).onchange = (e) => Store.setSetting("autoPlay", e.target.checked);
    $("#s-export", el).onclick = () => Store.exportFile();
    $("#s-import", el).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { await Store.importFile(f); U.toast("Đã nhập dữ liệu"); setTimeout(() => location.reload(), 600); }
      catch (err) { U.toast(err.message); }
    };
    $("#s-reset", el).onclick = () => { if (confirm("Xoá toàn bộ tiến độ học? Không thể hoàn tác (trừ khi bạn có file sao lưu).")) { Store.reset(); location.reload(); } };
    if (window.speechSynthesis && !voices.length) speechSynthesis.onvoiceschanged = () => location.hash === "#/settings" && route();
  };

  // ---------------- Đăng nhập ----------------
  Views.login = async (p, el) => {
    const expired = Auth.takeExpired();
    el.innerHTML = html`<div class="login">
      <div class="card login-card">
        <div class="login-logo">🎧</div>
        <h1>ListenPath</h1>
        <p class="muted">Lộ trình luyện nghe tiếng Anh &amp; TOEIC — đăng nhập để học</p>
        <form id="lg-form" autocomplete="on">
          <label>Tài khoản <input type="text" id="lg-user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
          <label>Mật khẩu <input type="password" id="lg-pass" autocomplete="current-password" required></label>
          ${raw(expired ? html`<div class="lg-note" id="lg-expired">⏰ Phiên đăng nhập đã quá 24 giờ — vui lòng đăng nhập lại. Tiến độ học vẫn được giữ nguyên.</div>` : "")}
          <div class="lg-err" id="lg-err"></div>
          <button class="btn big" type="submit" id="lg-btn">Đăng nhập</button>
        </form>
        <p class="muted small">Tiến độ học lưu riêng theo từng tài khoản trên trình duyệt này.</p>
      </div></div>`;
    if (expired) { $("#lg-user", el).value = expired; $("#lg-pass", el).focus(); } else $("#lg-user", el).focus();
    $("#lg-form", el).onsubmit = (e) => {
      e.preventDefault();
      $("#lg-btn", el).disabled = true; $("#lg-err", el).textContent = "";
      setTimeout(() => {
        if (Auth.login($("#lg-user", el).value, $("#lg-pass", el).value)) { location.reload(); return; }
        $("#lg-err", el).textContent = "Sai tài khoản hoặc mật khẩu";
        $("#lg-btn", el).disabled = false; $("#lg-pass", el).select();
      }, 20);
    };
  };

  // ---------------- Khởi động ----------------
  document.addEventListener("DOMContentLoaded", async () => {
    // index.html cũ (bộ nhớ đệm điện thoại) chưa có thẻ script của module mới → tự nạp, rồi vẽ lại trang nếu đang ở trang đó
    if (!window.AiCoach) { const sc = document.createElement("script"); sc.src = "app/js/aicoach.js"; sc.onload = () => { if (/^#\/ai$/.test(location.hash)) route(); }; document.head.appendChild(sc); }
    const me = Auth.current();
    if (!me) { document.body.classList.add("logged-out"); return Views.login({}, $("#view")); }
    $("#userbox").innerHTML = html`<a href="#/settings" class="user-chip" title="Tài khoản và cài đặt">👤 ${me.id}</a>
      <button class="mini" id="logout-btn" title="Đăng xuất">⎋</button>`;
    $("#logout-btn").onclick = () => { if (confirm("Đăng xuất?")) { Auth.logout(); location.hash = "#/"; location.reload(); } };
    Player.mountBar();
    if (!Content.books.length) { $("#view").innerHTML = `<div class="card error">Không tải được danh mục sách (thiếu file app/data/manifest.js). Hãy chép lại đầy đủ thư mục app/ của web.</div>`; return; }
    await Content.loadAll();
    route();
    // phiên quá 24 giờ trong lúc đang mở web → về màn đăng nhập (đợi làm xong bài thi nếu đang thi)
    const checkSession = () => { if (!Auth.current() && !document.body.classList.contains("exam-mode")) location.reload(); };
    setInterval(checkSession, 60e3);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); });
  });
})();
