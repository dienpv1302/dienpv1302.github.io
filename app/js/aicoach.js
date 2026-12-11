// 🤖 Gia sư AI (#/ai) — dùng AI chat (claude.ai: Sonnet hằng tuần, Opus hằng tháng) làm giáo viên hướng dẫn, KHÔNG gọi API:
//   1. Xuất: file Markdown "listenpath-gia-su-AI-<tài khoản>-<ngày>.md" gồm HƯỚNG DẪN CHO AI (vai trò, quy tắc, khung trả lời,
//      lược đồ khối JSON `listenpath-advice`) + ngữ cảnh web (tính năng kèm đường dẫn được phép, ý nghĩa chỉ số) + số liệu học đã
//      tổng hợp + mẫu câu sai + lời tư vấn kỳ trước và mức làm theo. Người học chỉ cần kéo file vào chat, không gõ thêm gì.
//   2. AI trả lời: báo cáo đọc được + khối ```listenpath-advice {JSON}``` (và file .json nếu AI tạo được file).
//   3. Nhập: dán cả câu trả lời (hoặc chọn file) → web đọc khối JSON (lọc đường dẫn không hợp lệ) → hiển thị tư vấn
//      + checklist 7 ngày. Việc tự đánh dấu khi người học mở đúng trang đó và làm ≥ 3 hoạt động (nhật ký Store.log).
//   4. Cô giáo nhắc xuất (≥ 7 ngày & ≥ 3 ngày học từ lần xuất trước, hoặc vừa thi đề full) và nhắc việc AI giao hôm nay.
// Dữ liệu: Store.data.ai = {exports:[{at, days}], advice:[{id, at, date, data, text, done:{"d.i": ts}}], snooze}.
(function () {
  const { html, raw, esc, $ } = U;
  const DAY = 864e5, MIN_ACTS = 3;
  const A = () => { const a = (Store.data.ai = Store.data.ai || {}); a.exports = a.exports || []; a.advice = a.advice || []; return a; };
  const fmtD = (t) => new Date(t).toLocaleDateString("vi-VN");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const dayStart = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const strip = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const cut = (s, n) => { s = strip(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const L4 = ["A", "B", "C", "D", "E"];

  // ---------------- Đường dẫn AI được phép dùng (giống ROUTES trong app.js) ----------------
  const OK_ROUTES = [
    /^$/, /^books$/, /^book\/(basic|developing|expanding|toeic)$/, /^book\/(basic|developing|expanding|toeic)\/unit\/\d+(\/(lesson|dict|shadow|vocab))?$/,
    /^book\/(basic|developing|expanding)\/test\/\d+(\/(lesson|dict|shadow|vocab))?$/, /^book\/toeic\/secret\/\d+$/,
    /^review$/, /^relisten$/, /^plan$/, /^stats$/, /^teacher$/, /^guide$/, /^ai$/,
    /^ets$/, /^ets\/vocab$/, /^ets\/(ets23|ets24)\/\d+\/(exam|review)$/, /^ets\/(ets23|ets24)\/\d+\/part\/[1-4]$/,
    /^ets\/r\/(ets23|ets24)\/\d+\/(exam|review)$/, /^ets\/r\/(ets23|ets24)\/\d+\/part\/[5-7]$/, /^ets\/r\/drill\/[5-7]$/,
    /^ets\/drill\/(part|tag|acc|wrong)\/[\w-]+$/,
    /^ability$/, /^ability\/check$/, /^ability\/read\/check$/,
    /^ability\/train\/[\w-]+(\/(learn|practice|exam))?$/, /^ability\/read\/train\/[\w-]+(\/(learn|practice|exam))?$/,
    /^exam\/(basic|developing|expanding|toeic)\/(unit|test)\/\d+$/,
  ];
  function cleanHref(h) {
    if (typeof h !== "string") return null;
    let p = h.trim().replace(/^.*?#\/?/, "").replace(/^\/+/, "").replace(/\/+$/, "");
    if (/^https?:/i.test(h) && !/#/.test(h)) return null;
    return OK_ROUTES.some((re) => re.test(p)) ? "#/" + p : null;
  }

  // ---------------- Số liệu ----------------
  const isActive = (x) => x && (x.quiz || x.dict || x.review || x.shadow || x.read || x.relisten || (x.sec || 0) > 120);
  function activeDays(from = 0) {
    return Object.entries(Store.data.days || {}).filter(([k, x]) => isActive(x) && new Date(k + "T12:00:00").getTime() >= from).map(([k]) => k).sort();
  }
  function streak() {
    const set = new Set(activeDays()); let n = 0; const d = new Date();
    if (!set.has(U.today())) d.setDate(d.getDate() - 1);
    while (set.has(localKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fullAtt = (key) => ((Store.data[key] || {}).att || []).filter((a) => a.mode === "full" && a.scaled != null);
  function lastExport() { const e = A().exports; return e.length ? e[e.length - 1] : null; }
  function currentAdvice() { const a = A().advice; return a.length ? a[a.length - 1] : null; }

  // Bảng tóm tắt 1 khoảng thời gian (dùng Insight.sumDays)
  function weekRow(label, from, to) {
    const t = Insight.sumDays(from, to);
    const sh = (Store.data.log || []).filter((x) => x.kind === "shadow" && x.at >= from && x.at <= to).map((x) => +x.ok || 0);
    return `| ${label} | ${t.active} | ${Math.round(t.sec / 60)} | ${t.quiz ? `${pct(t.quizOk, t.quiz)}% (${t.quiz})` : "–"} | ${t.dict ? `${t.dict} câu, ${pct(t.dictOk, t.dict)}% đúng hết` : "–"} | ${sh.length ? `${sh.length} câu, TB ${Math.round(sh.reduce((a, b) => a + b, 0) / sh.length)}%` : "–"} | ${t.review || 0} | ${t.relisten ? `${t.relistenOk}/${t.relisten}` : "–"} |`;
  }

  // Tiến độ các cuốn sách: unit đã làm bao nhiêu % câu hỏi
  function booksSummary() {
    const out = [], quiz = Store.data.quiz || {};
    for (const b of Content.books) {
      const parts = [];
      for (const u of b.units || []) {
        const c = Content.get(b.id, u.n); if (!c) continue;
        const qs = c._questions.filter((q) => !q.example); if (!qs.length) continue;
        const done = qs.filter((q) => quiz[`${b.id}:${u.n}:${q.id}`]).length;
        const ok = qs.filter((q) => { const r = quiz[`${b.id}:${u.n}:${q.id}`]; return r && (r.first ?? r.ok); }).length;
        const lv = U.unitLevel(b.id, u.n);
        parts.push(`${u.n}. ${u.title}${lv ? ` [${lv.cefr}]` : ""}: ${done ? `${pct(done, qs.length)}% làm, đúng lần đầu ${pct(ok, done)}%` : "chưa học"}`);
      }
      const tests = (b.tests || []).map((t) => {
        const c = Content.getTest(b.id, t.n); if (!c) return null;
        const qs = c._questions.filter((q) => !q.example), done = qs.filter((q) => quiz[`${b.id}:T${t.n}:${q.id}`]).length;
        return `Testing ${t.n}: ${done ? `${pct(done, qs.length)}% làm` : "chưa làm"}`;
      }).filter(Boolean);
      out.push(`- **${b.title}** (id \`${b.id}\`, đường dẫn unit: \`#/book/${b.id}/unit/<n>\`${b.tests && b.tests.length ? `, bài Testing: \`#/book/${b.id}/test/<n>\`` : ""}): ${parts.join(" · ")}${tests.length ? " · " + tests.join(" · ") : ""}`);
    }
    return out.join("\n");
  }

  // Mẫu câu sai gần đây (Sổ lỗi sai) kèm nội dung để AI chẩn đoán
  async function mistakeSamples(max = 25) {
    const ms = Object.values(Store.data.relisten || {}).filter((m) => !m.done).sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, max);
    const eRefs = ms.filter((m) => m.kind === "e" || m.kind === "ed").map((m) => m.ref);
    const rRefs = ms.filter((m) => m.kind === "er").map((m) => m.ref);
    try { if (window.Ets && eRefs.length) await Ets.loadRefs(eRefs); } catch (e) { console.error(e); }
    try { if (window.EtsR && rRefs.length) await EtsR.loadRefs(rRefs); } catch (e) { console.error(e); }
    const idx = Insight.index(), out = [];
    const chosenOf = (key, ref, n) => {
      const [bk, tn] = ref.split(":"); const tnum = +String(tn).replace(/^R/, "");
      const att = ((Store.data[key] || {}).att || []).filter((a) => a.book === bk && a.n === tnum).reverse();
      for (const a of att) { const it = (a.items || []).find((x) => x[0] === n); if (it) return it[5]; }
      return null;
    };
    for (const m of ms) {
      try {
        const lapses = m.lapses ? ` · sai lại ${m.lapses} lần` : "";
        if (m.kind === "q" && idx[m.ref]) {
          const q = idx[m.ref];
          const ans = q.type === "choice" ? `${L4[q.ans]}. ${q.opts[q.ans]}` : q.type === "tf" ? (q.ans ? "True" : "False") : q.type === "multi" ? (q.ans || []).map((i) => q.opts[i]).join("; ") : [].concat(q.ans || [])[0];
          out.push(`- [Sách ${q._book} ${String(q._key)[0] === "T" ? "Testing " + String(q._key).slice(1) : "Unit " + q._key}] ${cut(q._task && q._task.prompt, 90)} — "${cut(q.label, 80)}"${q.opts && q.type !== "tf" ? ` (lựa chọn: ${q.opts.map((o, i) => `${L4[i]}. ${cut(o, 40)}`).join(" / ")})` : ""} → đáp án đúng: ${cut(ans, 80)}${lapses}`);
        } else if (m.kind === "d") {
          const ln = Insight.lineOf(m.ref), r = (Store.data.dict || {})[m.ref];
          if (ln) out.push(`- [Chép chính tả ${m.ref.split(":").slice(0, 2).join(" ")}] "${cut(ln.text, 160)}" — điểm lần gần nhất ${r ? Math.round((r.last || 0) * 100) : "?"}%${lapses}`);
        } else if ((m.kind === "e" || m.kind === "ed") && window.Ets) {
          const r = Ets.resolve(m.ref); if (!r) continue;
          const [bk, tn] = m.ref.split(":"), src = `${bk === "ets23" ? "ETS 2023" : "ETS 2024"} Test ${tn}`;
          if (r.q) {
            const q = r.q, ch = chosenOf("ets", m.ref, q.n);
            const ev = (q.ev || []).map((id) => r.d._l && r.d._l[id] ? r.d._l[id].text : "").filter(Boolean).join(" ");
            out.push(`- [${src} câu ${q.n}, Part ${q.part}, dạng ${Ets.TAG[q.tag] || q.tag}] ${q.q ? `"${cut(q.q, 120)}" ` : ""}→ đúng: ${L4[q.ans]}. ${cut((q.opts || [])[q.ans], 70)}${ch != null && ch >= 0 ? ` · em chọn: ${L4[ch]}. ${cut((q.opts || [])[ch], 70)}` : ch === -1 ? " · em bỏ trống" : ""}${ev ? ` · câu chứa đáp án: "${cut(ev, 160)}"` : ""}${lapses}`);
          } else if (r.line) out.push(`- [${src} chép chính tả] "${cut(r.line.text, 160)}"${lapses}`);
        } else if (m.kind === "er" && window.EtsR) {
          const r = EtsR.resolve(m.ref); if (!r || !r.q) continue;
          const q = r.q, [bk, tn] = m.ref.split(":"), ch = chosenOf("etsR", m.ref, q.n);
          out.push(`- [${bk === "ets23" ? "ETS 2023" : "ETS 2024"} Reading ${String(tn).replace(/^R/, "Test ")} câu ${q.n}, Part ${q.part}, dạng ${EtsR.TAG[q.tag] || q.tag}] ${q.q ? `"${cut(q.q, 140)}" ` : ""}→ đúng: ${L4[q.ans]}. ${cut((q.opts || [])[q.ans], 60)}${ch != null && ch >= 0 ? ` · em chọn: ${L4[ch]}. ${cut((q.opts || [])[ch], 60)}` : ""}${lapses}`);
        }
      } catch (e) { console.error(e); }
    }
    return out;
  }

  // Lời tư vấn kỳ trước + mức làm theo
  function prevAdviceMd() {
    const c = currentAdvice(); if (!c) return "_Chưa có. Đây là lần tư vấn đầu tiên._";
    const d = c.data, st = adviceStatus(c), lines = [];
    lines.push(`- Ngày nhập: ${fmtD(c.at)}${d.model ? ` · model: ${d.model}` : ""}. Tóm tắt kỳ trước: ${cut(d.headline || d.overview, 300)}`);
    lines.push(`- Mức làm theo kế hoạch: **${st.done}/${st.total} việc** (${pct(st.done, st.total) ?? 0}%).`);
    for (const p of d.plan || []) for (const [i, t] of (p.tasks || []).entries())
      lines.push(`  - Ngày ${p.day}: ${c.done && c.done[`${p.day}.${i}`] ? "✅" : "⬜"} ${cut(t.title, 100)}${t.href ? ` (\`${t.href}\`)` : ""}`);
    if ((d.goals || []).length) lines.push(`- Mục tiêu đã đặt: ${(d.goals || []).map((g) => cut(g.text || g.metric, 120) + (g.target ? ` → ${g.target}` : "")).join("; ")}`);
    return lines.join("\n");
  }

  const FEATURES = `| Tính năng | Đường dẫn (href) | Mô tả |
|---|---|---|
| Hôm nay | \`#/\` | Trang chủ: lời nhắn cô giáo, việc hôm nay |
| Sách | \`#/books\`, \`#/book/<id>\` | 4 cuốn: basic, developing, expanding (Tactics for Listening, mỗi cuốn 24 unit + 6 bài Testing), toeic (13 chuyên đề TOEIC song ngữ) |
| 1 unit | \`#/book/<id>/unit/<n>\` + tab \`/lesson\` (bài nghe), \`/dict\` (chép chính tả), \`/shadow\` (shadowing nói theo, chấm bằng nhận dạng giọng nói), \`/vocab\` (từ vựng) | Ví dụ \`#/book/basic/unit/5/dict\` |
| Bài Testing của sách | \`#/book/<basic|developing|expanding>/test/<n>\` (n = 1..6, mỗi bài ôn 4 unit) | |
| Thi thử tính giờ bài sách | \`#/exam/<id>/test/<n>\` hoặc \`#/exam/toeic/unit/<n>\` | Audio chạy liên tục, không xem lời |
| Bí mật trí nhớ (sách TOEIC) | \`#/book/toeic/secret/<n>\` (n = 1..13) | Đọc kỹ thuật ghi nhớ tiếng Việt |
| Ôn thẻ từ vựng (FSRS) | \`#/review\` | Thẻ đến hạn: Anh→Việt, nghe-gõ, Việt→Anh |
| Sổ lỗi sai & bài cũ | \`#/relisten\` | Làm lại câu từng sai theo lịch hôm sau→3→7→21→60 ngày + kiểm tra độ nhớ unit sau 7/30 ngày |
| Đề ETS | \`#/ets\` | 20 đề Listening + 20 đề Reading (ets23 Test 1–10, ets24 Test 1–10) |
| Thi đề ETS Listening 45′ | \`#/ets/<ets23|ets24>/<n>/exam\`; luyện 1 Part của đề: \`#/ets/<book>/<n>/part/<1-4>\` | |
| Thi đề ETS Reading 75′ | \`#/ets/r/<ets23|ets24>/<n>/exam\`; luyện 1 Part: \`#/ets/r/<book>/<n>/part/<5-7>\` | |
| Luyện riêng 1 Part, câu lấy từ nhiều đề | \`#/ets/drill/part/<1-4>\`, Reading \`#/ets/r/drill/<5-7>\` | ~10 câu/lượt |
| Luyện 1 dạng câu ETS / 1 giọng / câu từng sai | \`#/ets/drill/tag/<tag>\`, \`#/ets/drill/acc/<Am|Br|Au|Cn>\`, \`#/ets/drill/wrong/all\` | |
| Từ vựng ETS | \`#/ets/vocab\` | Thêm từ hay gặp trong đề vào ôn thẻ |
| Năng lực (bản đồ kỹ năng) | \`#/ability\` | Mức thành thạo từng dạng câu |
| Đánh giá nhanh thích ứng | \`#/ability/check\` (Listening 20 câu ~12′), \`#/ability/read/check\` (Reading ~20 câu) | Cho điểm ước lượng ± sai số |
| Luyện thích ứng 1 dạng câu | \`#/ability/train/<tag>/<learn|practice|exam>\`, Reading \`#/ability/read/train/<tag>/<mode>\` | Câu vừa sức (~70% đúng). learn = Học kỹ (nghe lại thoải mái), practice = Luyện, exam = Như thi thật |
| Luyện thích ứng cả 1 Part (mọi dạng) | \`#/ability/train/part-<1|2|3>/<mode>\` (3 = Part 3·4), Reading \`#/ability/read/train/part-<5|6|7>/<mode>\` | |
| Thống kê / Lộ trình / Cô giáo / Cách học | \`#/stats\`, \`#/plan\`, \`#/teacher\`, \`#/guide\` | |

Mã dạng câu Listening (tag): ${Object.entries(window.Ets ? Ets.TAG : {}).map(([k, v]) => `\`${k}\` ${v}`).join("; ")}.
Mã dạng câu Reading (tag): ${Object.entries(window.EtsR ? EtsR.TAG : {}).map(([k, v]) => `\`${k}\` ${v}`).join("; ")}.`;

  const INSTRUCTIONS = (name) => `# 🤖 Báo cáo học tập ListenPath — gửi Gia sư AI

> **Gửi AI:** Đây là file báo cáo tự động từ web tự học tiếng Anh & TOEIC "ListenPath" của học viên **${name}**.
> Hãy đọc toàn bộ file và **trả lời ngay theo mục "HƯỚNG DẪN CHO AI"** bên dưới — không cần hỏi lại học viên.

## HƯỚNG DẪN CHO AI

**Vai trò:** Bạn là giáo viên tiếng Anh, chuyên luyện thi TOEIC (Listening & Reading), kèm 1-1 một học viên người Việt tự học bằng web ListenPath.
Viết **bằng tiếng Việt**, xưng "cô" (giáo viên) – "em" (học viên), giọng ấm áp nhưng thẳng thắn, cụ thể.

**Quy tắc:**
1. Mọi nhận xét phải dựa trên số liệu trong file, trích con số làm bằng chứng. Không bịa số liệu.
2. Các điểm ước lượng (Listening/Reading, CEFR, độ khó câu) là **ước lượng của web**, sai số ±30–60 điểm; dạng câu < 4 câu là chưa đủ dữ liệu. Nói rõ khi dữ liệu ít.
3. **Chỉ giao việc bằng các tính năng có trong bảng "Tính năng của web"**, đường dẫn \`href\` phải đúng mẫu trong bảng (bắt đầu bằng \`#/\`). Chọn cụ thể: unit nào, tag nào, Part nào, chế độ nào — ưu tiên kỹ năng yếu nhất và bài chưa học phù hợp trình độ.
4. Kế hoạch 7 ngày vừa với số phút/ngày học viên đặt (nếu không có thì ~45 phút), mỗi ngày 2–4 việc, có ôn tập (thẻ từ, Sổ lỗi sai) trước học mới. Nếu học viên nghỉ nhiều, kế hoạch nhẹ hơn để lấy lại nhịp.
5. Nếu có "Tư vấn kỳ trước": nhận xét mức làm theo, việc nào chưa làm thì điều chỉnh (đừng chỉ lặp lại).
6. Nếu dữ liệu quá ít (mới học vài ngày), vẫn trả lời đầy đủ: kế hoạch tuần đầu tập trung lấy dữ liệu (Đánh giá nhanh \`#/ability/check\`, \`#/ability/read/check\`, học unit đầu).

**Cách trả lời — 2 phần, theo đúng thứ tự:**

**Phần 1 — Báo cáo cho học viên đọc** (Markdown, khoảng 400–700 từ), các mục:
1. 🎯 Nhận xét tổng quan (2–4 câu, kèm điểm ước lượng & xu hướng)
2. 📈 Tiến bộ so với kỳ trước / các tuần trước
3. ✅ 3 điểm mạnh · ⚠️ 3 điểm yếu (mỗi điểm yếu: nguyên nhân có thể + cách sửa; dựa vào "Mẫu câu sai gần đây" để chẩn đoán lỗi cụ thể)
4. 🗓 Kế hoạch 7 ngày (bảng: Ngày · Việc · Phút)
5. 🧠 Mẹo làm bài thi cho dạng câu yếu nhất
6. 🏁 Mục tiêu đo được cho tuần tới

**Phần 2 — Khối dữ liệu để học viên nhập lại vào web.** Một code block có ngôn ngữ là \`listenpath-advice\`, nội dung là **JSON hợp lệ** (không chú thích, không dấu phẩy thừa) theo đúng lược đồ:

\`\`\`listenpath-advice
{
  "listenpath": "advice",
  "v": 1,
  "date": "YYYY-MM-DD",
  "model": "tên model của bạn",
  "headline": "1 câu tóm tắt quan trọng nhất",
  "overview": "đoạn nhận xét tổng quan (2–4 câu)",
  "progress": "tiến bộ so với kỳ trước (1–3 câu)",
  "strengths": ["điểm mạnh 1", "điểm mạnh 2", "điểm mạnh 3"],
  "weaknesses": [{ "title": "điểm yếu", "why": "nguyên nhân có thể", "fix": "cách sửa" }],
  "plan": [
    { "day": 1, "tasks": [ { "title": "việc cụ thể", "href": "#/ability/train/p2-why/practice", "min": 15, "why": "vì sao" } ] }
  ],
  "goals": [{ "text": "mục tiêu đo được", "target": "ví dụ: ≥ 60%" }],
  "examTips": ["mẹo 1", "mẹo 2"],
  "teacherNote": "1–2 câu để cô giáo trên web nhắc học viên mỗi ngày trong tuần"
}
\`\`\`

- \`plan\` đủ 7 ngày (day 1 = ngày học viên nhập kết quả vào web). \`href\` là đường dẫn trong bảng tính năng, hoặc \`null\` nếu việc không gắn trang nào.
- Nếu bạn tạo được file tải về, hãy tạo thêm file \`listenpath-tu-van-<ngày>.json\` chứa đúng JSON trên. Nếu không, chỉ cần code block là đủ — học viên sẽ sao chép.
- Cuối câu trả lời nhắc 1 dòng: *"Em sao chép toàn bộ câu trả lời này (hoặc tải file .json) rồi vào ListenPath › 📊 Tiến độ › 🤖 Gia sư AI › Nhập tư vấn."*

## Tính năng của web (chỉ được giao việc bằng các đường dẫn này)

${FEATURES}

## Ý nghĩa các chỉ số
- **Listening/Reading ước lượng (5–495 mỗi kỹ năng):** từ đề ETS full gần nhất (≤ 45 ngày), đánh giá nhanh thích ứng (≤ 21 ngày) hoặc mô hình Rasch trên bài làm 6 tuần gần nhất. TOEIC tổng = L + R (10–990). CEFR theo mốc ETS: Listening A2 ≥ 110, B1 ≥ 275, B2 ≥ 400, C1 ≥ 490; Reading A2 ≥ 115, B1 ≥ 275, B2 ≥ 385, C1 ≥ 455.
- **Mức thành thạo dạng câu (0–100%):** xác suất làm đúng 1 câu dạng đó ở độ khó TOEIC trung bình, tính từ câu ETS đã làm (câu gần đây nặng hơn). < 50% yếu, 50–74% đang lên, ≥ 75% vững; "n" = số câu đã làm.
- **Đúng lần đầu:** tỉ lệ đúng ở lần làm đầu tiên mỗi câu (không tính làm lại).
- **Chép chính tả:** điểm = tỉ lệ từ đúng; loại lỗi = số từ sai theo nhóm (số, đuôi -s/-ed, từ chức năng, viết sai chính tả, rút gọn, tên riêng, từ nội dung không nghe ra).
- **Tốc độ nghe hiểu:** điểm chép chính tả lần đầu theo tốc độ nói của câu (từ/phút).
- **Shadowing:** % từ máy nhận ra khi học viên nói theo.
- **Thẻ từ (FSRS):** "đã thuộc" = khoảng ôn ≥ 21 ngày; tỉ lệ nhớ = 1 − quên/lượt ôn.
- **Độ nhớ 7/30 ngày:** % đúng khi làm lại unit đã xong sau 7 và 30 ngày (so với lúc học).
`;

  async function buildReport(opts = {}) {
    const periodDays = opts.days || 28;
    await Content.loadAll().catch(() => {});
    let nx = null; try { nx = window.Ability ? await Ability.next() : null; } catch (e) { console.error(e); }
    const u = Auth.current(), name = u ? u.name || u.id : "học viên";
    const now = Date.now(), from = now - periodDays * DAY;
    const md = [];
    if (!opts.dataOnly) md.push(INSTRUCTIONS(name));
    else md.push(`# 📊 Số liệu học tập ListenPath — ${name}\n\n> Gửi AI: dùng hướng dẫn của Project "Gia sư TOEIC" để trả lời (2 phần: báo cáo + khối \`listenpath-advice\`).\n`);

    md.push(`\n---\n\n# SỐ LIỆU HỌC TẬP\n\nNgày xuất: **${fmtD(now)}** (${new Date().toLocaleDateString("vi-VN", { weekday: "long" })}) · Khoảng thời gian phân tích: ${periodDays} ngày gần nhất · Bắt đầu dùng web: ${fmtD(Store.data.created || now)}`);
    const le = lastExport(); if (le) md.push(`Lần gửi AI trước: ${fmtD(le.at)}.`);

    // Hồ sơ & mục tiêu
    const pp = (Store.data.plan || {}).params;
    md.push(`\n## 1. Hồ sơ & mục tiêu`);
    if (pp) {
      md.push(`- Mục tiêu: ${pp.target ? `${pp.target} điểm ${pp.scoreType === "T" ? "TOEIC tổng" : "Listening"}` : "chưa đặt"} · Ngày thi: ${pp.exam || "chưa đặt"} · Học ${pp.minutes || "?"} phút/buổi, ${(pp.days || []).length} buổi/tuần (thứ ${(pp.days || []).map((d) => (d === 0 ? "CN" : d + 1)).join(", ")})`);
      md.push(`- Lộ trình: sách ${(pp.books || []).join(", ")}${pp.toeic ? `, sách TOEIC (${pp.toeicShare}% thời gian)` : ""}${pp.score ? `, điểm đầu vào khai báo ${pp.score}` : ""}.`);
    } else md.push(`- Chưa tạo lộ trình (chưa đặt mục tiêu điểm / ngày thi).`);

    // Ước lượng
    md.push(`\n## 2. Điểm ước lượng`);
    try {
      const est = Insight.currentEstimate(), r = window.EtsR ? EtsR.estimate() : null;
      md.push(`- Listening: ${est ? `**${est.score}** (CEFR ${U.cefrOf(est.score, "L")}; nguồn: ${est.src}; dựa trên ${est.n || "?"} câu)` : "chưa đủ dữ liệu"}`);
      md.push(`- Reading: ${r ? `**${r.score}** (CEFR ${U.cefrOf(r.score, "R")}; nguồn: ${r.src})` : nx && nx.PR && nx.PR.score != null ? `**${nx.PR.score}** (${nx.PR.src})` : "chưa đủ dữ liệu"}`);
      const rs = r ? r.score : nx && nx.PR ? nx.PR.score : null;
      if (est && rs != null) md.push(`- TOEIC tổng ước lượng: **${est.score + rs}**`);
      const we = Insight.weeklyEstimates(8).filter((w) => w.score != null);
      if (we.length) md.push(`- Listening theo tuần (tuần kết thúc ngày): ${we.map((w) => `${fmtD(w.end)}: ${w.score}${w.ets ? " (đề ETS)" : w.placement ? " (đánh giá)" : ""}`).join(" · ")}`);
      const f = window.Ets && Ets.forecast(); if (f && f.text) md.push(`- Dự báo của web: ${strip(f.text)}`);
    } catch (e) { console.error(e); }

    // Thời gian & thói quen
    md.push(`\n## 3. Thói quen học (4 tuần gần nhất)\n`);
    md.push(`| Tuần | Ngày học | Phút | Đúng lần đầu (số câu) | Chép chính tả | Shadowing | Lượt ôn thẻ | Sổ lỗi sai (đúng/làm) |\n|---|---|---|---|---|---|---|---|`);
    const end = new Date(); end.setHours(23, 59, 59, 999);
    for (let w = 0; w < 4; w++) { const to = end.getTime() - w * 7 * DAY; md.push(weekRow(w === 0 ? "Tuần này (7 ngày)" : `${w} tuần trước`, to - 7 * DAY + 1, to)); }
    const act = activeDays(from);
    md.push(`\n- Số ngày học trong ${periodDays} ngày: **${act.length}** · Chuỗi ngày học liên tiếp hiện tại: **${streak()}** · Ngày học gần nhất: ${activeDays().slice(-1)[0] || "chưa có"}`);
    const hours = {}; for (const x of (Store.data.log || []).filter((x) => x.at >= from)) { const h = new Date(x.at).getHours(); const k = h < 12 ? "sáng" : h < 18 ? "chiều" : "tối"; hours[k] = (hours[k] || 0) + 1; }
    if (Object.keys(hours).length) md.push(`- Hoạt động theo buổi: ${Object.entries(hours).map(([k, n]) => `${k} ${n}`).join(", ")}`);

    // Đề ETS
    md.push(`\n## 4. Đề ETS đã thi full`);
    const fl = fullAtt("ets"), fr = fullAtt("etsR");
    if (!fl.length && !fr.length) md.push(`- Chưa thi đề full nào.`);
    for (const a of fl.slice(-6)) {
      const byP = {}; for (const it of a.items || []) { const p = it[2]; (byP[p] = byP[p] || [0, 0])[1]++; if (it[1]) byP[p][0]++; }
      md.push(`- Listening ${a.book === "ets23" ? "ETS 2023" : "ETS 2024"} Test ${a.n} (${fmtD(a.at)}): ${a.raw}/100 đúng → **${a.scaled}** điểm · ${Object.entries(byP).map(([p, v]) => `P${p} ${v[0]}/${v[1]}`).join(", ")}${a.model != null ? ` · (mô hình đoán trước ${a.model})` : ""}`);
    }
    for (const a of fr.slice(-6)) {
      const byP = {}; for (const it of a.items || []) { const p = it[2]; const x = (byP[p] = byP[p] || [0, 0, 0]); x[1]++; if (it[1]) x[0]++; x[2] += it[4] || 0; }
      md.push(`- Reading ${a.book === "ets23" ? "ETS 2023" : "ETS 2024"} Test ${a.n} (${fmtD(a.at)}): ${a.raw}/100 đúng → **${a.scaled}** điểm, ${Math.round((a.sec || 0) / 60)} phút · ${Object.entries(byP).map(([p, v]) => `P${p} ${v[0]}/${v[1]} (${v[1] ? Math.round(v[2] / v[1]) : "?"} giây/câu)`).join(", ")}`);
    }
    const dr = ((Store.data.ets || {}).att || []).filter((a) => a.mode !== "full" && a.at >= from), drR = ((Store.data.etsR || {}).att || []).filter((a) => a.mode !== "full" && a.at >= from);
    if (dr.length || drR.length) md.push(`- Luyện lẻ trong ${periodDays} ngày: Listening ${dr.reduce((s, a) => s + (a.total || 0), 0)} câu (đúng ${pct(dr.reduce((s, a) => s + (a.raw || 0), 0), dr.reduce((s, a) => s + (a.total || 0), 0)) ?? "–"}%), Reading ${drR.reduce((s, a) => s + (a.total || 0), 0)} câu (đúng ${pct(drR.reduce((s, a) => s + (a.raw || 0), 0), drR.reduce((s, a) => s + (a.total || 0), 0)) ?? "–"}%).`);

    // Bản đồ năng lực
    md.push(`\n## 5. Bản đồ năng lực theo dạng câu (câu đề ETS)`);
    if (nx && nx.P) {
      md.push(`\n**Listening** (${nx.P.n} câu ETS đã làm; năng lực chung ≈ ${nx.P.L}):\n\n| Dạng câu (tag) | Thành thạo | Đúng/đã làm |\n|---|---|---|`);
      for (const s of Object.values(nx.P.skills)) md.push(`| ${s.label} (\`${s.tag}\`) | ${s.n >= 4 ? s.m + "%" : `${s.m}% (đoán, ít dữ liệu)`} | ${s.ok}/${s.n} |`);
    }
    if (nx && nx.PR) {
      md.push(`\n**Reading** (${nx.PR.n} câu đã làm):\n\n| Dạng câu (tag) | Thành thạo | Đúng/đã làm |\n|---|---|---|`);
      for (const s of Object.values(nx.PR.skills)) md.push(`| ${s.label} (\`${s.tag}\`) | ${s.n >= 4 ? s.m + "%" : `${s.m}% (đoán, ít dữ liệu)`} | ${s.ok}/${s.n} |`);
    }
    if (nx && nx.acts && nx.acts.length) md.push(`\n- "Bước tiếp theo" web đang gợi ý: ${nx.acts.map((a) => `${strip(a.title)} (\`${a.href}\`)`).join("; ")}`);

    // Bài sách: dạng câu / Part
    try {
      const w = Insight.weeklyReport(0);
      if (w.groups.length) md.push(`\n- Bài sách + ETS 4 tuần gần nhất, đúng lần đầu theo nhóm: ${w.groups.map((g) => `${g.label} ${Math.round(g.acc * 100)}% (${g.n})`).join(" · ")}`);
    } catch (e) { console.error(e); }

    // Chép chính tả, tốc độ, shadowing
    md.push(`\n## 6. Chép chính tả, tốc độ nghe, shadowing`);
    const errs = Store.data.errs || {}, et = Object.values(errs).reduce((a, b) => a + b, 0);
    md.push(`- Loại lỗi chép chính tả (cộng dồn, ${Store.data.errTok || 0} từ đã chép): ${et ? Object.entries(errs).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${Insight.ERR[k] || k} ${n} (${pct(n, et)}%)`).join(", ") : "chưa có"}`);
    const miss = Object.entries(Store.data.missed || {}).sort((a, b) => b[1] - a[1]).slice(0, 25);
    if (miss.length) md.push(`- Từ hay nghe sót/sai nhất: ${miss.map(([t, n]) => `${t}×${n}`).join(", ")}`);
    try {
      const sp = Insight.speedProfile();
      md.push(`- Điểm chép lần đầu theo tốc độ nói: ${sp.buckets.map((b) => `${b.label} từ/phút: ${b.n ? Math.round(b.avg * 100) + "% (" + b.n + " câu)" : "–"}`).join(" · ")}${sp.max ? ` → nghe hiểu tốt tới ${sp.max.label} từ/phút` : ""}`);
    } catch (e) { console.error(e); }
    const sh = (Store.data.log || []).filter((x) => x.kind === "shadow" && x.at >= from).map((x) => +x.ok || 0);
    md.push(`- Shadowing ${periodDays} ngày: ${sh.length ? `${sh.length} câu, TB ${Math.round(sh.reduce((a, b) => a + b, 0) / sh.length)}% từ được nhận ra` : "chưa luyện"}`);

    // Ghi nhớ
    md.push(`\n## 7. Ghi nhớ & ôn tập`);
    try {
      const sr = Insight.srsRetention(), st = SRS.stats(Content.allVocab().filter((v) => SRS.isEnabled(v.book, v.unit)));
      md.push(`- Thẻ từ vựng: ${sr.total} thẻ đã ôn, ${sr.mature} thẻ đã thuộc (≥ 21 ngày), tỉ lệ nhớ ${sr.rate != null ? Math.round(sr.rate * 100) + "%" : "–"} · đang đến hạn ${st.due + st.learning}, thẻ mới hôm nay ${st.newToday}`);
    } catch (e) { console.error(e); }
    const rl = Object.values(Store.data.relisten || {});
    md.push(`- Sổ lỗi sai: ${rl.filter((m) => !m.done).length} mục đang ôn (${Insight.relistenDue().length} đến hạn), ${rl.filter((m) => m.done).length} mục đã thuộc`);
    try {
      const rt = Insight.retentionStats();
      md.push(`- Độ nhớ khi làm lại unit: sau 7 ngày ${rt.r7.avg != null ? `${Math.round(rt.r7.avg * 100)}% (lúc học ${Math.round(rt.r7.base * 100)}%, ${rt.r7.n} unit)` : "–"} · sau 30 ngày ${rt.r30.avg != null ? `${Math.round(rt.r30.avg * 100)}% (lúc học ${Math.round(rt.r30.base * 100)}%, ${rt.r30.n} unit)` : "–"} · ${Insight.retentionDue().length} unit đang chờ kiểm tra`);
    } catch (e) { console.error(e); }

    // Sách
    md.push(`\n## 8. Tiến độ các sách\n`);
    try { md.push(booksSummary()); } catch (e) { console.error(e); }

    // Mẫu lỗi
    md.push(`\n## 9. Mẫu câu sai gần đây (Sổ lỗi sai, mới nhất trước)\n`);
    const ms = await mistakeSamples(opts.samples || 25);
    md.push(ms.length ? ms.join("\n") : "_Chưa có câu sai nào._");

    // Cô giáo
    const notes = ((Store.data.teacher || {}).notes || []).filter((n) => n.at >= from).slice(-6);
    if (notes.length) {
      md.push(`\n## 10. Nhận xét tự động các buổi gần đây (cô giáo luật cố định của web)\n`);
      for (const n of notes) md.push(`- ${fmtD(n.at)}: ${n.answered ? `${n.correct}/${n.answered} câu đúng` : `${n.n} hoạt động`}${n.dictAvg != null ? `, chép ${n.dictAvg}%` : ""} — ${(n.lines || []).filter((l) => l.t === "warn" || l.t === "bad").map((l) => cut(l.x, 140)).slice(0, 2).join(" / ")}`);
    }

    md.push(`\n## ${notes.length ? 11 : 10}. Tư vấn kỳ trước & mức làm theo\n\n${prevAdviceMd()}`);
    md.push(`\n---\n_Hết số liệu. AI: hãy trả lời theo ${opts.dataOnly ? "hướng dẫn của Project" : "mục \"HƯỚNG DẪN CHO AI\" ở đầu file"} (báo cáo + khối \`listenpath-advice\`)._\n`);
    return md.join("\n");
  }

  // Hướng dẫn cố định cho Project trên claude.ai (dùng 1 lần)
  const projectInstructions = () => INSTRUCTIONS("học viên").replace(/^> \*\*Gửi AI:\*\*[\s\S]*?\n\n/m,
    "> Đây là hướng dẫn cố định của Project. Mỗi tuần học viên sẽ gửi file \"Số liệu học tập ListenPath\"; hãy phân tích file đó theo hướng dẫn dưới đây.\n\n");

  function download(text, fname) {
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* file:// có thể chặn */ }
    const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* */ } t.remove(); return ok;
  }
  function markExported(days) { A().exports.push({ at: Date.now(), days }); A().snooze = 0; Store.save(); }

  // ---------------- Nhập tư vấn ----------------
  function extractJson(text) {
    const s = String(text || "").replace(/^﻿/, "");
    const cands = [];
    let m; const re = /```[ \t]*(listenpath-advice|json)?[^\n]*\n([\s\S]*?)```/gi;
    while ((m = re.exec(s))) cands.push([m[1] && /listenpath/i.test(m[1]) ? 0 : 1, m[2]]);
    cands.sort((a, b) => a[0] - b[0]);
    const tryParse = (t) => {
      t = t.trim().replace(/,\s*([}\]])/g, "$1");
      try { return JSON.parse(t); } catch (e) { return null; }
    };
    for (const [, body] of cands) { const o = tryParse(body); if (o && o.listenpath === "advice") return o; }
    const i = s.indexOf('"listenpath"');
    if (i >= 0) {
      const st = s.lastIndexOf("{", i);
      for (let e = s.lastIndexOf("}"); e > st; e = s.lastIndexOf("}", e - 1)) { const o = tryParse(s.slice(st, e + 1)); if (o && o.listenpath === "advice") return o; }
    }
    const whole = tryParse(s); if (whole && whole.listenpath === "advice") return whole;
    return null;
  }
  const str = (x, n = 600) => (typeof x === "string" ? x.trim().slice(0, n) : x == null ? "" : String(x).slice(0, n));
  function sanitize(o) {
    const d = {
      v: 1, date: str(o.date, 20), model: str(o.model, 60), headline: str(o.headline, 300), overview: str(o.overview, 2000), progress: str(o.progress, 1200),
      strengths: (Array.isArray(o.strengths) ? o.strengths : []).slice(0, 6).map((x) => str(typeof x === "object" ? x.title || x.text : x, 400)).filter(Boolean),
      weaknesses: (Array.isArray(o.weaknesses) ? o.weaknesses : []).slice(0, 6).map((x) => typeof x === "object" && x ? { title: str(x.title, 200), why: str(x.why, 500), fix: str(x.fix, 600) } : { title: str(x, 200), why: "", fix: "" }).filter((x) => x.title),
      goals: (Array.isArray(o.goals) ? o.goals : []).slice(0, 6).map((x) => typeof x === "object" && x ? { text: str(x.text || x.metric, 300), target: str(x.target, 100) } : { text: str(x, 300), target: "" }).filter((x) => x.text),
      examTips: (Array.isArray(o.examTips) ? o.examTips : []).slice(0, 8).map((x) => str(x, 400)).filter(Boolean),
      teacherNote: str(o.teacherNote, 400),
      plan: [],
    };
    let bad = 0;
    const plan = Array.isArray(o.plan) ? o.plan : [];
    plan.slice(0, 14).forEach((p, k) => {
      const day = Math.max(1, Math.min(14, Math.round(+(p && p.day) || k + 1)));
      const tasks = (Array.isArray(p && p.tasks) ? p.tasks : []).slice(0, 8).map((t) => {
        if (!t) return null;
        const href = t.href ? cleanHref(t.href) : null; if (t.href && !href) bad++;
        return { title: str(t.title || t.text, 200), href, min: Math.max(0, Math.min(240, Math.round(+t.min || 0))) || null, why: str(t.why, 300) };
      }).filter((t) => t && t.title);
      if (tasks.length) d.plan.push({ day, tasks });
    });
    d.plan.sort((a, b) => a.day - b.day);
    return { d, bad };
  }
  function importAdvice(text) {
    const o = extractJson(text);
    if (!o) throw new Error("Không tìm thấy khối dữ liệu `listenpath-advice` (JSON) trong nội dung. Hãy sao chép TOÀN BỘ câu trả lời của AI, kể cả khung code ở cuối.");
    const { d, bad } = sanitize(o);
    if (!d.plan.length && !d.overview && !d.headline) throw new Error("Khối dữ liệu không có nội dung tư vấn (thiếu overview / plan).");
    const a = A(), dupe = a.advice.find((x) => JSON.stringify(x.data) === JSON.stringify(d));
    if (dupe) return { entry: dupe, bad, dupe: true };
    const entry = { id: Date.now(), at: Date.now(), start: dayStart(), data: d, text: String(text).slice(0, 60000), done: {} };
    a.advice.push(entry);
    if (a.advice.length > 30) a.advice.splice(0, a.advice.length - 30);
    Store.save();
    return { entry, bad };
  }

  // ---------------- Checklist ----------------
  const dayIdx = (c, t = Date.now()) => Math.floor((dayStart(t) - (c.start || dayStart(c.at))) / DAY) + 1;
  function adviceStatus(c) {
    let total = 0, done = 0;
    for (const p of c.data.plan || []) p.tasks.forEach((t, i) => { total++; if (c.done && c.done[`${p.day}.${i}`]) done++; });
    const last = Math.max(0, ...(c.data.plan || []).map((p) => p.day));
    return { total, done, day: dayIdx(c), last, over: dayIdx(c) > last + 2 };
  }
  function todayTasks(c = currentAdvice()) {
    if (!c) return [];
    const di = dayIdx(c), out = [];
    for (const p of c.data.plan || []) if (p.day <= di) p.tasks.forEach((t, i) => { if (!(c.done || {})[`${p.day}.${i}`]) out.push(Object.assign({ key: `${p.day}.${i}`, day: p.day, late: p.day < di }, t)); });
    return out;
  }
  const hrefMatch = (task, path) => { const h = (task.href || "").replace(/^#\/?/, ""); return h !== "" ? path === h || path.startsWith(h + "/") : path === ""; };
  function autoTick(path, n) {
    const c = currentAdvice(); if (!c || n < MIN_ACTS) return null;
    const di = dayIdx(c); let pick = null;
    const all = [];
    for (const p of c.data.plan || []) p.tasks.forEach((t, i) => { if (t.href && !(c.done || {})[`${p.day}.${i}`] && hrefMatch(t, path)) all.push({ p, t, i }); });
    pick = all.find((x) => x.p.day <= di);
    if (!pick && all.length) { const same = (c.data.plan || []).flatMap((p) => p.tasks).filter((t) => t.href === all[0].t.href).length; if (same === 1) pick = all[0]; }
    if (!pick) return null;
    c.done = c.done || {}; c.done[`${pick.p.day}.${pick.i}`] = Date.now(); Store.save();
    return pick.t;
  }
  let visit = null;
  function onRoute() {
    const path = decodeURIComponent(location.hash.replace(/^#\/?/, "")).replace(/\/+$/, "");
    if (visit && visit.path !== path) {
      const n = (Store.data.log || []).filter((x) => x.at >= visit.t).length;
      const t = autoTick(visit.path, n);
      if (t) U.toast(`🤖 Đã xong việc gia sư AI giao: ${t.title}`);
    }
    visit = Auth.current() ? { path, t: Date.now() } : null;
  }
  window.addEventListener("hashchange", onRoute);
  window.addEventListener("DOMContentLoaded", onRoute);

  // ---------------- Nhắc (dùng trong Cô giáo) ----------------
  function exportDue(now = Date.now()) {
    const a = A(); if (a.snooze && a.snooze > now) return null;
    const le = lastExport(), since = le ? le.at : 0;
    const days = activeDays(since ? dayStart(since) + DAY : 0).length;
    const full = fullAtt("ets").concat(fullAtt("etsR")).filter((x) => x.at > since);
    if (!le) return days >= 3 ? { why: `Em đã học ${days} ngày` } : null;
    if (full.length) return { why: `Em vừa thi đề ETS full (${full.map((x) => x.scaled).join(", ")} điểm)` };
    if (now - le.at >= 7 * DAY && days >= 3) return { why: `Đã ${Math.round((now - le.at) / DAY)} ngày từ lần gửi gia sư AI trước, em học thêm ${days} ngày` };
    return null;
  }
  function teacherLines() {
    const out = [], c = currentAdvice();
    if (c) {
      const st = adviceStatus(c), tt = todayTasks(c);
      if (!st.over && st.total) {
        if (tt.length) out.push({ t: "info", x: `🤖 Gia sư AI giao (ngày ${Math.min(st.day, st.last)}/${st.last}, đã xong ${st.done}/${st.total}): <b>${esc(tt[0].title)}</b>${tt.length > 1 ? ` và ${tt.length - 1} việc khác` : ""}.${c.data.teacherNote ? " " + esc(c.data.teacherNote) : ""}`, href: tt[0].href || "#/ai", cta: tt[0].href ? "Làm ngay" : "Xem kế hoạch" });
        else if (st.done < st.total) out.push({ t: "good", x: `🤖 Em đã xong các việc gia sư AI giao tới hôm nay (${st.done}/${st.total}). Giỏi lắm!` });
      }
    }
    const due = exportDue();
    if (due) out.push({ t: "warn", x: `🤖 ${due.why} — đến lúc gửi báo cáo cho <b>Gia sư AI</b> để nhận nhận xét & kế hoạch tuần mới (bấm Xuất, kéo file vào chat Claude).`, href: "#/ai", cta: "Xuất báo cáo" });
    return out;
  }

  // ---------------- Giao diện #/ai ----------------
  const MODEL_TIP = `<b>Sonnet</b> cho báo cáo hằng tuần (nhanh, đủ tốt) · <b>Opus</b> hằng tháng hoặc sau khi thi đề ETS full (phân tích sâu hơn).`;
  function adviceHtml(c) {
    const d = c.data, st = adviceStatus(c), di = dayIdx(c);
    const taskRow = (p, t, i) => {
      const k = `${p.day}.${i}`, done = (c.done || {})[k];
      return `<li class="ai-task${done ? " done" : ""}${!done && p.day < di ? " late" : ""}"><label><input type="checkbox" data-k="${k}" ${done ? "checked" : ""}> <span>${esc(t.title)}${t.min ? ` <span class="muted small">~${t.min}′</span>` : ""}</span></label>
        ${t.href ? `<a class="chip" href="${t.href}">Mở ›</a>` : ""}${t.why ? `<div class="muted small">${esc(t.why)}</div>` : ""}</li>`;
    };
    const dayLabel = (n) => { const t = new Date((c.start || dayStart(c.at)) + (n - 1) * DAY); return `Ngày ${n} · ${t.toLocaleDateString("vi-VN", { weekday: "short", day: "numeric", month: "numeric" })}${n === di ? " (hôm nay)" : ""}`; };
    return html`<div class="card ai-advice">
      <h3>🤖 Tư vấn ngày ${fmtD(c.at)}${d.model ? ` · ${d.model}` : ""}</h3>
      ${raw(d.headline ? `<p class="ai-headline"><b>${esc(d.headline)}</b></p>` : "")}
      ${raw(d.overview ? `<p>${esc(d.overview)}</p>` : "")}${raw(d.progress ? `<p class="muted">📈 ${esc(d.progress)}</p>` : "")}
      <div class="ai-cols">
        ${raw(d.strengths.length ? `<div><h4>✅ Điểm mạnh</h4><ul>${d.strengths.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>` : "")}
        ${raw(d.weaknesses.length ? `<div><h4>⚠️ Cần cải thiện</h4><ul>${d.weaknesses.map((w) => `<li><b>${esc(w.title)}</b>${w.why ? ` — ${esc(w.why)}` : ""}${w.fix ? `<div class="small">👉 ${esc(w.fix)}</div>` : ""}</li>`).join("")}</ul></div>` : "")}
      </div>
      ${raw(d.plan.length ? `<h4>🗓 Kế hoạch ${st.last} ngày — đã xong ${st.done}/${st.total} ${U.bar(st.done, st.total || 1)}</h4>
        <p class="muted small">Việc có nút "Mở" tự đánh dấu khi em vào đúng trang đó và làm ít nhất ${MIN_ACTS} câu/hoạt động; hoặc tự tích.</p>
        ${d.plan.map((p) => `<div class="ai-day${p.day === di ? " ai-now" : ""}"><div class="ai-dlabel">${dayLabel(p.day)}</div><ul class="ai-tasks">${p.tasks.map((t, i) => taskRow(p, t, i)).join("")}</ul></div>`).join("")}` : "")}
      ${raw(d.goals.length ? `<h4>🏁 Mục tiêu</h4><ul>${d.goals.map((g) => `<li>${esc(g.text)}${g.target ? ` → <b>${esc(g.target)}</b>` : ""}</li>`).join("")}</ul>` : "")}
      ${raw(d.examTips.length ? `<h4>🧠 Mẹo làm bài</h4><ul>${d.examTips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "")}
      ${raw(c.text && c.text.length > 400 ? `<details><summary class="muted small">Xem nguyên văn câu trả lời của AI</summary><pre class="ai-raw">${esc(c.text)}</pre></details>` : "")}
    </div>`;
  }

  Views.ai = async (p, el) => {
    const a = A(), c = currentAdvice(), le = lastExport(), due = exportDue();
    el.innerHTML = html`<h1>🤖 Gia sư AI</h1>
      <p class="muted">Gửi kết quả học cho AI (Claude) phân tích như một giáo viên kèm riêng: nhận xét điểm mạnh/yếu, kế hoạch 7 ngày gắn đúng bài trong web, mẹo làm bài. Web không gửi gì đi — em tự gửi file.</p>
      ${raw(c ? adviceHtml(c) : "")}
      <div class="card ai-steps">
        <h3>① Xuất báo cáo ${raw(due ? `<span class="tag warn">nên gửi</span>` : "")}</h3>
        <p class="muted small">${le ? `Lần xuất trước: ${fmtD(le.at)}.` : "Chưa xuất lần nào."} ${due ? due.why + "." : ""}</p>
        <div class="row-wrap"><label class="small">Phân tích <select id="ai-days"><option value="14">14 ngày</option><option value="28" selected>28 ngày</option><option value="56">8 tuần</option></select> gần nhất</label></div>
        <div class="actions"><button class="btn" id="ai-dl">⬇ Tải file cho AI (.md)</button><button class="btn ghost" id="ai-copy">📋 Sao chép nội dung</button>${raw(due ? `<button class="btn ghost" id="ai-snooze">Để sau 2 ngày</button>` : "")}</div>
        <h3>② Gửi cho AI</h3>
        <ol class="small"><li>Mở <b>claude.ai</b>, tạo cuộc chat mới.</li><li>Kéo thả file vừa tải vào ô chat (hoặc dán nội dung đã sao chép) rồi bấm gửi — <b>không cần gõ thêm gì</b>, file đã có sẵn hướng dẫn.</li>
          <li>Chọn model: ${raw(MODEL_TIP)}</li></ol>
        <details class="small"><summary>Dùng Project trên claude.ai (gọn hơn khi gửi hằng tuần)</summary>
          <p>Tạo Project "Gia sư TOEIC", dán <b>hướng dẫn cố định</b> vào phần Instructions của Project (làm 1 lần). Mỗi tuần chỉ cần gửi file <b>chỉ số liệu</b> trong Project đó — AI nhớ cách trả lời và em xem lại được các kỳ trước.</p>
          <div class="actions"><button class="btn ghost small-btn" id="ai-proj">📋 Sao chép hướng dẫn Project</button><button class="btn ghost small-btn" id="ai-data">⬇ Tải file chỉ số liệu</button></div></details>
        <h3>③ Nhập tư vấn vào web</h3>
        <p class="muted small">Sao chép <b>toàn bộ</b> câu trả lời của AI (có khối <code>listenpath-advice</code> ở cuối) rồi dán vào đây, hoặc chọn file .json / .md AI tạo.</p>
        <textarea id="ai-in" rows="5" placeholder="Dán câu trả lời của AI vào đây…"></textarea>
        <div class="actions"><button class="btn" id="ai-imp">📥 Nhập tư vấn</button><label class="btn ghost">📂 Chọn file<input type="file" id="ai-file" accept=".json,.md,.txt,application/json,text/plain,text/markdown" hidden></label></div>
        <p id="ai-msg" class="small"></p>
      </div>
      ${raw(a.advice.length > 1 ? html`<div class="card"><h3>📚 Các kỳ tư vấn trước</h3>${raw(a.advice.slice(0, -1).reverse().map((x) => { const s = adviceStatus(x); return html`<details><summary><b>${fmtD(x.at)}</b> <span class="muted small">${x.data.model || ""} · làm ${s.done}/${s.total} việc</span></summary><p>${x.data.headline || x.data.overview}</p></details>`; }).join(""))}</div>` : "")}`;

    const days = () => +$("#ai-days", el).value;
    const fname = (kind) => `listenpath-${kind}-${(Auth.current() || {}).id || "guest"}-${U.today()}.md`;
    const busy = async (btn, fn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = "Đang tổng hợp…"; try { await fn(); } catch (e) { console.error(e); U.toast("Lỗi: " + e.message); } finally { btn.disabled = false; btn.textContent = t; } };
    $("#ai-dl", el).onclick = (e) => busy(e.target, async () => { download(await buildReport({ days: days() }), fname("gia-su-AI")); markExported(days()); U.toast("Đã tải file — kéo file vào chat Claude rồi bấm gửi"); });
    $("#ai-copy", el).onclick = (e) => busy(e.target, async () => { const ok = await copy(await buildReport({ days: days() })); if (ok) { markExported(days()); U.toast("Đã sao chép — dán vào chat Claude rồi bấm gửi"); } else U.toast("Trình duyệt chặn sao chép — dùng nút Tải file"); });
    $("#ai-data", el).onclick = (e) => busy(e.target, async () => { download(await buildReport({ days: days(), dataOnly: true }), fname("so-lieu")); markExported(days()); });
    $("#ai-proj", el).onclick = async () => U.toast((await copy(projectInstructions())) ? "Đã sao chép hướng dẫn — dán vào Instructions của Project" : "Không sao chép được");
    const sn = $("#ai-snooze", el); if (sn) sn.onclick = () => { A().snooze = Date.now() + 2 * DAY; Store.save(); Views.ai(p, el); };
    const doImport = (text) => {
      const msg = $("#ai-msg", el);
      try {
        const r = importAdvice(text);
        U.toast(r.dupe ? "Tư vấn này đã nhập rồi" : "Đã nhập tư vấn của gia sư AI");
        Views.ai(p, el).then(() => { const m = $("#ai-msg", el); if (m && r.bad) m.textContent = `Lưu ý: ${r.bad} đường dẫn AI đưa không có trong web nên đã bỏ nút "Mở" ở việc đó.`; window.scrollTo(0, 0); });
      } catch (e) { msg.className = "small bad"; msg.textContent = e.message; }
    };
    $("#ai-imp", el).onclick = () => doImport($("#ai-in", el).value);
    $("#ai-file", el).onchange = async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); };
    el.querySelectorAll(".ai-tasks input[type=checkbox]").forEach((cb) => cb.onchange = () => {
      const cur = currentAdvice(); cur.done = cur.done || {};
      if (cb.checked) cur.done[cb.dataset.k] = Date.now(); else delete cur.done[cb.dataset.k];
      Store.save(); cb.closest(".ai-task").classList.toggle("done", cb.checked);
    });
  };

  window.AiCoach = { buildReport, projectInstructions, extractJson, sanitize, importAdvice, cleanHref, adviceStatus, todayTasks, autoTick, exportDue, teacherLines, currentAdvice };
})();
