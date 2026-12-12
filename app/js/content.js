// Quản lý dữ liệu sách: manifest (audio, unit) + nội dung từng unit nạp theo nhu cầu.
// File nội dung là .js (gọi TFL.register) để chạy được khi mở trực tiếp index.html (file://).
(function () {
  const M = window.TFL_MANIFEST || { books: [] };
  const trackMap = {};
  M.books.forEach((b) => b.tracks.forEach((t) => (trackMap[t.id] = Object.assign(t, { book: b.id }))));
  const units = {};   // "basic:5" -> dữ liệu unit
  const pending = {};

  window.TFL = {
    register(data) {
      const key = data.unit != null ? `${data.book}:${data.unit}` : `${data.book}:test${data.test}`;
      // chỉ mục nhanh
      data._lines = {}; data._sections = {}; data._questions = [];
      for (const s of data.sections || []) {
        data._sections[s.id] = s;
        for (const it of s.script || []) for (const ln of it.lines) data._lines[ln.id] = Object.assign(ln, { _sec: s, _item: it });
        for (const t of s.tasks || []) for (const q of t.q) { q._sec = s; q._task = t; data._questions.push(q); }
      }
      (data.vocab || []).forEach((v) => { v.book = data.book; v.unit = data.unit; });
      units[key] = data;
    },
  };

  const C = {
    manifest: M,
    books: M.books,
    book: (id) => M.books.find((b) => b.id === id),
    track: (id) => trackMap[id],
    trackLabel(t) {
      const b = C.book(t.book);
      const what = t.kind === "unit" ? `Unit ${t.unit}` : t.kind === "test" ? `Testing ${t.units.join("–")}` : "Giới thiệu";
      return `${b ? b.title : ""} · CD${t.cd}-${t.track} · ${what}`;
    },
    // sách theo chuyên đề (TOEIC) gọi "Chuyên đề" thay cho "Unit"
    unitWord: (bookId) => (C.book(bookId)?.kind === "topics" ? "Chuyên đề" : "Unit"),
    fileName: (n) => "u" + String(n).padStart(2, "0"),
    hasContent: (bookId, n) => (C.book(bookId)?.content || []).includes(C.fileName(n)),
    hasTest: (bookId, n) => (C.book(bookId)?.content || []).includes("t" + String(n).padStart(2, "0")),
    get: (bookId, n) => units[`${bookId}:${n}`],
    getTest: (bookId, n) => units[`${bookId}:test${n}`],

    // Nạp file nội dung 1 unit (trả về null nếu chưa có)
    load(bookId, n) {
      const key = `${bookId}:${n}`;
      if (units[key]) return Promise.resolve(units[key]);
      if (!C.hasContent(bookId, n)) return Promise.resolve(null);
      if (pending[key]) return pending[key];
      return (pending[key] = new Promise((res) => {
        const s = document.createElement("script");
        s.src = `app/data/books/${bookId}/${C.fileName(n)}.js` + (window.APP_V ? "?v=" + window.APP_V : "");
        s.onload = () => res(units[key] || null);
        s.onerror = () => { U.toast(`Không nạp được ${s.src}`); res(null); };
        document.head.appendChild(s);
      }));
    },
    loadTest(bookId, n) {
      const key = `${bookId}:test${n}`;
      if (units[key]) return Promise.resolve(units[key]);
      if (!C.hasTest(bookId, n)) return Promise.resolve(null);
      if (pending[key]) return pending[key];
      return (pending[key] = new Promise((res) => {
        const s = document.createElement("script");
        s.src = `app/data/books/${bookId}/t${String(n).padStart(2, "0")}.js` + (window.APP_V ? "?v=" + window.APP_V : "");
        s.onload = () => res(units[key] || null);
        s.onerror = () => { U.toast(`Không nạp được ${s.src}`); res(null); };
        document.head.appendChild(s);
      }));
    },
    loadBook(bookId) {
      const b = C.book(bookId);
      return Promise.all([
        ...b.units.filter((u) => C.hasContent(bookId, u.n)).map((u) => C.load(bookId, u.n)),
        ...b.tests.filter((t) => C.hasTest(bookId, t.n)).map((t) => C.loadTest(bookId, t.n)),
      ]);
    },
    loadAll() { return Promise.all(M.books.map((b) => C.loadBook(b.id))); },

    // Tiến độ bài tập 1 unit: {done, total}
    unitProgress(bookId, n) {
      const u = typeof n === "string" && n[0] === "T" ? C.getTest(bookId, +n.slice(1)) : C.get(bookId, n);
      if (!u) return null;
      const qs = u._questions.filter((q) => !q.example);
      const done = qs.filter((q) => Store.data.quiz[`${bookId}:${n}:${q.id}`]?.ok).length;
      const lines = Object.values(u._lines);
      const dictDone = lines.filter((l) => (Store.data.dict[`${bookId}:${n}:${l.id}`]?.best || 0) >= 0.999).length;
      return { done, total: qs.length, dictDone, dictTotal: lines.length };
    },
    allVocab() {
      return Object.values(units).flatMap((u) => u.vocab || []);
    },
  };
  window.Content = C;
})();
