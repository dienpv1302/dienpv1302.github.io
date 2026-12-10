// Trình phát audio dùng chung (thanh dưới đáy màn hình).
// Phát cả track hoặc một đoạn [start, end] — tự dừng ở cuối đoạn.
(function () {
  const audio = new Audio();
  // chỉ tải phần đầu file; khi phát/tua thì tải đúng đoạn cần nghe (khi đưa lên mạng không kéo cả file ETS 44 MB)
  audio.preload = "metadata";
  let seg = null;     // {start, end}
  let cur = null;     // {trackId, file, label}
  let raf = 0;
  const listeners = new Set();

  const P = {
    audio,
    get current() { return cur; },
    get segment() { return seg; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // track: id trong manifest hoặc đường dẫn file
    async play(track, start = null, end = null, label = "") {
      const t = typeof track === "string" ? Content.track(track) : track;
      const file = t ? t.file : track;
      const src = U.encPath(file);
      if (!cur || cur.file !== file) {
        audio.src = src;
        cur = { trackId: t && t.id, file, label };
        await new Promise((res, rej) => {
          const ok = () => { cleanup(); res(); }, bad = () => { cleanup(); rej(new Error("Không mở được file audio: " + file)); };
          const cleanup = () => { audio.removeEventListener("loadedmetadata", ok); audio.removeEventListener("error", bad); };
          audio.addEventListener("loadedmetadata", ok); audio.addEventListener("error", bad);
        }).catch((e) => { U.toast(e.message, 4000); throw e; });
      }
      cur.label = label || (t ? Content.trackLabel(t) : file);
      seg = start != null ? { start, end: end ?? audio.duration } : null;
      audio.playbackRate = Store.settings.rate || 1;
      audio.currentTime = seg ? Math.max(0, seg.start - 0.05) : 0;
      await audio.play();
      watch();
      emit();
    },
    replay() { if (!cur) return; if (seg) { audio.currentTime = Math.max(0, seg.start - 0.05); } else audio.currentTime = 0; audio.play(); watch(); },
    toggle() { if (!cur) return; if (audio.paused) { if (seg && audio.currentTime >= seg.end - 0.05) audio.currentTime = seg.start; audio.play(); watch(); } else audio.pause(); },
    stop() { audio.pause(); },
    back(sec = 3) { audio.currentTime = Math.max(seg ? seg.start : 0, audio.currentTime - sec); },
    setRate(r) { Store.setSetting("rate", r); audio.playbackRate = r; emit(); },
    clearSegment() { seg = null; emit(); },
  };

  function watch() {
    cancelAnimationFrame(raf);
    const tick = () => {
      if (seg && audio.currentTime >= seg.end) { audio.pause(); audio.currentTime = seg.end; emit(); return; }
      emit();
      if (!audio.paused) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  let lastEmit = 0;
  function emit(force) {
    const now = performance.now();
    if (!force && now - lastEmit < 100 && !audio.paused) return;
    lastEmit = now;
    listeners.forEach((fn) => fn());
  }
  ["play", "pause", "ended", "ratechange"].forEach((e) => audio.addEventListener(e, () => emit(true)));

  // ---------- Thanh phát ----------
  function renderBar() {
    const bar = U.$("#player");
    if (!bar) return;
    if (!cur) { bar.classList.add("empty"); return; }
    bar.classList.remove("empty");
    const d = audio.duration || 0, t = audio.currentTime || 0;
    U.$(".pl-label", bar).textContent = cur.label;
    U.$(".pl-toggle", bar).textContent = audio.paused ? "▶" : "❚❚";
    U.$(".pl-time", bar).textContent = `${U.fmtTime(t)} / ${U.fmtTime(d)}`;
    const range = U.$(".pl-seek", bar);
    if (!range.matches(":active")) { range.max = d || 0; range.value = t; }
    const mark = U.$(".pl-seg", bar);
    if (seg && d) { mark.style.display = ""; mark.style.left = (seg.start / d) * 100 + "%"; mark.style.width = ((seg.end - seg.start) / d) * 100 + "%"; }
    else mark.style.display = "none";
    U.$(".pl-rate", bar).value = String(Store.settings.rate || 1);
    U.$(".pl-full", bar).style.visibility = seg ? "visible" : "hidden";
  }
  P.onChange(renderBar);

  P.mountBar = () => {
    const bar = U.$("#player");
    bar.innerHTML = `
      <button class="pl-toggle" title="Phát/Tạm dừng (Ctrl+.)">▶</button>
      <button class="pl-replay" title="Nghe lại đoạn (Ctrl+Space)">↻</button>
      <button class="pl-back" title="Lùi 3 giây (Ctrl+←)">−3s</button>
      <div class="pl-main"><div class="pl-label"></div>
        <div class="pl-track"><input class="pl-seek" type="range" min="0" step="0.01" value="0"><div class="pl-seg"></div></div></div>
      <span class="pl-time">--:--</span>
      <button class="pl-full" title="Bỏ giới hạn đoạn, nghe tiếp cả track">⤢</button>
      <select class="pl-rate" title="Tốc độ">${[0.6, 0.75, 0.85, 1, 1.15, 1.25].map((r) => `<option value="${r}">${r}x</option>`).join("")}</select>`;
    U.$(".pl-toggle", bar).onclick = P.toggle;
    U.$(".pl-replay", bar).onclick = P.replay;
    U.$(".pl-back", bar).onclick = () => P.back(3);
    U.$(".pl-full", bar).onclick = () => { P.clearSegment(); if (audio.paused) audio.play(); };
    U.$(".pl-rate", bar).onchange = (e) => P.setRate(parseFloat(e.target.value));
    U.$(".pl-seek", bar).oninput = (e) => { audio.currentTime = parseFloat(e.target.value); if (seg && (audio.currentTime < seg.start || audio.currentTime > seg.end)) seg = null; emit(true); };
    renderBar();
  };

  document.addEventListener("keydown", (e) => {
    if (!e.ctrlKey) return;
    // đang thi (body.exam-mode): không cho nghe lại / tua / dừng bằng phím tắt — chỉ cho dừng nếu bài thi bật "Cho phép tạm dừng"
    if (document.body.classList.contains("exam-mode")) {
      if (["Space", "Period"].includes(e.code) || e.key === "ArrowLeft") e.preventDefault();
      if (e.code === "Period" && document.body.classList.contains("exam-pause-ok")) P.toggle();
      return;
    }
    if (e.code === "Space") { e.preventDefault(); P.replay(); }
    else if (e.code === "Period") { e.preventDefault(); P.toggle(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); P.back(3); }
  });

  // Đọc 1 từ bằng giọng máy (Web Speech API, chạy offline với giọng có sẵn của Windows)
  P.speak = (text, rate = 0.9) => {
    if (!window.speechSynthesis) return U.toast("Trình duyệt không hỗ trợ đọc văn bản");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US"; u.rate = rate;
    const want = Store.settings.voice;
    const v = speechSynthesis.getVoices().find((x) => x.name === want) || speechSynthesis.getVoices().find((x) => /^en(-|_)US/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  };

  window.Player = P;
})();
