// Lưu toàn bộ tiến độ trong localStorage của trình duyệt (chỉ trên máy này), TÁCH THEO TÀI KHOẢN (auth.js):
// khoá "tfl.v1:<tài khoản>". Chưa đăng nhập thì dữ liệu chỉ ở bộ nhớ, không ghi.
// Có Xuất/Nhập file JSON để sao lưu.
(function () {
  const LEGACY = "tfl.v1"; // dữ liệu trước khi có tài khoản
  const USER = window.Auth && Auth.current() ? Auth.current().id : null;
  const KEY = USER ? `${LEGACY}:${USER}` : null;
  // Chuyển dữ liệu cũ (chưa có tài khoản) sang tài khoản đăng nhập đầu tiên (không xoá bản cũ)
  if (KEY && !localStorage.getItem(KEY) && localStorage.getItem(LEGACY) && !localStorage.getItem(LEGACY + ".migrated")) {
    localStorage.setItem(KEY, localStorage.getItem(LEGACY));
    localStorage.setItem(LEGACY + ".migrated", USER);
  }
  const DEFAULTS = () => ({
    version: 1,
    created: Date.now(),
    settings: { newPerDay: 15, rate: 1, dictLevel: "full", autoPlay: true, voice: "", lastBook: "basic" },
    quiz: {},     // qid -> {ok, at, tries}
    dict: {},     // lineId -> {best, last, tries, at}
    srs: {},      // cardId -> trạng thái FSRS
    days: {},     // "YYYY-MM-DD" -> {quiz, quizOk, dict, dictOk, review, newCards, sec}
    log: [],      // [{at, kind, ref, ok}] (giữ tối đa 5000)
    missed: {},   // từ nghe sai khi chép chính tả: token -> count
    errs: {},     // loại lỗi chép chính tả (insight.js ERR) -> số từ
    relisten: {}, // sổ lỗi sai: ref -> {kind:'q'|'d', stage, due, lapses, done?}
    unitDone: {}, // "book:key" -> {at, acc0, r7?, r30?} — mốc xong unit để kiểm tra độ nhớ sau 7/30 ngày
    exams: [],    // thi thử tính giờ: [{book, key, at, ok, total, sec}]
    placement: [],// kiểm tra đầu vào: [{at, est, acc:{book: [k,n]}}]
  });

  let data;
  try { data = Object.assign(DEFAULTS(), KEY ? JSON.parse(localStorage.getItem(KEY) || "{}") : {}); }
  catch (e) { console.error(e); data = DEFAULTS(); }
  data.settings = Object.assign(DEFAULTS().settings, data.settings);
  for (const k of ["errs", "relisten", "unitDone"]) data[k] = data[k] || {};
  for (const k of ["exams", "placement"]) data[k] = data[k] || [];

  let timer = null;
  const save = () => {
    if (!KEY) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(data)); }
      catch (e) { U.toast("Không lưu được tiến độ: " + e.message); }
    }, 250);
  };
  window.addEventListener("beforeunload", () => { if (!KEY) return; clearTimeout(timer); localStorage.setItem(KEY, JSON.stringify(data)); });

  const day = () => {
    const k = U.today();
    return (data.days[k] = data.days[k] || { quiz: 0, quizOk: 0, dict: 0, dictOk: 0, review: 0, newCards: 0, sec: 0 });
  };

  const S = {
    get data() { return data; },
    get settings() { return data.settings; },
    user: USER,
    save,
    day,
    setSetting(k, v) { data.settings[k] = v; save(); },

    // meta: {plays: số lần nghe trước khi trả lời, review: true nếu đang ôn sổ lỗi sai, noMistake: không đưa vào sổ lỗi sai}
    recordQuiz(qid, ok, meta = {}) {
      const q = (data.quiz[qid] = data.quiz[qid] || { tries: 0 });
      if (!q.tries) { q.first = !!ok; if (!meta.review && !/\.(game|cloze)$/.test(qid)) S.countFirstListen(ok, meta.plays); } // kết quả lần làm đầu tiên (dùng ước lượng điểm, độ chính xác "lần đầu")
      q.tries++; q.ok = ok; q.at = Date.now();
      if (meta.plays != null) q.plays = meta.plays;
      const d = day(); d.quiz++; if (ok) d.quizOk++;
      if (!ok && !meta.review && !meta.noMistake && !/\.(game|cloze)$/.test(qid)) S.addMistake("q", qid);
      S.log("quiz", qid, ok);
    },
    // meta: {plays, cats: [loại lỗi của từng từ sai], tok: số từ của câu, review}
    recordDict(lineId, score, missedTokens, meta = {}) {
      const r = (data.dict[lineId] = data.dict[lineId] || { tries: 0, best: 0 });
      if (!r.tries) r.first = score;
      r.tries++; r.last = score; r.best = Math.max(r.best, score); r.at = Date.now();
      const d = day(); d.dict++; if (score >= 0.999) d.dictOk++;
      if (meta.plays != null) { r.plays = (r.plays || 0) + meta.plays; d.plays = (d.plays || 0) + meta.plays; d.playLines = (d.playLines || 0) + 1; }
      if (meta.cats) {
        d.err = d.err || {};
        meta.cats.forEach((c) => { data.errs[c] = (data.errs[c] || 0) + 1; d.err[c] = (d.err[c] || 0) + 1; });
        data.errTok = (data.errTok || 0) + (meta.tok || 0); d.tok = (d.tok || 0) + (meta.tok || 0);
      }
      (missedTokens || []).forEach((t) => (data.missed[t] = (data.missed[t] || 0) + 1));
      if (score < 0.7 && !meta.review && !meta.noMistake) S.addMistake("d", lineId);
      S.log("dict", lineId, Math.round(score * 100));
    },

    // ---- Sổ lỗi sai: ôn lại câu hỏi làm sai / câu chép < 70% theo lịch giãn cách hôm sau → 3 → 7 → 21 → 60 ngày ----
    RELISTEN_STEPS: [1, 3, 7, 21, 60],
    addMistake(kind, ref) {
      const now = Date.now(), m = data.relisten[ref];
      if (m && !m.done) { m.stage = 0; m.due = Math.min(m.due, now + 864e5); m.lapses = (m.lapses || 0) + 1; }
      else data.relisten[ref] = { kind, ref, stage: 0, due: now + 864e5 * 0.5, added: now, lapses: m ? (m.lapses || 0) + 1 : 0 };
      save();
    },
    reviewMistake(ref, ok) {
      const m = data.relisten[ref]; if (!m) return;
      const now = Date.now();
      m.last = now; m.reps = (m.reps || 0) + 1;
      if (ok) {
        m.stage++;
        if (m.stage >= S.RELISTEN_STEPS.length) { m.done = now; }
        else m.due = now + S.RELISTEN_STEPS[m.stage] * 864e5;
      } else { m.stage = 0; m.due = now + 864e5 * 0.5; m.lapses = (m.lapses || 0) + 1; }
      const d = day(); d.relisten = (d.relisten || 0) + 1; if (ok) d.relistenOk = (d.relistenOk || 0) + 1;
      S.log("relisten", ref, ok);
    },
    // Nguyên nhân câu nghe sai do học viên tự chọn (U.WHY). Đổi lựa chọn trong ngày thì không đếm 2 lần.
    recordWhy(ref, c) {
      if (!U.WHY[c]) return;
      const w = (data.why = data.why || {}), old = w[ref], d = day();
      d.why = d.why || {};
      if (old && old.day === U.today()) { if (old.c === c) return; if (d.why[old.c]) d.why[old.c]--; }
      w[ref] = { c, at: Date.now(), day: U.today() };
      d.why[c] = (d.why[c] || 0) + 1;
      const ks = Object.keys(w);
      if (ks.length > 3000) ks.sort((a, b) => w[a].at - w[b].at).slice(0, ks.length - 3000).forEach((k) => delete w[k]);
      S.log("why", ref, c);
    },
    // 🧭 Vòng nghe 5 bước đã hoàn thành (lesson.js)
    recordLoop(ref) {
      const L = (data.loops = data.loops || {}); const x = (L[ref] = L[ref] || { n: 0 }); x.n++; x.at = Date.now();
      const d = day(); d.loops = (d.loops || 0) + 1;
      S.log("loop", ref, true);
    },
    // "Hiểu ngay lần nghe đầu": lần làm ĐẦU TIÊN 1 câu nghe, đúng và chỉ nghe 1 lần (plays ≤ 1). plays = 0 (chưa nghe) không tính.
    countFirstListen(ok, plays) {
      if (plays == null || plays < 1) return;
      const d = day(); d.fl = (d.fl || 0) + 1; if (ok && plays <= 1) d.flOk = (d.flOk || 0) + 1;
    },
    log(kind, ref, ok) {
      data.log.push({ at: Date.now(), kind, ref, ok });
      if (data.log.length > 5000) data.log.splice(0, data.log.length - 5000);
      save();
    },
    addStudySeconds(sec) { day().sec += sec; save(); },

    exportFile() {
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `listenpath-${USER || "guest"}-${U.today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    async importFile(file) {
      const obj = JSON.parse(await file.text());
      if (!obj || obj.version !== 1 || typeof obj.srs !== "object") throw new Error("File sao lưu không hợp lệ");
      data = Object.assign(DEFAULTS(), obj);
      if (KEY) localStorage.setItem(KEY, JSON.stringify(data));
    },
    reset() { data = DEFAULTS(); if (KEY) localStorage.setItem(KEY, JSON.stringify(data)); },
  };

  // Đếm thời gian học: cộng dồn khi tab đang mở & có tương tác trong 2 phút gần nhất
  let lastAct = Date.now();
  ["click", "keydown", "play"].forEach((ev) => document.addEventListener(ev, () => (lastAct = Date.now()), true));
  setInterval(() => { if (KEY && !document.hidden && Date.now() - lastAct < 120000) S.addStudySeconds(15); }, 15000);

  window.Store = S;
})();
