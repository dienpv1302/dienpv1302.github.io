// Lặp lại ngắt quãng theo FSRS-4.5 (Free Spaced Repetition Scheduler), có bước học ngắn cho thẻ mới.
// Đánh giá: 1 = Quên, 2 = Khó, 3 = Được, 4 = Dễ.
(function () {
  const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461,
    2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
  const DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9;
  const MIN = 60e3, DAY = 864e5;
  const LEARN_STEPS = [1 * MIN, 10 * MIN], RELEARN_STEPS = [10 * MIN];

  const clampD = (d) => Math.min(10, Math.max(1, d));
  const D0 = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
  const retr = (days, s) => Math.pow(1 + (FACTOR * days) / s, DECAY);
  const nextD = (d, g) => clampD(W[7] * D0(4) + (1 - W[7]) * (d - W[6] * (g - 3)));
  const sSuccess = (d, s, r, g) => s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1)
    * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1) + 1);
  const sFail = (d, s, r) => Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
  const ivlDays = (s) => Math.min(36500, Math.max(1, Math.round((s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1))));

  // Chuyển thẻ sang trạng thái mới sau khi chấm g (không thay đổi thẻ gốc)
  function schedule(card, g, now = Date.now()) {
    const c = Object.assign({}, card);
    c.reps = (c.reps || 0) + 1;
    if (!c.state || c.state === "new") {
      c.s = W[g - 1]; c.d = D0(g);
      if (g === 4) { c.state = "review"; c.due = now + ivlDays(c.s) * DAY; }
      else { c.state = "learning"; c.step = g === 3 ? 1 : 0; c.due = now + (g === 2 ? 5 * MIN : LEARN_STEPS[c.step]); }
    } else if (c.state === "learning" || c.state === "relearning") {
      const steps = c.state === "learning" ? LEARN_STEPS : RELEARN_STEPS;
      c.d = nextD(c.d, g);
      if (g === 1) { c.step = 0; c.due = now + steps[0]; }
      else if (g === 2) { c.due = now + steps[Math.min(c.step, steps.length - 1)]; }
      else if (g === 4 || c.step + 1 >= steps.length) {
        if (g === 4) c.s = Math.max(c.s, W[3] * 0.5);
        c.state = "review"; c.step = 0; c.due = now + ivlDays(c.s) * DAY;
      } else { c.step++; c.due = now + steps[c.step]; }
    } else {
      const days = Math.max(0, (now - (c.last || now)) / DAY);
      const r = retr(days, c.s);
      if (g === 1) {
        c.lapses = (c.lapses || 0) + 1; c.s = sFail(c.d, c.s, r); c.d = nextD(c.d, g);
        c.state = "relearning"; c.step = 0; c.due = now + RELEARN_STEPS[0];
      } else {
        c.s = sSuccess(c.d, c.s, r, g); c.d = nextD(c.d, g);
        c.due = now + ivlDays(c.s) * DAY;
      }
    }
    c.last = now;
    return c;
  }

  // Xem trước khoảng thời gian cho 4 nút
  function preview(card, now = Date.now()) {
    return [1, 2, 3, 4].map((g) => fmtIvl(schedule(card, g, now).due - now));
  }
  function fmtIvl(ms) {
    if (ms < 60 * MIN) return Math.max(1, Math.round(ms / MIN)) + " phút";
    if (ms < DAY) return Math.round(ms / (60 * MIN)) + " giờ";
    const d = Math.round(ms / DAY);
    if (d < 31) return d + " ngày";
    if (d < 365) return (d / 30).toFixed(1).replace(/\.0$/, "") + " tháng";
    return (d / 365).toFixed(1).replace(/\.0$/, "") + " năm";
  }

  const SRS = {
    schedule, preview, fmtIvl,
    cards() { return Store.data.srs; },
    unitKey: (book, unit) => `${book}:${unit}`,
    enabledUnits() { return (Store.data.srsUnits = Store.data.srsUnits || {}); },
    isEnabled(book, unit) { return !!SRS.enabledUnits()[SRS.unitKey(book, unit)]; },
    setEnabled(book, unit, on) {
      const m = SRS.enabledUnits(), k = SRS.unitKey(book, unit);
      if (on) m[k] = Date.now(); else delete m[k];
      Store.save();
    },
    cardId: (book, unit, word) => `${book}:${unit}:${word}`,
    get(id) { return Store.data.srs[id]; },
    answer(id, g, meta) {
      const before = Store.data.srs[id] || Object.assign({ id, state: "new", created: Date.now() }, meta);
      const wasNew = !before.state || before.state === "new";
      Store.data.srs[id] = schedule(before, g);
      const d = Store.day(); d.review++; if (wasNew) d.newCards++;
      Store.log("srs", id, g);
    },
    // Đếm số thẻ đến hạn / mới còn được học hôm nay
    stats(allVocab) {
      const now = Date.now(), cards = Store.data.srs;
      let due = 0, learning = 0, newAvail = 0, total = 0, mature = 0;
      for (const v of allVocab) {
        const c = cards[v.id];
        if (!c || c.state === "new") { newAvail++; continue; }
        total++;
        if (c.state === "review" && c.s >= 21) mature++;
        if (c.due <= now) { if (c.state === "review") due++; else learning++; }
      }
      const newLeft = Math.max(0, (Store.settings.newPerDay || 15) - (Store.day().newCards || 0));
      return { due, learning, newAvail, newToday: Math.min(newLeft, newAvail), total, mature };
    },
    // Dự báo số thẻ đến hạn trong 14 ngày tới
    forecast(days = 14) {
      const out = new Array(days).fill(0), start = new Date(); start.setHours(0, 0, 0, 0);
      for (const c of Object.values(Store.data.srs)) {
        if (!c.due || c.state === "new") continue;
        const i = Math.max(0, Math.floor((c.due - start.getTime()) / DAY));
        if (i < days) out[i]++;
      }
      return out;
    },
  };
  window.SRS = SRS;
})();
