// 👩‍🏫 Cô giáo ListenPath — giáo viên ảo (luật cố định, không gọi AI, chạy offline):
//   • Mỗi lần mở web (1 lần / phiên trình duyệt): hộp "Cô nhắn" — chào, nhận xét buổi trước, việc cần làm hôm nay, điểm yếu, mẹo học.
//   • Sau mỗi buổi học (rời trang học khi đã làm ≥ 5 hoạt động, hoặc nộp 1 bài thi): bảng "Nhận xét" — đã làm gì, đúng bao nhiêu,
//     điểm mạnh/yếu trong buổi, lỗi chép chính tả hay gặp, nhắc việc tiếp theo.
//   • Trang #/teacher: thư của cô hôm nay + khối 🤖 Nhờ AI nhận xét sâu (aicoach.js) + sổ nhận xét các buổi.
// Dữ liệu: Store.data.teacher = {notes: [{at, from, to, stats, lines[], next?}], mark, greetDay}; cài đặt Store.settings.teacher ("on" | "quiet").
(function () {
  const { html, raw, esc, $ } = U;
  const DAY = 864e5, MIN_ACTS = 5;
  const T = () => (Store.data.teacher = Store.data.teacher || { notes: [], mark: Date.now() });
  const on = () => (Store.settings.teacher || "on") === "on";
  const name = () => { const u = Auth.current(); return u ? u.name || u.id : "em"; };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
  const dayNo = (t = Date.now()) => Math.floor((t - new Date().getTimezoneOffset() * 6e4) / DAY);

  // ---------------- Đọc nhật ký hoạt động ----------------
  const ETS_TAG = () => (window.Ets ? Ets.TAG : {});
  function tagOfRef(kind, ref) {
    try {
      if (kind === "etsr" && window.EtsR) { const r = EtsR.resolve(ref); return r && r.q ? { tag: r.q.tag, label: EtsR.TAG[r.q.tag], sk: "R" } : null; }
      if (kind === "ets" && window.Ets) {
        const [b, n, qn] = String(ref).split(":"); const d = Ets.tests && Ets.tests[`${b}:${n}`];
        const q = d && d._q[+qn]; return q ? { tag: q.tag, label: ETS_TAG()[q.tag], sk: "L", part: q.part } : null;
      }
    } catch (e) { /* bỏ qua */ }
    return null;
  }
  // Tổng hợp hoạt động trong [from, to]
  function summarize(from, to = Date.now()) {
    const L = (Store.data.log || []).filter((x) => x.at > from && x.at <= to);
    const s = { n: L.length, quiz: [0, 0], dict: [], ets: [0, 0], etsr: [0, 0], srs: [0, 0], shadow: [], relisten: [0, 0], p2: [0, 0], wrongTags: {}, from, to };
    s.why = {}; s.loops = 0;
    for (const x of L) {
      if (x.kind === "why") { s.why[x.ok] = (s.why[x.ok] || 0) + 1; s.n--; continue; }
      if (x.kind === "loop") { s.loops++; continue; }
      if (x.kind === "dict") s.dict.push(+x.ok || 0);
      else if (x.kind === "shadow") s.shadow.push(+x.ok || 0);
      else if (x.kind === "srs") { s.srs[1]++; if (+x.ok > 1) s.srs[0]++; }
      else if (s[x.kind]) {
        s[x.kind][1]++; if (x.ok) s[x.kind][0]++;
        if (!x.ok && (x.kind === "ets" || x.kind === "etsr")) {
          const t = tagOfRef(x.kind, x.ref);
          if (t && t.label) (s.wrongTags[t.label] = s.wrongTags[t.label] || { n: 0, sk: t.sk, tag: t.tag }).n++;
        }
      }
    }
    s.answered = s.quiz[1] + s.ets[1] + s.etsr[1] + s.relisten[1] + s.p2[1];
    s.correct = s.quiz[0] + s.ets[0] + s.etsr[0] + s.relisten[0] + s.p2[0];
    s.dictAvg = s.dict.length ? Math.round(s.dict.reduce((a, b) => a + b, 0) / s.dict.length) : null;
    s.shadowAvg = s.shadow.length ? Math.round(s.shadow.reduce((a, b) => a + b, 0) / s.shadow.length) : null;
    s.min = Math.round((to - from) / 6e4);
    return s;
  }

  // ---------------- Nhận xét 1 buổi ----------------
  function comment(s, errDiff) {
    const lines = [], seed = s.to;
    const done = [];
    if (s.quiz[1]) done.push(`${s.quiz[1]} câu bài nghe (đúng ${s.quiz[0]})`);
    if (s.ets[1]) done.push(`${s.ets[1]} câu ETS Listening (đúng ${s.ets[0]})`);
    if (s.etsr[1]) done.push(`${s.etsr[1]} câu ETS Reading (đúng ${s.etsr[0]})`);
    if (s.dict.length) done.push(`${s.dict.length} câu chép chính tả (TB ${s.dictAvg}%)`);
    if (s.shadow.length) done.push(`${s.shadow.length} câu shadowing (TB ${s.shadowAvg}%)`);
    if (s.loops) done.push(`${s.loops} vòng nghe 5 bước`);
    if (s.srs[1]) done.push(`${s.srs[1]} lượt ôn thẻ từ (nhớ ${pct(s.srs[0], s.srs[1])}%)`);
    if (s.relisten[1]) done.push(`${s.relisten[1]} câu Sổ lỗi sai (đúng ${s.relisten[0]})`);
    if (s.p2[1]) done.push(`${s.p2[1]} câu phản xạ Part 2 (đúng ${s.p2[0]})`);
    if (done.length) lines.push({ t: "info", x: `Buổi này em đã làm: ${done.join(" · ")}.` });

    const acc = s.answered ? s.correct / s.answered : null;
    if (acc != null && s.answered >= 5) {
      if (acc >= 0.9) lines.push({ t: "good", x: pick([`Xuất sắc! Đúng ${pct(s.correct, s.answered)}% — bài này đã dễ với em rồi, lần sau cô muốn em thử mức khó hơn hoặc chế độ "Như thi thật" (nghe 1 lần).`, `Rất tốt, ${pct(s.correct, s.answered)}% đúng. Em có thể tăng tốc độ phát lên 1.1x để luyện tai nhanh hơn.`], seed) });
      else if (acc >= 0.75) lines.push({ t: "good", x: pick([`Tốt lắm, đúng ${pct(s.correct, s.answered)}%. Mấy câu sai em mở lời thoại, nghe lại đúng đoạn ▶ chứa đáp án nhé.`, `Kết quả ổn định (${pct(s.correct, s.answered)}%). Cô khuyên em chép chính tả 2–3 câu chứa đáp án của các câu sai để nhớ lâu.`], seed) });
      else if (acc >= 0.55) lines.push({ t: "warn", x: pick([`Đúng ${pct(s.correct, s.answered)}% — đang ở vùng luyện tốt nhất. Trước khi nghe, em đọc kỹ câu hỏi và gạch từ khoá; sai câu nào thì nghe lại đoạn đó 2 lần.`, `${pct(s.correct, s.answered)}% là mức vừa sức. Em đừng nản: xem lời thoại các câu sai, đánh dấu chỗ không nghe ra rồi shadowing đúng câu đó.`], seed) });
      else lines.push({ t: "bad", x: pick([`Buổi này hơi khó với em (${pct(s.correct, s.answered)}% đúng). Không sao cả! Lần sau em nghe lần 1 không áp lực, lần 2 mới làm bài, hoặc lùi về bài dễ hơn một chút.`, `Chỉ ${pct(s.correct, s.answered)}% đúng — dấu hiệu bài đang vượt sức. Cô gợi ý: giảm tốc độ 0.9x, đọc lời thoại sau lần nghe đầu, rồi làm lại bài vào ngày mai.`], seed) });
    }
    const wt = Object.entries(s.wrongTags).sort((a, b) => b[1].n - a[1].n);
    if (wt.length && wt[0][1].n >= 2) {
      const [label, v] = wt[0];
      lines.push({ t: "warn", x: `Em sai nhiều nhất ở dạng <b>${esc(label)}</b> (${v.n} câu).${window.Ets && v.sk === "L" && Ets.RECO[v.tag] ? " " + esc(Ets.RECO[v.tag]) : ""}`, href: v.sk === "R" ? `#/ability/read/train/${v.tag}` : `#/ability/train/${v.tag}`, cta: "Luyện dạng này" });
    }
    if (s.dictAvg != null && s.dict.length >= 3) {
      if (s.dictAvg >= 90) lines.push({ t: "good", x: `Chép chính tả rất chắc (${s.dictAvg}%). Thử chế độ "Gõ cả câu" hoặc nghe 1.1x để nâng độ khó.` });
      else if (s.dictAvg < 70) lines.push({ t: "warn", x: `Chép chính tả mới đạt ${s.dictAvg}%. Em nghe từng cụm 3–4 từ, bấm Ctrl+Space để nghe lại, đừng đoán cả câu một lúc.` });
    }
    const ERR = window.Insight ? Insight.ERR : {};
    const ed = Object.entries(errDiff || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const etot = ed.reduce((a, [, n]) => a + n, 0);
    if (ed.length && etot >= 4) {
      const [k, n] = ed[0];
      const tip = { number: "Khi nghe số, em nhẩm lại ngay bằng tiếng Anh; chú ý -teen / -ty (fifteen ≠ fifty).", ending: "Âm cuối -s/-ed thường đọc rất nhẹ — để ý chủ ngữ số nhiều và thì quá khứ để đoán đúng.", spelling: "Em nghe ra nhưng viết sai: cô khuyên thêm những từ này vào ôn thẻ và gõ lại 3 lần.", contraction: "Dạng rút gọn (I'll, don't, gonna…) — luyện shadowing những câu này cho quen miệng thì sẽ quen tai.", func: "Từ chức năng (a, the, of, to) bị nuốt âm — nghe 0.75x và để ý ngữ pháp câu để điền lại.", content: "Có từ nội dung em không nghe ra: tra nghĩa, đọc to 3 lần, rồi nghe lại câu đó.", name: "Tên riêng thì không cần lo lắm — tập trung vào nội dung chính." }[k] || "";
      lines.push({ t: "warn", x: `Lỗi chép chính tả nhiều nhất: <b>${esc(ERR[k] || k)}</b> (${pct(n, etot)}% số lỗi). ${tip}` });
    }
    if (s.shadowAvg != null && s.shadow.length >= 3) lines.push({ t: s.shadowAvg >= 80 ? "good" : "warn", x: s.shadowAvg >= 80 ? `Shadowing ${s.shadowAvg}% — phát âm rõ, máy nhận ra hầu hết. Tiếp tục nói đè cùng audio để bắt nhịp nhé.` : `Shadowing ${s.shadowAvg}%: em nói chậm lại một chút, nhấn rõ từ nội dung, nghe bản ghi A/B để so với giọng gốc.` });
    if (s.srs[1] >= 10 && pct(s.srs[0], s.srs[1]) < 70) lines.push({ t: "warn", x: `Ôn thẻ mới nhớ ${pct(s.srs[0], s.srs[1])}%: em bớt thẻ mới mỗi ngày (Cài đặt) và đọc to câu ví dụ khi ôn.` });
    const whyN = Object.entries(s.why || {}).sort((a, b) => b[1] - a[1]);
    if (whyN.length && whyN[0][1] >= 2 && U.WHY[whyN[0][0]]) lines.push({ t: "warn", x: `Buổi này em ghi ${whyN[0][1]} câu sai vì <b>${U.WHY[whyN[0][0]][1].toLowerCase()}</b>. ${esc(U.WHY[whyN[0][0]][2])}` });
    try {
      const gs = window.AiCoach ? AiCoach.goalStatus().filter((g) => g.v != null && !g.few) : [];
      if (gs.length) lines.push({ t: gs.every((g) => g.met) ? "good" : "info", x: `🏁 Mục tiêu tuần của gia sư AI: ${gs.slice(0, 3).map((g) => `${esc(g.text)} — hiện <b>${esc(g.label)}</b>${g.met ? " ✅ đạt rồi" : ` (cần ${esc(g.goal)})`}`).join(" · ")}` });
    } catch (e) { console.error(e); }
    if (!lines.some((l) => l.t !== "info")) lines.push({ t: "good", x: pick(["Cảm ơn em đã chăm chỉ hôm nay. Học đều mỗi ngày quan trọng hơn học dồn!", "Một buổi học gọn gàng. Ngày mai mình tiếp tục nhé!"], seed) });
    return lines;
  }

  // Việc nên làm tiếp (ưu tiên: ôn đến hạn → lộ trình → bước tiếp theo theo năng lực → học tiếp unit)
  // Ôn bài cũ — nhắc mỗi lần vào, theo thứ tự ưu tiên (đều là việc "đến hạn", để lâu thì mất công học trước):
  //  1. thẻ từ vựng đến hạn (SRS) · 2. câu từng sai đến hạn (Sổ lỗi sai hôm sau → 3 → 7 → 21 → 60 ngày, gồm câu chép < 70%)
  //  3. bài học xong 7/30 ngày cần kiểm tra lại độ nhớ · 4. bài Testing của nhóm 4 unit vừa học xong mà chưa làm
  function reviewSteps() {
    const out = [];
    try {
      const st = SRS.stats(Content.allVocab().filter((v) => SRS.isEnabled(v.book, v.unit)));
      const nCard = st.due + st.learning;
      if (nCard) out.push({ k: "srs", min: Math.max(2, Math.round(nCard / 6)), x: `Ôn <b>${nCard}</b> thẻ từ vựng đến hạn — để quá hạn em sẽ quên nhanh hơn.`, href: "#/review", cta: "Ôn thẻ" });
      const rel = Insight.relistenDue().length, ret = Insight.retentionDue().length;
      if (rel) out.push({ k: "rel", min: Math.max(2, Math.round(rel * 0.7)), x: `Làm lại <b>${rel}</b> câu từng sai đã đến hạn (Sổ lỗi sai) — cách tăng điểm nhanh nhất.`, href: "#/relisten", cta: "Sổ lỗi sai" });
      if (ret) out.push({ k: "ret", min: ret * 3, x: `<b>${ret}</b> bài em học xong cách đây 7 hoặc 30 ngày — làm lại 4 câu mỗi bài để kiểm tra còn nhớ không.`, href: "#/relisten", cta: "Kiểm tra độ nhớ" });
      const done = Store.data.unitDone || {};
      for (const b of Content.books) {
        if (b.kind === "topics" || !b.tests || !b.tests.length) continue;
        const span = (t) => { const [x, y] = t.units || []; return x ? Array.from({ length: (y || x) - x + 1 }, (_, i) => x + i) : []; };
        const t = b.tests.find((t) => span(t).length && span(t).every((n) => done[`${b.id}:${n}`]) && !(Content.unitProgress(b.id, "T" + t.n)?.done));
        if (t) { out.push({ k: "test", min: 20, x: `Em đã học xong ${b.title} Unit ${t.units[0]}–${t.units[t.units.length - 1]}: làm bài <b>Testing ${t.n}</b> để ôn cả nhóm theo dạng đề.`, href: `#/book/${b.id}/test/${t.n}`, cta: "Làm Testing" }); break; }
      }
    } catch (e) { console.error(e); }
    return out;
  }
  const reviewHtml = (rv) => rv && rv.length ? `<h4>🔁 Ôn bài cũ trước <span class="muted small">(~${rv.reduce((s, r) => s + r.min, 0)} phút)</span></h4><ol class="tc-next">${rv.map((n) => `<li>${n.x} <a class="chip" href="${n.href}">${esc(n.cta)} ›</a></li>`).join("")}</ol>` : "";

  // Có tư vấn gia sư AI còn hiệu lực: trọng tâm tuần của AI thay cho "Luyện thích ứng" chung của web; bỏ việc trùng với việc AI đã giao hôm nay.
  const routeBase = (h) => String(h || "").replace(/\/(learn|practice|exam)$/, "");
  async function nextSteps(max = 3) {
    const out = [];
    try {
      const f = window.AiCoach ? AiCoach.focusToday() : null;
      const aiHrefs = new Set((window.AiCoach ? AiCoach.todayTasks() : []).map((t) => routeBase(t.href)).filter(Boolean));
      if (f && !aiHrefs.has(routeBase(f.href))) out.push({ x: `🎯 Trọng tâm tuần (gia sư AI): <b>${esc(f.label)}</b>${f.why ? ` — ${esc(f.why)}` : ""}`, href: f.href, cta: "Luyện trọng tâm" });
      if (window.Ability) {
        const nx = await Ability.next();
        const skipL = !!(f && f.sk === "L"), skipR = !!(f && f.sk === "R");
        const acts = (nx.acts || []).filter((a) => a.href !== "#/relisten" && !aiHrefs.has(routeBase(a.href)) && !(f && routeBase(a.href) === routeBase(f.href))
          && !(skipL && /^#\/ability\/train\//.test(a.href)) && !(skipR && /^#\/ability\/read\/train\//.test(a.href)));
        for (const a of acts.slice(0, f ? 1 : 2)) out.push({ x: `${a.title}${a.why ? ` — ${a.why}` : ""}`, href: a.href, cta: "Làm ngay" });
      }
      const last = Store.data.lastUnit;
      if (last && out.length < max) out.push({ x: `Học tiếp ${Content.book(last.book).title} · ${Content.unitWord(last.book)} ${last.n}.`, href: `#/book/${last.book}/unit/${last.n}`, cta: "Học tiếp" });
    } catch (e) { console.error(e); }
    return out.slice(0, max);
  }

  // ---------------- Theo dõi buổi học ----------------
  const LEARN = /^(book\/|exam|ets\/|ability|review|relisten|reflex|placement)/;
  // cùng 1 bài (vd các tab của 1 unit) thì không tính là rời trang
  const ctx = (path) => (path.startsWith("book/") ? path.split("/").slice(0, 4).join("/") : path);
  let cur = null; // {path, at, errs, sec}
  const errSnap = () => Object.assign({}, Store.day().err || {});
  function errDelta(a, b) { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = (b[k] || 0) - (a[k] || 0); return o; }

  async function finishSession(reason) {
    const t = T(), from = Math.max(t.mark || 0, Date.now() - 6 * 3600e3);
    const s = summarize(from);
    const exam = (Store.data.log || []).some((x) => x.at > from && (x.kind === "ets" || x.kind === "etsr")) && s.n >= 30;
    if (s.n < MIN_ACTS) return null;
    const lines = comment(s, cur ? errDelta(cur.errs, errSnap()) : {});
    // sau buổi học: nhắc 1 việc ôn bài cũ đến hạn (nếu có) + 2 việc học tiếp
    await Content.loadAll().catch(() => {});
    const next = [...reviewSteps().slice(0, 1), ...(await nextSteps(2))].slice(0, 3);
    const note = { at: Date.now(), from, to: s.to, n: s.n, answered: s.answered, correct: s.correct, dictAvg: s.dictAvg, lines, next, exam, reason };
    t.notes.push(note); if (t.notes.length > 80) t.notes.splice(0, t.notes.length - 80);
    t.mark = Date.now(); t.unread = (t.unread || 0) + 1; Store.save();
    return note;
  }

  async function onRoute(path) {
    if (!Auth.current()) return;
    const was = cur && LEARN.test(cur.path);
    const isLearn = LEARN.test(path);
    if (was && ctx(cur.path) !== ctx(path)) {
      const note = await finishSession("leave");
      if (note && on()) showNote(note, "Nhận xét buổi học vừa rồi");
    }
    if (!cur || ctx(cur.path) !== ctx(path)) cur = { path, at: Date.now(), errs: errSnap() };
    if (!sessionStorage.getItem("tfl.greeted:" + Auth.current().id)) {
      sessionStorage.setItem("tfl.greeted:" + Auth.current().id, "1");
      // buổi trước chưa được nhận xét (đóng trình duyệt giữa chừng)
      const t = T();
      if (summarize(t.mark || 0).n >= MIN_ACTS) await finishSession("previous");
      if (on()) showGreeting();
    }
    paintFab();
  }

  // ---------------- Thư chào ----------------
  async function greeting() {
    const h = new Date().getHours();
    const hi = h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
    const days = Store.data.days || {};
    const active = Object.keys(days).filter((k) => { const x = days[k]; return x && (x.quiz || x.dict || x.review || x.shadow || x.read || x.relisten || (x.sec || 0) > 120); }).sort();
    const today = U.today();
    const lastDay = active.filter((k) => k !== today).slice(-1)[0];
    const gap = lastDay ? Math.round((new Date(today) - new Date(lastDay)) / DAY) : null;
    const lines = [];
    if (!active.length) lines.push({ t: "info", x: "Chào mừng em đến với lớp luyện nghe của cô! Bắt đầu bằng <b>Đánh giá nhanh 20 câu</b> để cô biết trình độ của em, rồi cô sẽ xếp bài vừa sức." , href: "#/ability/check", cta: "Đánh giá nhanh" });
    else if (active.includes(today)) lines.push({ t: "good", x: `Hôm nay em đã học ${Math.round((days[today].sec || 0) / 60)} phút rồi. Tiếp tục nhé!` });
    else if (gap === 1) lines.push({ t: "good", x: "Hôm qua em có học — giữ chuỗi ngày liên tiếp nhé, chỉ cần 20–30 phút hôm nay." });
    else if (gap != null && gap >= 2) lines.push({ t: "warn", x: `Em nghỉ ${gap - 1} ngày rồi đấy. Hôm nay mình học nhẹ: ôn thẻ từ đến hạn và Sổ lỗi sai trước (~15 phút) để não "khởi động" lại.` });
    const t = T(), last = t.notes.slice(-1)[0];
    if (last && Date.now() - last.at < 7 * DAY) {
      const main = last.lines.find((l) => l.t === "warn" || l.t === "bad");
      lines.push({ t: "info", x: `Buổi trước (${new Date(last.at).toLocaleDateString("vi-VN")}): ${last.answered ? `đúng ${last.correct}/${last.answered} câu` : `${last.n} hoạt động`}.${main ? " Cô nhắc lại: " + main.x : ""}` });
    }
    try {
      const est = Insight.currentEstimate();
      if (est) lines.push({ t: "info", x: `Listening ước lượng hiện tại: <b>${est.score}</b> ${U.cefrTag ? U.cefrTag(U.cefrOf(est.score, "L")) : ""}.` });
      if (new Date().getDay() === 1) {
        const w = Insight.weeklyReport(1);
        if (w.cur.active) lines.push({ t: "info", x: `Tuần trước em học ${w.cur.active} ngày, ${Math.round((w.cur.sec || 0) / 60)} phút.${w.weak[0] ? ` Điểm yếu nhất: ${esc(w.weak[0].label)} (${Math.round(w.weak[0].acc * 100)}%).` : ""}${w.strengths[0] ? ` Điểm mạnh: ${esc(w.strengths[0].label)}.` : ""}`, href: "#/stats", cta: "Báo cáo tuần" });
      }
    } catch (e) { console.error(e); }
    // gia sư AI: việc AI giao hôm nay + nhắc gửi báo cáo (aicoach.js) — đặt ngay sau lời chào để hiện cả ở thẻ trang Hôm nay
    if (window.AiCoach) { try { lines.splice(Math.min(1, lines.length), 0, ...AiCoach.teacherLines()); } catch (e) { console.error(e); } }
    await Content.loadAll().catch(() => {}); // thẻ từ / bài Testing cần dữ liệu unit
    const review = reviewSteps();
    const next = await nextSteps(gap != null && gap >= 4 && review.length ? 1 : 3);
    return { hi: `${hi}, ${name()}!`, lines, review, next, tip: pick(TIPS, dayNo()) };
  }

  const TIPS = [
    "Nghe lần 1 không nhìn lời để luyện như đi thi; chỉ xem lời thoại sau khi đã làm bài.",
    "Học 30 phút mỗi ngày hiệu quả hơn 3 tiếng vào cuối tuần — não cần ngủ để ghi nhớ.",
    "Trước mỗi câu Part 3/4, đọc câu hỏi và gạch 1–2 từ khoá: em sẽ biết cần nghe gì.",
    "Câu nào sai, hãy chép chính tả đúng câu chứa đáp án — vừa sửa tai vừa nhớ cấu trúc.",
    "Shadowing: nói theo trễ nửa giây, bắt chước cả ngữ điệu chứ không chỉ từng từ.",
    "Part 2 hay có câu trả lời gián tiếp (\"I'll check\", \"Ask Mr. Lee\") — đừng chỉ chờ Yes/No.",
    "Số -teen nhấn âm cuối (fif-TEEN), số -ty nhấn âm đầu (FIF-ty).",
    "Khi chép chính tả, nghe từng cụm 3–4 từ rồi gõ, đừng cố nhớ cả câu dài.",
    "Ôn thẻ từ vựng đúng hạn: để quá hạn vài ngày thì công sức học trước giảm đi nhiều.",
    "Âm cuối -s/-ed thường rất nhẹ — dựa vào ngữ pháp (số nhiều, quá khứ) để điền đúng.",
    "Part 1: loại ngay đáp án có từ đúng nhưng hành động sai (bẫy \"nghe giống\").",
    "Mỗi tuần thi ít nhất 1 đề ngắn tính giờ để làm quen áp lực thời gian.",
    "Đọc to câu ví dụ khi ôn thẻ: nói ra thành tiếng giúp nhớ lâu hơn chỉ nhìn.",
    "Nghe ở tốc độ 1.1x vài ngày rồi quay về 1.0x — em sẽ thấy audio thật \"chậm\" hơn.",
    "Part 5 Reading: nhìn chỗ trống và các phương án trước, xác định cần từ loại gì rồi mới đọc cả câu.",
    "Part 7: đọc câu hỏi trước, rồi quét đoạn văn tìm từ khoá — không cần đọc kỹ từng chữ.",
    "Ngủ đủ giấc sau buổi học: trí nhớ từ vựng được củng cố trong lúc ngủ.",
    "Đặt mục tiêu nhỏ cho mỗi buổi (ví dụ: 1 unit + 20 thẻ) để dễ duy trì.",
  ];

  // ---------------- Giao diện ----------------
  const ICON = { good: "✅", warn: "💡", bad: "⚠️", info: "📌" };
  const lineHtml = (l) => `<li class="tc-${l.t}"><span class="tc-i">${ICON[l.t] || "•"}</span><span>${l.x}${l.href ? ` <a class="chip" href="${l.href}">${esc(l.cta || "Mở")} ›</a>` : ""}</span></li>`;
  const nextHtml = (next, rv) => next && next.length ? `<h4>${rv && rv.length ? "📘 Sau đó học mới" : "Việc nên làm tiếp"}</h4><ol class="tc-next">${next.map((n) => `<li>${n.x} ${n.href ? `<a class="chip" href="${n.href}">${esc(n.cta || "Mở")} ›</a>` : ""}</li>`).join("")}</ol>` : "";

  function modal(inner) {
    closeModal();
    const m = document.createElement("div");
    m.className = "tc-modal"; m.id = "tc-modal";
    m.innerHTML = `<div class="tc-box card" role="dialog" aria-label="Cô giáo nhắn"><button class="tc-x" title="Đóng">✕</button>${inner}
      <div class="actions"><button class="btn" id="tc-ok">Em hiểu rồi</button><a class="btn ghost" href="#/teacher" id="tc-all">Sổ nhận xét</a></div></div>`;
    document.body.appendChild(m);
    const close = () => closeModal();
    m.querySelector(".tc-x").onclick = close; m.querySelector("#tc-ok").onclick = close; m.querySelector("#tc-all").onclick = close;
    m.onclick = (e) => { if (e.target === m) close(); };
    m.querySelectorAll("a.chip").forEach((a) => a.addEventListener("click", close));
  }
  function closeModal() { const m = $("#tc-modal"); if (m) m.remove(); }

  async function showGreeting() {
    const g = await greeting();
    modal(html`<div class="tc-head"><span class="tc-av">👩‍🏫</span><div><b>Cô giáo nhắn</b><div class="muted small">${new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "numeric" })}</div></div></div>
      <p class="tc-hi">${g.hi}</p><ul class="tc-lines">${raw(g.lines.map(lineHtml).join(""))}</ul>${raw(reviewHtml(g.review))}${raw(nextHtml(g.next, g.review))}
      <p class="tc-tip">💬 <i>Mẹo hôm nay:</i> ${g.tip}</p>`);
  }
  function showNote(note, title) {
    T().unread = 0; Store.save(); paintFab();
    modal(html`<div class="tc-head"><span class="tc-av">👩‍🏫</span><div><b>${title}</b><div class="muted small">${new Date(note.from).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}–${new Date(note.to).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</div></div></div>
      <ul class="tc-lines">${raw(note.lines.map(lineHtml).join(""))}</ul>${raw(nextHtml(note.next))}`);
  }

  // Nút cô giáo nổi ở góc màn hình
  function paintFab() {
    if (!Auth.current()) { const f = $("#tc-fab"); if (f) f.remove(); return; }
    let f = $("#tc-fab");
    if (!f) {
      f = document.createElement("button"); f.id = "tc-fab"; f.className = "tc-fab"; f.title = "Cô giáo: nhận xét & nhắc việc";
      f.onclick = async () => {
        const t = T(), s = summarize(t.mark || 0);
        if (s.n >= MIN_ACTS) { const n = await finishSession("ask"); if (n) return showNote(n, "Nhận xét đến lúc này"); }
        const last = t.notes.slice(-1)[0];
        if (last && t.unread) return showNote(last, "Nhận xét buổi học");
        showGreeting();
      };
      document.body.appendChild(f);
    }
    const u = T().unread || 0;
    f.innerHTML = `👩‍🏫${u ? `<span class="tc-badge">${u}</span>` : ""}`;
  }

  // ---------------- Trang #/teacher ----------------
  Views.teacher = async (p, el) => {
    const g = await greeting();
    const t = T(); t.unread = 0; Store.save();
    const notes = t.notes.slice().reverse();
    el.innerHTML = html`<h1>👩‍🏫 Cô giáo</h1>
      ${raw(window.AiCoach ? AiCoach.adviceCard() : "")}
      <div class="card tc-letter"><div class="tc-head"><span class="tc-av">👩‍🏫</span><div><b>${g.hi}</b><div class="muted small">Thư của cô hôm nay</div></div></div>
        <ul class="tc-lines">${raw(g.lines.map(lineHtml).join(""))}</ul>${raw(reviewHtml(g.review))}${raw(nextHtml(g.next, g.review))}<p class="tc-tip">💬 <i>Mẹo hôm nay:</i> ${g.tip}</p></div>
      ${raw(window.AiCoach ? AiCoach.panelHtml() : "")}
      ${raw(window.AiCoach ? AiCoach.historyHtml() : "")}
      <div class="card"><details class="tc-book"${notes.length && notes.length <= 3 ? " open" : ""}><summary><h3>📒 Sổ nhận xét các buổi học <span class="muted small">(${notes.length})</span></h3></summary>
        ${raw(notes.length ? notes.slice(0, 20).map((n) => html`<details class="tc-note"><summary><b>${new Date(n.at).toLocaleString("vi-VN", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</b>
            <span class="muted small">${n.answered ? `${n.correct}/${n.answered} câu đúng` : `${n.n} hoạt động`}${n.dictAvg != null ? ` · chép ${n.dictAvg}%` : ""}</span></summary>
            <ul class="tc-lines">${raw(n.lines.map(lineHtml).join(""))}</ul></details>`).join("") : `<p class="muted">Chưa có buổi học nào. Học xong một bài (≥ ${MIN_ACTS} câu), cô sẽ nhận xét ở đây.</p>`)}</details></div>
      <p class="muted small"><label><input type="checkbox" id="tc-quiet" ${on() ? "" : "checked"}> Tắt hộp nhắn tự bật lên khi mở web</label> · Nhận xét của cô dựa trên kết quả thật, không dùng AI; số liệu tuần xem ở <a href="#/stats">📊 Thống kê</a>.</p>`;
    $("#tc-quiet", el).onchange = (e) => { Store.setSetting("teacher", e.target.checked ? "quiet" : "on"); U.toast(e.target.checked ? "Cô sẽ không tự bật hộp nhắn nữa" : "Đã bật lại lời nhắn của cô"); };
    if (window.AiCoach) AiCoach.bindPanel(el, () => Views.teacher(p, el));
    if (/#ai$/.test(location.hash) || p === "ai") { const a = $("#ai", el); if (a) a.scrollIntoView(); }
    paintFab();
  };

  // Thẻ "👩‍🏫 Việc hôm nay" trên trang Hôm nay — 1 danh sách duy nhất: lời nhắn (gồm việc gia sư AI giao) → ôn bài cũ đến hạn → học mới.
  // "Học tiếp unit" để thẻ ▶ Học tiếp bên dưới lo, không lặp lại ở đây.
  async function homeCard() {
    const g = await greeting();
    const top = g.lines.slice(0, 2), seen = new Set(top.map((l) => l.href).filter(Boolean));
    const next = g.next.filter((n) => n.cta !== "Học tiếp" && !seen.has(n.href));
    return html`<div class="card tc-home"><div class="tc-head"><span class="tc-av">👩‍🏫</span><div><b>Việc hôm nay</b><div class="muted small">${g.hi} — cô giáo nhắn</div></div>
        <a class="btn ghost small-btn" href="#/teacher">Thư & tư vấn AI ›</a></div>
      <ul class="tc-lines">${raw(top.map(lineHtml).join(""))}</ul>
      ${raw(reviewHtml(g.review))}${raw(nextHtml(next, g.review))}
      <p class="tc-tip">💬 ${g.tip}</p></div>`;
  }

  window.Teacher = { homeCard, reviewSteps, onRoute, summarize, comment, greeting, finishSession, showGreeting, paintFab, TIPS };
})();
