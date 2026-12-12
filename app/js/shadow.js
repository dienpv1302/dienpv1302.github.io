// Tab Shadowing: nghe từng câu rồi nói theo (hoặc nói đè cùng audio).
// Nhận dạng giọng nói bằng Web Speech API của trình duyệt (Chrome/Edge — thường cần internet,
// Chrome bản mới có thể nhận dạng trên máy). Đồng thời ghi âm để nghe lại xen kẽ A/B.
(function () {
  const { html, raw, esc, $, $$ } = U;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Safari (Mac, iPhone, iPad — mọi trình duyệt trên iOS đều là WebKit):
  //  - chỉ cho bật nhận dạng NGAY trong lúc người dùng bấm (không được sau khi phát xong câu mẫu);
  //  - thường không cho vừa giữ micro để ghi âm vừa nhận dạng (nhất là iOS).
  const UA = navigator.userAgent;
  const IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // Điện thoại (iOS, Android): nhận dạng giọng nói chiếm micro → bản ghi âm chạy song song thường bị CÂM;
  // micro còn mở thì loa chuyển sang chế độ gọi điện (tiếng rất nhỏ/không có). Xử lý ở finish() + nút ⏺ Ghi giọng.
  const MOBILE = /Android/i.test(UA) || /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const SAFARI = IOS || (/Safari\//.test(UA) && !/Chrome|Chromium|CriOS|Edg|OPR|Android|FxiOS/.test(UA));
  const EXCL_KEY = "tfl.shadowSafariExclusive";
  const debugLines = [];
  const errorInfo = (e) => ({ name: e && e.name, message: String((e && e.message) || e || "").slice(0, 300) });
  function debug(event, detail = {}) {
    debugLines.push(`${new Date().toISOString()} ${event} ${JSON.stringify(detail)}`);
    if (debugLines.length > 200) debugLines.shift();
    const box = document.getElementById("s-debug");
    if (box) box.value = debugLines.join("\n");
  }
  const audioInfo = (a) => ({
    paused: a.paused, muted: a.muted, volume: a.volume, currentTime: a.currentTime,
    readyState: a.readyState, networkState: a.networkState,
    duration: Number.isFinite(a.duration) ? a.duration : String(a.duration),
    error: a.error ? { code: a.error.code, message: a.error.message } : null,
  });
  const trackInfo = (stream) => stream.getAudioTracks().map((t) => ({
    readyState: t.readyState, enabled: t.enabled, muted: t.muted,
  }));
  // true = Safari chỉ nhận dạng, không ghi âm A/B (mặc định trên iOS; tự bật trên Mac nếu ghi âm làm hỏng nhận dạng)
  // iPhone/iPad: ghi song song bằng PCM/WAV (MediaRecorder của Safari hay trả 0 byte) → mặc định BẬT như máy tính;
  // tự tắt (lưu khoá riêng) nếu bản ghi câm hoặc nhận dạng hỏng khi ghi cùng lúc.
  const SILENT_KEY = "tfl.shadowRecSilent";   // Android: bản ghi song song từng bị câm → hiện ⏺ Ghi giọng
  const XKEY = IOS ? "tfl.shadowIosExclusive" : EXCL_KEY;
  let exclusive = SAFARI && localStorage.getItem(XKEY) === "1";
  let micStream = null;      // dùng lại giữa các lần ghi để không phải xin quyền liên tục
  const releaseMic = () => {
    if (micStream) {
      debug("mic.release", { tracks: trackInfo(micStream) });
      micStream.getTracks().forEach((t) => t.stop()); micStream = null;
    }
  };
  // iOS: micro còn mở → phiên âm thanh ở chế độ gọi điện, mọi tiếng phát của trang bị tắt/rất nhỏ
  const setSession = (type) => {
    try {
      const session = navigator.audioSession;
      if (session) session.type = type;
      debug("audioSession.set", { requested: type, supported: !!session, type: session && session.type, state: session && session.state });
    } catch (e) { debug("audioSession.error", errorInfo(e)); }
  };
  const toPlayback = () => { if (MOBILE) releaseMic(); if (IOS) setSession("playback"); };
  let localMode = null;      // null = chưa kiểm tra, true = nhận dạng trên máy, false = online
  let muteNote = false;
  const recordings = {};     // lineId -> blob URL (chỉ giữ trong phiên, không lưu)
  const myAudio = new Audio();
  for (const [name, audio] of [["sample", Player.audio], ["mine", myAudio]]) {
    for (const event of ["loadstart", "loadedmetadata", "canplay", "playing", "pause", "ended", "waiting", "stalled", "error"]) {
      audio.addEventListener(event, () => {
        if (document.getElementById("sh-root")) debug(`audio.${name}.${event}`, audioInfo(audio));
      });
    }
  }
  function observeRecorder(recorder, kind) {
    debug("recorder.created", { kind, mimeType: recorder.mimeType, state: recorder.state });
    for (const event of ["start", "stop", "pause", "resume"]) {
      recorder.addEventListener(event, () => debug(`recorder.${event}`, { kind, state: recorder.state, mimeType: recorder.mimeType }));
    }
    recorder.addEventListener("dataavailable", (e) => debug("recorder.data", { kind, bytes: e.data.size, mimeType: e.data.type }));
    recorder.addEventListener("error", (e) => {
      debug("recorder.error", { kind, ...errorInfo(e.error || e) });
      U.toast("Ghi âm gặp lỗi — mở Nhật ký debug Shadowing để sao chép log.", 5000);
    });
  }

  // ---------- Tiện ích ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitPlayerStop = () => new Promise((res) => {
    const a = Player.audio;
    if (a.paused) return res();
    const done = () => { a.removeEventListener("pause", done); a.removeEventListener("ended", done); res(); };
    a.addEventListener("pause", done); a.addEventListener("ended", done);
  });

  // Bản ghi có tiếng không? (đỉnh biên độ rất nhỏ = câm). Không giải mã được → coi như có tiếng.
  async function silentBlob(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !blob.size) {
      debug("recording.decode.skip", { audioContext: !!AC, bytes: blob.size });
      return !blob.size;
    }
    let ac;
    try {
      ac = new AC();
      const buf = await new Promise((ok, no) => blob.arrayBuffer().then((ab) => ac.decodeAudioData(ab, ok, no)).catch(no));
      let peak = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < d.length; i += 8) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
      }
      debug("recording.decode", { bytes: blob.size, mimeType: blob.type, duration: buf.duration, channels: buf.numberOfChannels, peak, silent: peak < 0.004 });
      return peak < 0.004;
    } catch (e) { debug("recording.decode.error", errorInfo(e)); return false; }
    finally {
      if (ac) ac.close().catch((e) => debug("audioContext.close.error", errorInfo(e)));
    }
  }
  const blobOf = (recorder, chunks) => new Blob(chunks, { type: (recorder && recorder.mimeType) || chunks[0].type || "" });

  async function getMic() {
    if (micStream && micStream.getAudioTracks().some((t) => t.readyState === "live")) {
      debug("mic.reuse", { tracks: trackInfo(micStream) });
      return micStream;
    }
    debug("mic.request", { secureContext: window.isSecureContext, getUserMedia: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) });
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) { debug("mic.error", errorInfo(e)); throw e; }
    debug("mic.granted", { tracks: trackInfo(micStream) });
    for (const track of micStream.getAudioTracks()) {
      for (const event of ["mute", "unmute", "ended"]) {
        track.addEventListener(event, () => debug(`mic.${event}`, { readyState: track.readyState, enabled: track.enabled, muted: track.muted }));
      }
    }
    return micStream;
  }

  async function checkLocal() {
    if (localMode !== null || !SR) return localMode;
    localMode = false;
    try {
      if (typeof SR.available === "function") {
        const st = await SR.available({ langs: ["en-US"], processLocally: true });
        if (st === "available") localMode = true;
        else if (st === "downloadable" && typeof SR.install === "function") {
          // tải gói nhận dạng tiếng Anh về máy (một lần) — nếu không được thì dùng online
          localMode = !!(await SR.install({ langs: ["en-US"], processLocally: true }).catch(() => false));
        }
      }
    } catch (e) { debug("recognition.local.error", errorInfo(e)); localMode = false; }
    debug("recognition.local", { localMode });
    return localMode;
  }

  // Chọn phương án nhận dạng gần câu mẫu nhất (mỗi đoạn kết quả có tới 5 phương án)
  function bestTranscript(segments, target) {
    const pick = segments.map((alts) => alts[0]);
    segments.forEach((alts, k) => {
      let best = -1;
      alts.forEach((alt) => {
        const trial = pick.slice(); trial[k] = alt;
        const sc = U.wordDiff(target, trial.join(" ")).score;
        if (sc > best) { best = sc; pick[k] = alt; }
      });
    });
    return pick.join(" ").replace(/\s+/g, " ").trim();
  }

  // Nghe 1 lần nói. Trả về {text, error}
  function listen(target, maxMs, onInterim, ctl) {
    return new Promise((resolve) => {
      debug("recognition.request", { supported: !!SR, localMode, maxMs });
      if (!SR) return resolve({ text: "", error: "unsupported" });
      const rec = new SR();
      rec.lang = "en-US"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5;
      if (localMode) { try { rec.processLocally = true; } catch (e) {} }
      const finals = []; let interim = "", error = null, silence = 0, ended = false;
      const stop = () => {
        clearTimeout(silence); clearTimeout(cap);
        debug("recognition.stop");
        try { rec.stop(); } catch (e) { debug("recognition.stop.error", errorInfo(e)); }
      };
      const cap = setTimeout(stop, maxMs);
      ctl.stop = stop;
      rec.onstart = () => debug("recognition.started");
      rec.onaudiostart = () => debug("recognition.audiostart");
      rec.onaudioend = () => debug("recognition.audioend");
      rec.onresult = (e) => {
        debug("recognition.result", { resultIndex: e.resultIndex, count: e.results.length });
        interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finals[i] = Array.from(r).map((a) => a.transcript.trim()).filter(Boolean);
          else interim += r[0].transcript;
        }
        onInterim([...finals.filter(Boolean).map((a) => a[0]), interim].join(" "));
        clearTimeout(silence);
        // im lặng 1,6 giây sau khi đã có chữ → coi như nói xong
        silence = setTimeout(stop, 1600);
      };
      rec.onerror = (e) => {
        debug("recognition.error", { code: e.error });
        if (e.error !== "aborted") error = e.error;
      };
      rec.onend = () => {
        if (ended) return; ended = true; clearTimeout(cap); clearTimeout(silence);
        const segs = finals.filter((a) => a && a.length);
        if (!segs.length && interim) segs.push([interim]);
        debug("recognition.end", { segments: segs.length, interimChars: interim.length, error });
        resolve({ text: segs.length ? bestTranscript(segs, target) : "", error: segs.length ? null : error || "no-speech" });
      };
      try { rec.start(); }
      catch (e) { debug("recognition.start.error", errorInfo(e)); ended = true; resolve({ text: "", error: e.message }); }
    });
  }

  const ERR = SAFARI ? {
    "not-allowed": "Safari chưa cho dùng micro hoặc nhận dạng giọng nói. Mac: Safari › Cài đặt cho trang web này › Micrô → Cho phép, và Cài đặt hệ thống › Quyền riêng tư & Bảo mật › Nhận dạng lời nói → bật Safari. iPhone/iPad: Cài đặt › Safari › Micrô → Cho phép. Rồi tải lại trang.",
    "service-not-allowed": IOS
      ? "iPhone đang chặn Safari dùng dịch vụ nhận dạng lời nói (micro không bị chặn). Kiểm tra lần lượt: (1) Cài đặt › Quyền riêng tư & Bảo mật › Nhận dạng lời nói → bật cho Safari nếu có trong danh sách; (2) Cài đặt › Thời gian sử dụng › Bộ lọc nội dung & quyền riêng tư › Ứng dụng được phép → bật Siri & Đọc chính tả; (3) Cài đặt › Cài đặt chung › Bàn phím → bật Đọc chính tả; (4) không dùng tab Riêng tư, và tắt Chế độ phong toả (Lockdown) nếu đang bật; (5) tắt hẳn Safari rồi mở lại. Trong lúc đó có thể luyện bằng Chrome trên iPhone."
      : "Safari cần bật Đọc chính tả của Apple. Mac: Cài đặt hệ thống › Bàn phím › Đọc chính tả → Bật, và Quyền riêng tư & Bảo mật › Nhận dạng lời nói → bật Safari. Rồi tải lại trang.",
    "network": "Safari không kết nối được dịch vụ nhận dạng của Apple (cần internet).",
    "no-speech": IOS
      ? "Safari không nhận được giọng nói. Thử: (1) bấm aA trên thanh địa chỉ › Cài đặt trang web › Micrô → Cho phép; (2) Cài đặt › Siri → bật Siri, Cài đặt › Cài đặt chung › Bàn phím → bật Đọc chính tả; (3) không dùng tab Riêng tư; (4) tắt hẳn Safari rồi mở lại. Nếu vẫn không được, mở trang bằng Chrome trên iPhone."
      : "Safari không nhận được giọng nói. Bấm 🎙 rồi nói ngay; kiểm tra micro đang chọn đúng (Mac: Cài đặt hệ thống › Âm thanh › Đầu vào).",
    "audio-capture": "Safari không lấy được micro — có thể ứng dụng/tab khác đang dùng micro. Đóng chúng rồi thử lại.",
    "unsupported": "Bản Safari này không hỗ trợ nhận dạng giọng nói (cần Safari 14.1 / iOS 14.5 trở lên).",
  } : {
    "not-allowed": "Trình duyệt chưa cho dùng micro. Bấm biểu tượng 🔒/🎙 trên thanh địa chỉ → Cho phép micro, rồi thử lại.",
    "service-not-allowed": "Trình duyệt chặn dịch vụ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge.",
    "network": "Không kết nối được dịch vụ nhận dạng giọng nói (cần internet). Bạn vẫn ghi âm và nghe lại được.",
    "no-speech": "Không nghe thấy giọng nói. Kiểm tra micro rồi thử lại.",
    "audio-capture": "Không tìm thấy micro.",
    "unsupported": "Trình duyệt này không hỗ trợ nhận dạng giọng nói (hãy dùng Chrome hoặc Edge). Bạn vẫn ghi âm và nghe lại được.",
  };

  // ---------- Giao diện ----------
  function render(u, body, book, n, { playLine }) {
    const secs = u.sections.filter((s) => s.script && s.track);
    const st = (Store.data.shadowUI = Store.data.shadowUI || {});
    const key = `${book}:${n}`;
    let cur = st[key] || { sec: (secs.find((s) => s.kind === "listening") || secs[0]).id, i: 0, mode: "after", rate: 1 };
    if (!u._sections[cur.sec]) cur.sec = secs[0].id;
    let lines, ln, busy = false, ctl = {};

    body.innerHTML = html`
      <div id="sh-root">
      <div class="card dict-top">
        <label>Phần: <select id="s-sec">${secs.map((s) => raw(html`<option value="${s.id}">${s.title}</option>`))}</select></label>
        <div class="seg" id="s-mode">
          <button data-mode="after" title="Nghe hết câu rồi mới nói lại">Nghe rồi nói</button>
          <button data-mode="over" title="Nói cùng lúc với audio — nên đeo tai nghe">Nói đè (đeo tai nghe)</button></div>
        <div class="seg" id="s-rate">${[0.75, 0.85, 1].map((r) => raw(html`<button data-rate="${r}">${r}x</button>`))}</div>
        <div class="dots" id="s-dots"></div>
      </div>
      <div class="card dict shadow">
        <div class="dict-meta" id="s-meta"></div>
        <p class="shadow-text" id="s-text"></p>
        <div class="dict-play">
          <button class="btn ghost" id="s-play">▶ Nghe câu mẫu</button>
          <button class="btn big rec" id="s-go">🎙 Bắt đầu <span class="muted small">Enter</span></button>
          <button class="btn ghost" id="s-ab" disabled>🔁 So sánh A/B</button>
          <button class="btn ghost" id="s-mine" disabled>🔊 Giọng mình</button>
          ${raw(MOBILE ? `<button class="btn ghost" id="s-rec" title="Chỉ ghi âm (không chấm điểm) để nghe lại và so sánh A/B">⏺ Ghi giọng</button>` : "")}
          <label class="small muted"><input type="checkbox" id="s-hide"> Ẩn chữ</label>
          ${raw(SAFARI ? `<label class="small muted" title="Safari thường không cho vừa ghi âm vừa nhận dạng. Bật nếu máy bạn chạy được cả hai."><input type="checkbox" id="s-recab"> Ghi âm A/B</label>` : "")}
        </div>
        <div id="s-live" class="shadow-live muted"></div>
        <div id="s-result" class="dict-result"></div>
        <div class="dict-nav">
          <button class="btn ghost" id="s-prev">‹ Câu trước</button>
          <span class="small muted" id="s-engine"></span>
          <button class="btn ghost" id="s-next">Câu sau ›</button>
        </div>
      </div>
      <p class="muted small">Cách luyện: nghe câu mẫu 1–2 lần, rồi bấm 🎙 (hoặc Enter). Ở chế độ “Nghe rồi nói”, web phát câu mẫu rồi tự bật micro;
        ở chế độ “Nói đè”, bạn nói cùng lúc với audio. Máy nhận dạng thường tự sửa lỗi phát âm nhẹ, nên hãy dùng 🔁 A/B để tự so ngữ điệu và nhịp.
        Phím: Enter = bắt đầu/dừng · ← → = câu trước/sau · Ctrl+Space = nghe lại.</p>
      <details class="card" open>
        <summary>🐞 Nhật ký debug Shadowing (tạm thời)</summary>
        <p class="muted small">Thử ghi giọng, nghe giọng mình và so sánh A/B, rồi sao chép log gửi lại.
          Chỉ lưu tối đa 200 dòng trong phiên này; không chứa âm thanh, mật khẩu hay nội dung lời nói.</p>
        <textarea id="s-debug" rows="8" readonly aria-label="Nhật ký debug Shadowing" style="width:100%;box-sizing:border-box"></textarea>
        <div class="actions">
          <button class="btn ghost" id="s-debug-copy">📋 Sao chép log</button>
          <button class="btn ghost" id="s-debug-clear">Xóa log</button>
        </div>
      </details>
      </div>`;
    const environment = () => debug("environment", {
      debugVersion: "shadow-debug-1", appVersion: window.APP_V || null, userAgent: UA,
      platform: navigator.platform, mobile: MOBILE, ios: IOS, safari: SAFARI,
      secureContext: window.isSecureContext, protocol: location.protocol,
      speechRecognition: !!SR, mediaRecorder: !!window.MediaRecorder,
      getUserMedia: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      audioContext: !!(window.AudioContext || window.webkitAudioContext),
      audioSession: !!navigator.audioSession, exclusive, book, unit: n,
    });
    environment();
    $("#s-debug-copy", body).onclick = async () => {
      const box = $("#s-debug", body);
      try {
        await navigator.clipboard.writeText(box.value);
        U.toast("Đã sao chép log Shadowing.", 3000);
      } catch (e) {
        debug("debug.copy.error", errorInfo(e));
        box.focus(); box.select(); box.setSelectionRange(0, box.value.length);
        U.toast("Không dùng được clipboard. Nhấn giữ phần log đã chọn rồi chọn Sao chép.", 6000);
      }
    };
    $("#s-debug-clear", body).onclick = () => { debugLines.length = 0; environment(); };

    const save = () => { st[key] = cur; Store.save(); };
    const scoreOf = (l) => (Store.data.shadow || {})[`${book}:${n}:${l.id}`];
    const engineNote = () => {
      $("#s-engine", body).textContent = !SR ? "⚠ Trình duyệt không hỗ trợ nhận dạng — chỉ ghi âm"
        : SAFARI ? `🍎 Nhận dạng của Apple (cần bật Đọc chính tả)${exclusive ? " · không ghi âm A/B" : ""}`
        : localMode ? "🔒 Nhận dạng trên máy (offline)" : "🌐 Nhận dạng online (Google/Microsoft)";
      // ⏺ Ghi giọng chỉ là đường dự phòng: hiện khi điện thoại không ghi được cùng lúc với 🎙 Bắt đầu
      const rb = $("#s-rec", body);
      if (rb) rb.style.display = exclusive || localStorage.getItem(SILENT_KEY) === "1" || !SR ? "" : "none";
    };

    function dots() {
      $("#s-dots", body).innerHTML = lines.map((l, i) => {
        const r = scoreOf(l);
        const cls = !r ? "" : r.best >= 0.9 ? "good" : r.best >= 0.6 ? "mid" : "low";
        return `<button class="dot ${cls} ${i === cur.i ? "cur" : ""}" data-i="${i}" title="Câu ${i + 1}${r ? " · tốt nhất " + Math.round(r.best * 100) + "%" : ""}"></button>`;
      }).join("");
      $$("#s-dots .dot", body).forEach((d) => (d.onclick = () => go(+d.dataset.i)));
    }

    function setMeta() {
        const r = scoreOf(ln);
        $("#s-meta", body).innerHTML = html`Câu <b>${cur.i + 1}</b>/${lines.length} · Đoạn #${ln._item.item}${ln.sp ? " · Người nói " + ln.sp : ""}
          ${raw(r ? html` · <span class="muted">đã luyện ${r.tries} lần, tốt nhất ${Math.round(r.best * 100)}%</span>` : "")}
          ${raw(ln.start == null ? ` · <span class="warn">chưa có mốc thời gian — nút ▶ sẽ phát cả track</span>` : "")}`;
    }

    function go(i) {
      if (busy) stopNow();
      lines = u._sections[cur.sec].script.flatMap((it) => it.lines);
      cur.i = Math.max(0, Math.min(lines.length - 1, i));
      ln = lines[cur.i]; save();
      $("#s-sec", body).value = cur.sec;
      $$("#s-mode button", body).forEach((b) => b.classList.toggle("active", b.dataset.mode === cur.mode));
      $$("#s-rate button", body).forEach((b) => b.classList.toggle("active", +b.dataset.rate === cur.rate));
      setMeta();
      $("#s-text", body).innerHTML = html`${raw(ln.sp ? html`<b>${ln.sp}:</b> ` : "")}${ln.text}${raw(ln.vi ? html`<span class="vi">${ln.vi}</span>` : "")}`;
      $("#s-text", body).classList.toggle("hidden-text", $("#s-hide", body).checked);
      $("#s-live", body).textContent = "";
      $("#s-result", body).innerHTML = "";
      turn = null;
      if (!busy) { $("#s-go", body).innerHTML = `🎙 Bắt đầu <span class="muted small">Enter</span>`; $("#s-go", body).classList.remove("on"); }
      $("#s-ab", body).disabled = $("#s-mine", body).disabled = !recordings[ln.id];
      debug("line.selected", { book, unit: n, section: cur.sec, index: cur.i, line: ln.id, hasRecording: !!recordings[ln.id], mode: cur.mode, rate: cur.rate });
      dots();
    }

    const play = () => {
      debug("sample.request", { line: ln.id, mode: cur.mode, rate: cur.rate, ...audioInfo(Player.audio) });
      return playLine(ln, cur.rate);
    };

    function stopNow() { ctl.stop && ctl.stop(); }

    // Safari: "Nghe rồi nói" chia 2 lần bấm (phát câu mẫu → bấm lần nữa để nói), vì Safari chỉ bật
    // nhận dạng ngay trong lúc bấm. rec.start() được gọi đồng bộ, KHÔNG có await nào trước nó.
    let turn = null;
    async function startSafari(line) {
      debug("safari.start", { line: line.id, mode: cur.mode, exclusive, samplePlayed: turn === line });
      const btn = $("#s-go", body);
      if (cur.mode === "after" && turn !== line) {
        busy = true; btn.innerHTML = "🎧 Đang phát câu mẫu…";
        await play(); await waitPlayerStop();
        busy = false;
        if (ln !== line) return;
        turn = line;
        btn.innerHTML = `🎙 Đến lượt bạn — bấm rồi nói <span class="muted small">Enter</span>`; btn.classList.add("on");
        $("#s-live", body).textContent = "Bấm 🎙 (hoặc Enter) rồi nói ngay.";
        return;
      }
      turn = null; busy = true;
      setSession("auto");
      const segDur = line.start != null ? (line.end - line.start) / cur.rate : 6;
      if (exclusive) releaseMic();
      btn.innerHTML = "⏹ Đang nghe bạn nói… (bấm để dừng)"; btn.classList.add("on");
      $("#s-live", body).textContent = "…";
      const pListen = listen(line.text, segDur * 1000 * 1.8 + 4000, (t) => ($("#s-live", body).textContent = t || "…"), ctl);
      const rc = { recorder: null, chunks: [], pcm: null };
      if (!exclusive && IOS) {
        rc.pcm = pcmCapture();          // sau rec.start() (đồng bộ) — vẫn trong lúc bấm
        if (rc.pcm) rc.pcm.attach().catch((e) => debug("pcm.parallel.error", errorInfo(e)));
      } else if (!exclusive && window.MediaRecorder && navigator.mediaDevices) {
        getMic().then((stream) => {
          if (!busy) return;
          rc.recorder = new MediaRecorder(stream);
          observeRecorder(rc.recorder, "parallel");
          rc.recorder.ondataavailable = (e) => e.data.size && rc.chunks.push(e.data);
          rc.recorder.start(250);
        }).catch((e) => {
          debug("recorder.parallel.error", errorInfo(e));
          U.toast("Không ghi được giọng A/B — mở Nhật ký debug Shadowing để sao chép log.", 5000);
        });
      } else {
        debug("recorder.parallel.skipped", { exclusive, mediaRecorder: !!window.MediaRecorder });
      }
      if (cur.mode === "over") play();
      const res = await pListen;
      if (!exclusive && !res.text && (res.error === "no-speech" || res.error === "audio-capture")) {
        // ghi âm song song có thể đã chiếm micro → lần sau chỉ nhận dạng
        exclusive = true; localStorage.setItem(XKEY, "1"); engineNote();
        const cb = $("#s-recab", body); if (cb) cb.checked = false;
        res.hint = "Đã tắt ghi âm A/B: Safari trên máy này có thể không cho vừa ghi âm vừa nhận dạng. Bấm 🎙 thử lại.";
      }
      if (rc.pcm) {
        const r = rc.pcm.stop();
        if (r.blob && r.peak >= 0.004) {
          if (recordings[line.id]) URL.revokeObjectURL(recordings[line.id]);
          recordings[line.id] = URL.createObjectURL(r.blob);
          debug("recording.saved", { line: line.id, kind: "parallel-pcm", bytes: r.blob.size, mimeType: r.blob.type });
        } else {
          // micro bị nhận dạng chiếm → bản ghi câm: lần sau chỉ nhận dạng, ghi giọng bằng ⏺ Ghi giọng
          debug("recording.discarded", { line: line.id, reason: r.samples ? "silent" : "empty", peak: r.peak });
          muteNote = true; exclusive = true; localStorage.setItem(XKEY, "1"); engineNote();
          const cb = $("#s-recab", body); if (cb) cb.checked = false;
        }
      }
      await finish(line, res, rc.recorder, rc.chunks);
      if (exclusive) releaseMic();
      toPlayback();
    }

    async function start() {
      debug("start.clicked", { busy, solo: !!solo, safari: SAFARI, mode: cur.mode });
      if (busy) return stopNow();
      if (solo) return;
      if (SAFARI && SR) return startSafari(ln);
      busy = true;
      const btn = $("#s-go", body);
      const line = ln;
      const segDur = line.start != null ? (line.end - line.start) / cur.rate : 6;
      let recorder = null, chunks = [];
      try {
        await checkLocal(); engineNote();
        const stream = await getMic();
        if (window.MediaRecorder) {
          recorder = new MediaRecorder(stream);
          observeRecorder(recorder, "parallel");
          recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        }
      } catch (e) {
        debug("recorder.setup.error", errorInfo(e));
        busy = false;
        return U.toast(ERR["not-allowed"], 6000);
      }

      if (cur.mode === "after") {
        btn.innerHTML = "🎧 Đang phát câu mẫu…";
        await play(); await waitPlayerStop();
        if (ln !== line) { busy = false; return; }
        await sleep(150);
      }
      btn.innerHTML = "⏹ Đang nghe bạn nói… (bấm để dừng)"; btn.classList.add("on");
      $("#s-live", body).textContent = "…";
      recorder && recorder.start(250);
      const pListen = listen(line.text, segDur * 1000 * 1.8 + 4000, (t) => ($("#s-live", body).textContent = t || "…"), ctl);
      if (cur.mode === "over") play();
      const res = await pListen;
      await finish(line, res, recorder, chunks);
    }

    async function finish(line, res, recorder, chunks) {
      debug("finish", { line: line.id, recognizedChars: (res.text || "").length, recognitionError: res.error, recorderState: recorder && recorder.state, chunks: chunks.length });
      const btn = $("#s-go", body);
      if (cur.mode === "over") Player.stop();
      if (recorder && recorder.state !== "inactive") {
        await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
        if (chunks.length) {
          const blob = blobOf(recorder, chunks);
          if (MOBILE && await silentBlob(blob)) {
            debug("recording.discarded", { line: line.id, reason: "silent", bytes: blob.size });
            muteNote = true;   // điện thoại không cho vừa nhận dạng vừa ghi âm → bỏ bản ghi câm
            localStorage.setItem(SILENT_KEY, "1"); engineNote();
          } else {
            if (recordings[line.id]) URL.revokeObjectURL(recordings[line.id]);
            recordings[line.id] = URL.createObjectURL(blob);
            debug("recording.saved", { line: line.id, kind: "parallel", bytes: blob.size, mimeType: blob.type });
          }
        }
      }
      toPlayback();
      busy = false; ctl = {};
      btn.innerHTML = `🎙 Thử lại <span class="muted small">Enter</span>`; btn.classList.remove("on");
      if (ln !== line) return;
      $("#s-ab", body).disabled = $("#s-mine", body).disabled = !recordings[line.id];
      showResult(line, res);
      if (muteNote && !recordings[line.id]) {
        muteNote = false;
        $("#s-result", body).insertAdjacentHTML("beforeend", `<p class="muted small">🔇 Điện thoại không cho vừa nhận dạng vừa ghi âm nên bản ghi bị câm. Muốn nghe lại giọng mình: bấm <b>⏺ Ghi giọng</b>, đọc câu, rồi bấm 🔁 So sánh A/B.</p>`);
      }
    }

    // ⏺ Ghi giọng: chỉ ghi âm (không chấm điểm) để nghe lại / so sánh A/B — dùng trên điện thoại
    let solo = null;
    // iPhone/iPad: MediaRecorder của Safari hay trả bản ghi rỗng (0 byte) → thu PCM bằng Web Audio rồi đóng gói WAV.
    function wavBlob(bufs, rate) {
      let n = 0; bufs.forEach((b) => (n += b.length));
      const dv = new DataView(new ArrayBuffer(44 + n * 2));
      const w = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
      w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      w(36, "data"); dv.setUint32(40, n * 2, true);
      let o = 44;
      for (const b of bufs) for (let i = 0; i < b.length; i++, o += 2) {
        const v = Math.max(-1, Math.min(1, b[i])); dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      }
      return new Blob([dv], { type: "audio/wav" });
    }

    // Thu PCM từ micro (gọi trong lúc bấm để AudioContext được phép chạy). attach() xin micro; stop() trả bản WAV.
    function pcmCapture() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ac = new AC(); ac.resume().catch(() => {});
      const st = { bufs: [], peak: 0, nodes: null, stopped: false };
      st.attach = async () => {
        const stream = await getMic();
        if (st.stopped) return;
        const src = ac.createMediaStreamSource(stream);
        const proc = ac.createScriptProcessor(4096, 1, 1);
        const mute = ac.createGain(); mute.gain.value = 0;   // ScriptProcessor phải nối ra loa mới chạy; gain 0 để không vọng tiếng
        proc.onaudioprocess = (e) => {
          const d = e.inputBuffer.getChannelData(0);
          st.bufs.push(new Float32Array(d));
          for (let i = 0; i < d.length; i += 16) { const v = Math.abs(d[i]); if (v > st.peak) st.peak = v; }
        };
        src.connect(proc); proc.connect(mute); mute.connect(ac.destination);
        st.nodes = [src, proc, mute];
        debug("pcm.start", { sampleRate: ac.sampleRate, state: ac.state });
      };
      st.stop = () => {
        st.stopped = true;
        if (st.nodes) st.nodes.forEach((n) => { try { n.disconnect(); } catch (e) {} });
        const rate = ac.sampleRate; ac.close().catch(() => {});
        const samples = st.bufs.reduce((a, b) => a + b.length, 0);
        const r = { samples, peak: st.peak, seconds: samples / rate, blob: samples ? wavBlob(st.bufs, rate) : null };
        debug("pcm.stop", { samples, seconds: +r.seconds.toFixed(2), peak: +st.peak.toFixed(4) });
        return r;
      };
      return st;
    }

    async function recOnlyPcm(rb, line) {
      const cap = pcmCapture();          // tạo ngay trong lúc bấm (iOS chỉ cho bật âm thanh khi bấm)
      if (!cap) { U.toast("Trình duyệt không hỗ trợ ghi âm.", 4000); return; }
      setSession("auto");
      try { await cap.attach(); }
      catch (e) { debug("solo.mic.error", errorInfo(e)); cap.stop(); toPlayback(); return U.toast(ERR["not-allowed"], 6000); }
      const segDur = line.start != null ? (line.end - line.start) / cur.rate : 6;
      let done = false;
      const timer = setTimeout(() => solo && solo.stop(), (segDur * 1.8 + 3) * 1000);
      solo = { stop: () => {
        if (done) return; done = true; clearTimeout(timer); solo = null;
        const r = cap.stop();
        rb.innerHTML = "⏺ Ghi giọng"; rb.classList.remove("on");
        toPlayback();
        if (!r.blob) {
          debug("recording.empty", { line: line.id, kind: "pcm" });
          return U.toast("Không ghi được âm thanh. Sao chép log debug gửi lại để kiểm tra.", 6000);
        }
        if (recordings[line.id]) URL.revokeObjectURL(recordings[line.id]);
        recordings[line.id] = URL.createObjectURL(r.blob);
        debug("recording.saved", { line: line.id, kind: "pcm", bytes: r.blob.size, mimeType: r.blob.type });
        if (ln === line) $("#s-ab", body).disabled = $("#s-mine", body).disabled = false;
        U.toast(r.peak < 0.004 ? "Đã ghi nhưng gần như không có tiếng — kiểm tra micro rồi ghi lại." : "Đã ghi giọng — bấm 🔁 So sánh A/B hoặc 🔊 Giọng mình.", 4000);
      } };
      rb.innerHTML = "⏹ Dừng ghi"; rb.classList.add("on");
    }

    async function recOnly() {
      debug("solo.clicked", { busy, active: !!solo, mediaRecorder: !!window.MediaRecorder, line: ln.id });
      const rb = $("#s-rec", body);
      if (solo) { solo.stop(); return; }
      if (!busy && (IOS || !window.MediaRecorder)) return recOnlyPcm(rb, ln);
      if (busy || !window.MediaRecorder) {
        debug("solo.skipped", { reason: busy ? "busy" : "unsupported" });
        if (!window.MediaRecorder) U.toast("Trình duyệt không hỗ trợ ghi âm.", 4000);
        return;
      }
      const line = ln;
      let stream;
      try { if (IOS) setSession("auto"); stream = await getMic(); }
      catch (e) { debug("solo.mic.error", errorInfo(e)); toPlayback(); return U.toast(ERR["not-allowed"], 6000); }
      const chunks = [];
      let rec;
      try { rec = new MediaRecorder(stream); }
      catch (e) {
        debug("solo.constructor.error", errorInfo(e)); toPlayback();
        return U.toast(`Không tạo được bộ ghi âm (${e.name}). Sao chép log debug để kiểm tra.`, 5000);
      }
      observeRecorder(rec, "solo");
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const segDur = line.start != null ? (line.end - line.start) / cur.rate : 6;
      const timer = setTimeout(() => solo && solo.stop(), (segDur * 1.8 + 3) * 1000);
      solo = { stop: () => { clearTimeout(timer); if (rec.state === "recording") { try { rec.requestData(); } catch (e) {} rec.stop(); } } };
      rec.onstop = async () => {
        solo = null;
        rb.innerHTML = "⏺ Ghi giọng"; rb.classList.remove("on");
        toPlayback();
        if (!chunks.length) {
          debug("recording.empty", { line: line.id, kind: "solo" });
          return U.toast("Không ghi được âm thanh. Bấm ⏺ Ghi giọng, nói hết câu (ít nhất 2 giây) rồi mới bấm dừng; nếu vẫn lỗi hãy sao chép log debug.", 6000);
        }
        if (recordings[line.id]) URL.revokeObjectURL(recordings[line.id]);
        const blob = blobOf(rec, chunks);
        recordings[line.id] = URL.createObjectURL(blob);
        debug("recording.saved", { line: line.id, kind: "solo", bytes: blob.size, mimeType: blob.type });
        if (ln === line) $("#s-ab", body).disabled = $("#s-mine", body).disabled = false;
        U.toast("Đã ghi giọng — bấm 🔁 So sánh A/B hoặc 🔊 Giọng mình.", 3500);
      };
      // timeslice 250 ms: iOS Safari dừng ghi khi không có timeslice có thể trả về 1 khối 0 byte
      try { rec.start(250); }
      catch (e) {
        clearTimeout(timer); solo = null; toPlayback();
        debug("solo.start.error", errorInfo(e));
        return U.toast(`Không bắt đầu được ghi âm (${e.name}). Sao chép log debug để kiểm tra.`, 5000);
      }
      rb.innerHTML = "⏹ Dừng ghi"; rb.classList.add("on");
    }

    function showResult(line, res) {
      $("#s-live", body).textContent = "";
      if (!res.text) {
        $("#s-result", body).innerHTML = html`<div class="verdict low">${res.hint || ERR[res.error] || "Lỗi nhận dạng."}</div>
          <p class="muted small">Mã lỗi: ${res.error || "?"}${SAFARI ? " · Safari" : ""}</p>`;
        return;
      }
      const d = U.wordDiff(line.text, res.text);
      const pc = Math.round(d.score * 100);
      const sh = (Store.data.shadow = Store.data.shadow || {});
      const r = (sh[`${book}:${n}:${line.id}`] = sh[`${book}:${n}:${line.id}`] || { tries: 0, best: 0 });
      r.tries++; r.last = d.score; r.best = Math.max(r.best, d.score); r.at = Date.now();
      const day = Store.day(); day.shadow = (day.shadow || 0) + 1; if (d.score >= 0.9) day.shadowOk = (day.shadowOk || 0) + 1;
      Store.log("shadow", `${book}:${n}:${line.id}`, pc);
      $("#s-result", body).innerHTML = html`<div class="verdict ${pc >= 90 ? "good" : pc >= 60 ? "mid" : "low"}">${pc >= 100 ? "✓ Rõ ràng, đủ từ!" : pc + "% số từ được nhận ra"}</div>
        <p class="diff">${raw(d.words.map((w) => `<span class="w ${w.s}">${esc(w.t)}</span>`).join(" "))}</p>
        <p class="muted small">Máy nghe được: “${res.text}”</p>
        ${raw(pc < 100 ? `<p class="muted small">Từ tô đỏ là từ máy không nhận ra — nghe lại câu mẫu, chú ý các từ đó rồi thử lại.</p>` : "")}`;
      dots();
      setMeta();
    }

    async function playMine() {
      const url = recordings[ln.id];
      debug("mine.request", { line: ln.id, hasRecording: !!url, userActivation: navigator.userActivation && navigator.userActivation.isActive, ...audioInfo(myAudio) });
      if (!url) { debug("mine.skipped", { reason: "no-recording" }); return; }
      toPlayback();
      Player.stop(); myAudio.src = url; myAudio.playbackRate = 1;
      try { await myAudio.play(); debug("mine.play.resolved", audioInfo(myAudio)); }
      catch (e) { debug("mine.play.error", { ...errorInfo(e), ...audioInfo(myAudio) }); return U.toast(`Không phát được bản ghi (${e.name}). Bấm lại 🔊 Giọng mình.`, 5000); }
      await new Promise((r) => (myAudio.onended = myAudio.onpause = r));
    }
    async function ab() {
      const url = recordings[ln.id];
      debug("ab.request", { line: ln.id, hasRecording: !!url, ios: IOS });
      toPlayback();
      // iOS chỉ cho phát trong lúc bấm: "mở khoá" myAudio ngay bây giờ, vì giọng mình phát sau nhiều await
      if (url && IOS) {
        myAudio.src = url; myAudio.muted = true;
        myAudio.play().then(() => {
          debug("ab.unlock.resolved", audioInfo(myAudio)); myAudio.pause(); myAudio.muted = false;
        }).catch((e) => { debug("ab.unlock.error", errorInfo(e)); myAudio.muted = false; });
      }
      await play(); await waitPlayerStop(); await sleep(300); await playMine();
    }

    $("#s-sec", body).onchange = (e) => { cur.sec = e.target.value; go(0); };
    $$("#s-mode button", body).forEach((b) => (b.onclick = () => {
      cur.mode = b.dataset.mode; go(cur.i);
      if (cur.mode === "over") U.toast("Chế độ nói đè: hãy đeo tai nghe để micro không thu tiếng loa.", 4000);
    }));
    $$("#s-rate button", body).forEach((b) => (b.onclick = () => { cur.rate = +b.dataset.rate; go(cur.i); }));
    $("#s-hide", body).onchange = (e) => $("#s-text", body).classList.toggle("hidden-text", e.target.checked);
    const recab = $("#s-recab", body);
    if (recab) {
      recab.checked = !exclusive;
      recab.onchange = (e) => {
        exclusive = !e.target.checked; debug("recorder.exclusive.changed", { exclusive });
        localStorage.setItem(XKEY, exclusive ? "1" : "0"); if (exclusive) releaseMic(); engineNote();
      };
    }
    $("#s-play", body).onclick = play;
    $("#s-go", body).onclick = start;
    $("#s-ab", body).onclick = ab;
    $("#s-mine", body).onclick = playMine;
    if ($("#s-rec", body)) $("#s-rec", body).onclick = recOnly;
    $("#s-prev", body).onclick = () => go(cur.i - 1);
    $("#s-next", body).onclick = () => go(cur.i + 1);
    KEYS = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "Enter") { e.preventDefault(); start(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(cur.i + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(cur.i - 1); }
    };
    engineNote();
    checkLocal().then(engineNote);

    go(cur.i);
  }

  let KEYS = null;
  document.addEventListener("keydown", (e) => { if (KEYS && document.getElementById("sh-root")) KEYS(e); });
  // rời trang thì tắt micro
  window.addEventListener("hashchange", () => {
    if (!/\/shadow$/.test(location.hash)) releaseMic();
  });
  window.addEventListener("error", (e) => {
    if (document.getElementById("sh-root")) debug("window.error", { ...errorInfo(e.error || e.message), line: e.lineno, column: e.colno });
  });
  window.addEventListener("unhandledrejection", (e) => {
    if (document.getElementById("sh-root")) debug("window.unhandledrejection", errorInfo(e.reason));
  });

  window.Shadow = { render, supported: !!SR };
})();
