// Trang hướng dẫn "Cách học 1 unit hiệu quả" (#/guide, #/guide/:book/:n).
// Nếu biết unit đang học (tham số hoặc Store.data.lastUnit) thì mỗi bước có nút mở đúng tab của unit đó.
(function () {
  const { html, raw } = U;

  const STEPS = [
    { min: "5–10′", icon: "🔁", title: "Khởi động: ôn bài cũ trước", tab: null, href: "#/relisten", hrefLabel: "Mở Sổ lỗi sai",
      what: ["Làm các mục đến hạn trong Sổ lỗi sai (badge ở menu 🎯 Luyện tập).", "Ôn thẻ từ vựng đến hạn ở 🧠 Từ vựng."],
      why: "Ôn đúng lúc sắp quên giữ kiến thức lâu hơn nhiều so với học bài mới liên tục." },
    { min: "5′", icon: "🧠", title: "Làm quen từ vựng của unit", tab: "vocab",
      what: ["Đọc lướt bảng từ, bấm 🔈 nghe phát âm từng từ, chú ý trọng âm.", "Bấm <b>Đưa vào ôn tập</b> để từ của unit vào lịch SRS."],
      why: "Biết trước từ khoá thì khi nghe não không phải vừa đoán nghĩa vừa bắt âm." },
    { min: "10′", icon: "🎧", title: "Nghe lần 1 — không nhìn lời", tab: "lesson",
      what: ["<b>Đọc câu hỏi trước</b>, gạch từ khoá (tên, số, thời gian, việc cần làm).", "Bấm <b>▶ Nghe cả bài</b>, chọn đáp án ngay trong lúc nghe. Không tra từ, không xem lời thoại.", "Với sách TOEIC: tắt 🇻🇳 bản dịch ở lần nghe này."],
      why: "Giống phòng thi: chỉ nghe 1 lần, phải bắt được ý chính và chi tiết cần tìm." },
    { min: "5′", icon: "🔍", title: "Nghe lần 2 — kiểm tra từng đoạn", tab: "lesson",
      what: ["Câu nào chưa chắc thì bấm <b>▶ số đoạn</b> bên cạnh câu hỏi để nghe lại đúng đoạn chứa đáp án.", "Rồi mới bấm <b>Kiểm tra</b>. Câu sai sẽ tự vào Sổ lỗi sai."],
      why: "Kết quả lần đầu được dùng để ước lượng điểm — hãy làm thật, đừng xem đáp án trước." },
    { min: "5–10′", icon: "📝", title: "Đọc lời thoại, tìm chỗ không nghe ra", tab: "lesson",
      what: ["Bấm <b>📝 Hiện lời thoại</b>, đọc và đối chiếu với điều mình nghe được.", "Bấm vào từng câu để nghe lại câu đó; chú ý nối âm, nuốt âm (gonna, wanna, did you → /dɪdʒə/).", "Sách TOEIC: bật 🇻🇳 bản dịch, làm <b>Trò chơi tư duy</b> (gõ cụm tiếng Anh thay cho phần tiếng Việt)."],
      why: "Lỗi nghe thường do âm thật khác chữ viết, không phải do không biết từ." },
    { min: "10–15′", icon: "✍", title: "Chép chính tả", tab: "dict",
      what: ["Mới học: chế độ <b>Điền từ còn thiếu</b>. Khá hơn: <b>Gõ cả câu</b>.", "Nghe tối đa 3 lần rồi mới gõ; câu khó dùng 🐢 0.75x hoặc <b>Nghe cả đoạn</b> để có ngữ cảnh.", "Xem từ tô đỏ: thiếu a/the/of, đuôi -s/-ed hay số? Thống kê sẽ tự gom loại lỗi."],
      why: "Chép chính tả buộc nghe từng từ — cách nhanh nhất để lộ ra điểm yếu cụ thể." },
    { min: "10′", icon: "🗣", title: "Shadowing — nói theo", tab: "shadow",
      what: ["Bắt đầu với <b>Nghe rồi nói</b>, tốc độ 0.85x; khi đạt ≥ 80% thì chuyển <b>Nói đè</b> 1x (đeo tai nghe).", "Bắt chước cả ngữ điệu, chỗ ngắt, nối âm — không chỉ đọc đúng chữ.", "Nghe lại bản ghi A/B để so với giọng mẫu."],
      why: "Nói được đúng tốc độ thì nghe ở tốc độ đó dễ hơn hẳn." },
    { min: "2′", icon: "✅", title: "Kết thúc buổi", tab: null, href: "#/stats", hrefLabel: "Xem Thống kê",
      what: ["Xem việc của buổi trong 📅 Lộ trình đã tự đánh dấu ✓ chưa.", "Cuối tuần đọc <b>Báo cáo tuần</b> ở 📊 Thống kê và làm theo gợi ý."],
      why: "Biết mình đang tiến bộ ở đâu giúp duy trì động lực." },
  ];

  const PLAN_TIME = [
    ["30 phút/ngày", "Ôn bài cũ 5′ · Nghe lần 1 + 2 (10′) · Đọc lời thoại 5′ · Chép chính tả 10′. Shadowing để buổi sau (1 unit = 2 buổi)."],
    ["60 phút/ngày", "Đủ 8 bước, mỗi buổi khoảng 1 unit."],
    ["90 phút/ngày", "Đủ 8 bước + làm thêm 10 câu Phản xạ Part 2 và 1 bài thi thử / tuần."],
  ];
  const WEAK = [
    ["Sai câu hỏi về số, ngày, giá", "Chép chính tả các câu có số; ôn Basic Unit 5 (Dates), 12 (Prices), 21 (Directions)."],
    ["Sai câu ý chính / suy luận", "Sau khi nghe, tóm tắt bài bằng 1 câu tiếng Việt trước khi làm bài; luyện Expanding và câu \"most likely\" ở sách TOEIC."],
    ["Chép thiếu a, the, of, to…", "Dùng chế độ Gõ cả câu, nghe 0.75x; shadowing để quen các từ đọc lướt."],
    ["Chép sai đuôi -s, -ed", "Làm lại phần Pronunciation về -s/-ed; khi chép, nghe kỹ âm cuối trước từ tiếp theo."],
    ["Nghe được chữ nhưng viết sai", "Ôn thẻ từ vựng chế độ Nghe & gõ."],
    ["Nghe chậm thì hiểu, tốc độ thật thì không", "Xem \"Tốc độ nghe hiểu\" trong Thống kê; shadowing nói đè 1x, sau đó nghe bài cũ ở 1.1–1.2x."],
    ["Quên bài đã học", "Làm Sổ lỗi sai mỗi ngày; kiểm tra độ nhớ sau 7/30 ngày sẽ tự xuất hiện."],
  ];

  Views.guide = async ({ book, n }, el) => {
    await Content.loadAll();
    let cur = book && n ? { book, n: +n } : Store.data.lastUnit;
    if (cur && !Content.book(cur.book)?.units[cur.n - 1]) cur = null;
    const b = cur ? Content.book(cur.book) : null;
    const meta = cur ? b.units[cur.n - 1] : null;
    const has = cur && Content.hasContent(cur.book, cur.n);
    const base = cur ? `#/book/${cur.book}/unit/${cur.n}` : null;
    const stepBtn = (s) => {
      if (s.href) return html`<a class="btn ghost small-btn" href="${s.href}">${s.hrefLabel} ›</a>`;
      if (!has || !s.tab) return "";
      return html`<a class="btn ghost small-btn" href="${base}/${s.tab}">Mở tab này · ${b.title} ${Content.unitWord(cur.book)} ${cur.n} ›</a>`;
    };
    el.innerHTML = html`
      <h1>💡 Cách học 1 unit hiệu quả</h1>
      <p class="muted">Quy trình khoảng <b>60 phút</b> cho một unit (hoặc một chuyên đề TOEIC): nghe như đi thi trước, sau đó mới mổ xẻ lời thoại, chép và nói theo.</p>
      ${raw(cur ? html`<div class="card guide-cur" style="--c:${b.color}">Đang áp dụng cho: <b>${b.title} · ${Content.unitWord(cur.book)} ${cur.n}: ${meta.title}</b>
        ${raw(has ? "" : `<span class="muted small"> (chưa có bài tập — chỉ nghe audio)</span>`)} · <a href="#/books">chọn unit khác</a></div>`
        : `<div class="card guide-cur">Chưa mở unit nào. <a href="#/books">Chọn sách và unit</a> rồi quay lại trang này, hoặc làm <a href="#/placement">kiểm tra đầu vào</a> để biết nên học bài nào.</div>`)}
      <ol class="guide-steps">
        ${STEPS.map((s, i) => raw(html`<li class="card guide-step">
          <div class="gs-head"><span class="gs-n">${i + 1}</span><h3>${s.icon} ${s.title}</h3><span class="tag">${s.min}</span></div>
          <ul>${raw(s.what.map((w) => `<li>${w}</li>`).join(""))}</ul>
          <p class="muted small">Vì sao: ${s.why}</p>
          ${raw(stepBtn(s))}</li>`))}
      </ol>
      <div class="row2">
        <div class="card"><h3>📗 Với chuyên đề TOEIC</h3>
          <ul class="small"><li>Phần 1 (đọc và nghe): đọc song ngữ, nghe 2 lần, làm Trò chơi tư duy — cụm sai được cộng vào từ hay sai.</li>
            <li>Practice 1–3 (Part 3/4): làm như bước 3–4 ở trên, chú ý câu hỏi "Why is the woman calling?", "What will the man probably do next?".</li>
            <li>Học xong cả chuyên đề: bấm <b>⏱ Thi thử</b> ở đầu trang để làm lại 3 bài liên tục, không xem lời.</li></ul></div>
        <div class="card"><h3>🗓 Nhịp ôn sau khi học</h3>
          <ul class="small"><li><b>Ngày hôm sau</b>: câu sai xuất hiện trong Sổ lỗi sai.</li>
            <li><b>Sau 4 unit</b>: làm bài Testing của nhóm đó bằng chế độ <b>⏱ Thi thử tính giờ</b>.</li>
            <li><b>Sau 7 và 30 ngày</b>: app tự hỏi lại 4 câu của unit để đo độ nhớ.</li>
            <li><b>Mỗi 4–6 tuần</b>: làm lại <a href="#/placement">kiểm tra đầu vào</a> để xem điểm ước lượng.</li></ul></div>
      </div>
      <div class="row2">
        <div class="card"><h3>⏰ Ít hay nhiều thời gian</h3>
          ${raw(PLAN_TIME.map(([t, d]) => html`<p class="small"><b>${t}:</b> ${d}</p>`).join(""))}
          <p class="small"><a href="#/plan">Tạo lộ trình theo số phút mỗi ngày ›</a></p></div>
        <div class="card"><h3>🩺 Gặp khó thì làm gì</h3>
          ${raw(WEAK.map(([k, v]) => html`<p class="small"><b>${k}</b> → ${v}</p>`).join(""))}</div>
      </div>
      <div class="card muted small"><h3>⌨ Phím tắt</h3>
        <p><kbd>Ctrl</kbd>+<kbd>Space</kbd> nghe lại đoạn · <kbd>Ctrl</kbd>+<kbd>.</kbd> phát/dừng · <kbd>Ctrl</kbd>+<kbd>←</kbd> lùi 3 giây ·
          <kbd>Enter</kbd> kiểm tra / sang câu sau (chép chính tả, shadowing) · Chép chính tả: <kbd>Ctrl</kbd>+<kbd>↓</kbd> (hoặc <kbd>Ctrl</kbd>+<kbd>Enter</kbd>) câu sau, <kbd>Ctrl</kbd>+<kbd>↑</kbd> câu trước · Phản xạ Part 2: <kbd>A</kbd>/<kbd>B</kbd>/<kbd>C</kbd> ·
          Ôn thẻ: <kbd>Space</kbd> lật thẻ, <kbd>1</kbd>–<kbd>4</kbd> chấm điểm.</p></div>`;
  };
})();
