// Phiên ôn từ vựng theo SRS. Ba kiểu thẻ luân phiên:
//   en-vi : thấy từ tiếng Anh -> nhớ nghĩa
//   listen: nghe từ (giọng máy) -> gõ lại
//   vi-en : thấy nghĩa tiếng Việt -> gõ từ tiếng Anh
(function () {
  const { html, raw, esc, $, $$ } = U;
  const MODES = ["en-vi", "listen", "vi-en"];
  const LABEL = { "en-vi": "Nhớ nghĩa", listen: "Nghe & gõ", "vi-en": "Việt → Anh" };
  const plain = (w) => w.replace(/\s*\(.*?\)/g, "").trim();
  const variants = (w) => [w, plain(w), w.replace(/[()]/g, "")];

  Views.review = async (p, el) => {
    await Content.loadAll();
    const enabled = Content.allVocab().filter((v) => SRS.isEnabled(v.book, v.unit));
    if (!enabled.length) {
      const lu = Store.data.lastUnit || { book: "basic", n: 1 };
      const lb = Content.book(lu.book);
      el.innerHTML = html`<h1>🧠 Ôn từ vựng</h1><div class="card vocab-pick"><p>Chưa có từ nào trong hộp ôn tập.</p>
        <p><button class="btn" id="vp-add">＋ Đưa từ vựng ${lb.title} · ${Content.unitWord(lu.book)} ${lu.n} vào ôn tập</button></p>
        <p class="muted small">Hoặc chọn unit khác (mở tab 🧠 Từ vựng của unit đó để xem từ rồi bấm <b>Đưa vào ôn tập</b>):</p>
        ${raw(Content.books.map((b) => {
          const us = b.units.filter((u) => Content.hasContent(b.id, u.n));
          return us.length ? html`<details ${b.id === lu.book ? "open" : ""}><summary>${b.title} (${us.length})</summary><div class="units">${raw(us.map((u) =>
            html`<a class="btn ghost small-btn" href="#/book/${b.id}/unit/${u.n}/vocab">${Content.unitWord(b.id)} ${u.n}: ${u.title}</a>`).join(""))}</div></details>` : "";
        }).join(""))}</div>`;
      $("#vp-add", el).onclick = async () => { SRS.setEnabled(lu.book, lu.n, true); App.updateNavBadge(); window.dispatchEvent(new HashChangeEvent("hashchange")); };
      return;
    }
    const now = Date.now();
    const st = SRS.stats(enabled);
    const learning = [], reviews = [], news = [];
    for (const v of enabled) {
      const c = Store.data.srs[v.id];
      if (!c || c.state === "new") news.push(v);
      else if (c.due <= now) (c.state === "review" ? reviews : learning).push(v);
    }
    const queue = [...learning];
    const rv = U.shuffle(reviews), nw = news.slice(0, st.newToday);
    // xen kẽ: 1 thẻ mới sau mỗi 3 thẻ ôn
    while (rv.length || nw.length) { queue.push(...rv.splice(0, 3)); if (nw.length) queue.push(nw.shift()); }
    const later = [];   // thẻ đang học, đến hạn lại trong phiên
    const done = { n: 0, again: 0 };
    let card, mode, revealed = false, typedOk = null;

    const lookupUnit = (v) => Content.get(v.book, v.unit);
    function next(early = false) {
      const t = Date.now();
      later.sort((a, b) => Store.data.srs[a.id].due - Store.data.srs[b.id].due);
      if (later.length && (Store.data.srs[later[0].id].due <= t || (!queue.length && early))) card = later.shift();
      else card = queue.shift();
      if (!card) return finish();
      const c = Store.data.srs[card.id];
      mode = !c || c.state === "new" ? "en-vi" : MODES[(c.reps || 0) % 3];
      if (mode !== "en-vi" && c && c.state === "learning" && c.reps < 2) mode = "en-vi";
      revealed = false; typedOk = null;
      draw();
    }

    function finish() {
      if (later.length) {
        const wait = Store.data.srs[later[0].id].due - Date.now();
        el.innerHTML = html`<h1>Ôn từ vựng</h1><div class="card center">
          <p>Đã ôn ${done.n} lượt. Còn <b>${later.length}</b> thẻ đang học, đến hạn lại sau ${SRS.fmtIvl(Math.max(60e3, wait))}.</p>
          <button class="btn" id="r-early">Học tiếp ngay</button> <a class="btn ghost" href="#/">Về trang chủ</a></div>`;
        $("#r-early", el).onclick = () => next(true);
        return;
      }
      el.innerHTML = html`<h1>Ôn từ vựng</h1><div class="card center"><h2>🎉 Xong phiên ôn hôm nay!</h2>
        <p>${done.n} lượt · ${done.again} lần quên.</p>
        <p class="muted">Thẻ tiếp theo sẽ đến hạn theo lịch. Hãy quay lại vào ngày mai.</p>
        ${raw((() => { const fc = SRS.forecast(14), mx = Math.max(1, ...fc); return `<h4>Thẻ đến hạn 14 ngày tới</h4><div class="chart">${fc.map((n, i) => `<div class="col" title="+${i} ngày: ${n} thẻ"><span class="alt" style="height:${(n / mx) * 100}%"></span></div>`).join("")}</div><div class="chart-x"><span>hôm nay</span><span>+13</span></div>`; })())}
        <a class="btn" href="#/">Về trang chủ</a> <a class="btn ghost" href="#/stats">Xem thống kê</a></div>`;
      App.updateNavBadge();
    }

    function playExample() {
      const u = lookupUnit(card), ln = u && card.ex && card.ex.line && u._lines[card.ex.line];
      if (ln) U.playLine(ln); else Player.speak(card.ex ? card.ex.text : plain(card.w));
    }

    function draw() {
      const c = Store.data.srs[card.id] || { state: "new" };
      const u = lookupUnit(card) || { title: "" }, b = Content.book(card.book) || { title: card.unitLabel || card.book };
      const remain = queue.length + later.length + 1;
      const front = mode === "en-vi" ? html`<div class="w">${card.w}</div><div class="muted">${card.ipa || ""} ${card.pos ? "· " + card.pos : ""}</div>`
        : mode === "listen" ? html`<div class="w muted">🔈 ?</div><div class="muted">Gợi ý nghĩa: ${card.vi}</div>`
          : html`<div class="w vi">${card.vi}</div><div class="muted">${card.pos || ""}</div>`;
      const typing = mode !== "en-vi";
      el.innerHTML = html`
        <div class="review-top"><span>Còn <b>${remain}</b> thẻ · đã ôn ${done.n}</span>
          <span class="muted small">${card.unitLabel ? card.unitLabel : `${b.title} · ${Content.unitWord(b.id)} ${card.unit}: ${u.title}`} · ${LABEL[mode]} · ${{ new: "thẻ mới", learning: "đang học", relearning: "học lại", review: "ôn tập" }[c.state] || ""}</span></div>
        <div class="card flash ${revealed ? "revealed" : ""}">
          <div class="front">${raw(front)}
            <div class="row-btns"><button class="btn ghost" id="r-say">🔈 Nghe từ</button>${raw(card.ex ? `<button class="btn ghost" id="r-ex">▶ Nghe câu ví dụ</button>` : "")}</div>
            ${raw(typing && !revealed ? `<input id="r-type" class="type" placeholder="Gõ từ tiếng Anh rồi Enter…" autocomplete="off" spellcheck="false">` : "")}
          </div>
          ${raw(revealed ? html`<div class="back">
            ${raw(typedOk != null ? html`<div class="verdict ${typedOk ? "good" : "low"}">${typedOk ? "✓ Đúng" : "✗ Chưa đúng"}${raw(typedOk ? "" : html` — bạn gõ: <s>${$("#r-type")?.value || ""}</s>`)}</div>` : "")}
            <div class="w">${card.w} <span class="muted small">${card.ipa || ""}</span></div>
            <div class="vi">${card.vi}</div>
            ${raw(card.ex ? html`<p class="ex">“${card.ex.text}”</p>` : "")}
          </div>
          <div class="grades">${SRS.preview(c).map((ivl, i) => raw(html`<button class="grade g${i + 1} ${typedOk != null && ((typedOk && i === 2) || (!typedOk && i === 0)) ? "suggest" : ""}" data-g="${i + 1}">
            <b>${["Quên", "Khó", "Được", "Dễ"][i]}</b><span>${ivl}</span><kbd>${i + 1}</kbd></button>`))}</div>`
            : html`<div class="center"><button class="btn big" id="r-show">${typing ? "Kiểm tra" : "Lật thẻ"} <span class="muted small">${typing ? "Enter" : "Space"}</span></button></div>`)}
        </div>`;
      $("#r-say", el).onclick = () => Player.speak(plain(card.w));
      $("#r-ex", el) && ($("#r-ex", el).onclick = playExample);
      $("#r-show", el) && ($("#r-show", el).onclick = reveal);
      $$(".grade", el).forEach((g) => (g.onclick = () => grade(+g.dataset.g)));
      const inp = $("#r-type", el);
      if (inp) { inp.focus(); inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); reveal(); } }; }
      if (!revealed && (mode === "listen" || (mode === "en-vi" && c.state === "new"))) Player.speak(plain(card.w));
    }

    let typedValue = "";
    function reveal() {
      if (revealed) return;
      const inp = $("#r-type", el);
      if (inp) { typedValue = inp.value; typedOk = U.matchAnswer(typedValue, variants(card.w)); }
      revealed = true;
      draw();
      if (typedOk === false) { const s = $(".verdict s", el); if (s) s.textContent = typedValue || "(trống)"; }
      if (mode !== "listen") Player.speak(plain(card.w));
    }
    function grade(g) {
      SRS.answer(card.id, g, { book: card.book, unit: card.unit });
      done.n++; if (g === 1) done.again++;
      const c = Store.data.srs[card.id];
      if (c.state !== "review" && c.due - Date.now() < 30 * 60e3) later.push(card);
      App.updateNavBadge();
      next();
    }

    const onKey = (e) => {
      if (!location.hash.startsWith("#/review") || e.ctrlKey || e.altKey) return;
      if (e.target.tagName === "INPUT") return;
      if (!revealed && (e.code === "Space" || e.key === "Enter")) { e.preventDefault(); reveal(); }
      else if (revealed && /^[1-4]$/.test(e.key)) { e.preventDefault(); grade(+e.key); }
    };
    document.addEventListener("keydown", onKey);
    next();
    return () => document.removeEventListener("keydown", onKey);
  };
})();
