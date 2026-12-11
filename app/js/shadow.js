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
  const SAFARI = IOS || (/Safari\//.test(UA) && !/Chrome|Chromium|CriOS|Edg|OPR|Android|FxiOS/.test(UA));
  const EXCL_KEY = "tfl.shadowSafariExclusive";
  // true = Safari chỉ nhận dạng, không ghi âm A/B (mặc định trên iOS; tự bật trên Mac nếu ghi âm làm hỏng nhận dạng)
  let exclusive = SAFARI && (IOS ? localStorage.getItem(EXCL_KEY) !== "0" : localStorage.getItem(EXCL_KEY) === "1");
  let micStream = null;      // dùng lại giữa các lần ghi để không phải xin quyền liên tục
  const releaseMic = () => { if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; } };
  let localMode = null;      // null = chưa kiểm tra, true = nhận dạng trên máy, false = online
  const recordings = {};     // lineId -> blob URL (chỉ giữ trong phiên, không lưu)
  // ---------- Gỡ lỗi (bảng 🐞 dưới thẻ Shadowing) ----------
  // Tuỳ chọn thử nghiệm để tìm cấu hình chạy được trên từng máy; lưu ở localStorage (không theo tài khoản).
  const DBG_KEY = "tfl.shadowDbg";
  const DBG = Object.assign({ session: false, cont: true, interim: true, alts: 5 }, (() => { try { return JSON.parse(localStorage.getItem(DBG_KEY)) || {}; } catch (e) { return {}; } })());
  const saveDbg = () => localStorage.setItem(DBG_KEY, JSON.stringify(DBG));
  const dbgLines = [];
  function dlog(m) {
    const d = new Date();
    dbgLines.push(`${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")} ${m}`);
    if (dbgLines.length > 300) dbgLines.shift();
    const el = document.getElementById("s-dbg-log");
    if (el) { el.textContent = dbgLines.join("\n"); el.scrollTop = el.scrollHeight; }
  }
  const myAudio = new Audio();

  // ---------- Tiện ích ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitPlayerStop = () => new Promise((res) => {
    const a = Player.audio;
    if (a.paused) return res();
    const done = () => { a.removeEventListener("pause", done); a.removeEventListener("ended", done); res(); };
    a.addEventListener("pause", done); a.addEventListener("ended", done);
  });

  async function getMic() {
    if (micStream && micStream.getAudioTracks().some((t) => t.readyState === "live")) return micStream;
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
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
    } catch (e) { localMode = false; }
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
      if (!SR) return resolve({ text: "", error: "unsupported" });
      const rec = new SR();
      rec.lang = "en-US"; rec.continuous = !!DBG.cont; rec.interimResults = !!DBG.interim; rec.maxAlternatives = +DBG.alts || 1;
      dlog(`listen: continuous=${rec.continuous} interim=${rec.interimResults} alts=${rec.maxAlternatives} session=${DBG.session} local=${localMode} maxMs=${Math.round(maxMs)}`);
      if (localMode) { try { rec.processLocally = true; } catch (e) {} }
      const finals = []; let interim = "", error = null, silence = 0, ended = false, nres = 0, guard = 0;
      // nhật ký sự kiện để chẩn đoán (hiện kèm mã lỗi khi không nhận được chữ)
      const t0 = Date.now(), trace = [];
      const ev = (name) => { trace.push(`${name}@${((Date.now() - t0) / 1000).toFixed(1)}s`); dlog("  sự kiện: " + name); };
      // iPhone/iPad: phiên âm thanh mặc định của Safari là "phát" → bộ nhận dạng có thể chỉ nhận im lặng
      // sau khi vừa phát câu mẫu. Chuyển sang "phát + thu" trong lúc nghe, xong trả lại "auto".
      const ses = IOS && DBG.session && navigator.audioSession;
      if (navigator.audioSession) dlog(`  audioSession.type = ${navigator.audioSession.type}`);
      if (ses) { try { ses.type = "play-and-record"; ev("session→" + ses.type); } catch (e) { dlog("  đổi audioSession lỗi: " + e.message); } }
      const finalize = () => {
        if (ended) return; ended = true; clearTimeout(cap); clearTimeout(silence); clearTimeout(guard);
        if (ses) { try { ses.type = "auto"; } catch (e) {} }
        const segs = finals.filter((a) => a && a.length);
        if (!segs.length && interim) segs.push([interim]);
        const out = { text: segs.length ? bestTranscript(segs, target) : "", error: segs.length ? null : error || "no-speech", trace: trace.join(" → ") + ` · ${nres} kết quả` };
        dlog(`listen xong: ${out.error ? "lỗi " + out.error : "\"" + out.text + "\""}`);
        resolve(out);
      };
      const stop = () => {
        clearTimeout(silence); clearTimeout(cap);
        try { rec.stop(); } catch (e) {}
        // Safari đôi khi không gọi onend sau stop() → tự kết thúc sau 2 giây
        clearTimeout(guard);
        guard = setTimeout(() => { if (!ended) { ev("timeout-end"); try { rec.abort(); } catch (e) {} finalize(); } }, 2000);
      };
      const cap = setTimeout(stop, maxMs);
      ctl.stop = stop;
      ["start", "audiostart", "soundstart", "speechstart", "speechend", "audioend", "nomatch"].forEach((n) => (rec["on" + n] = () => ev(n)));
      rec.onresult = (e) => {
        nres++; interim = "";
        try { dlog(`  kết quả #${nres}: ` + Array.from(e.results).map((r) => (r.isFinal ? "[F] " : "[~] ") + r[0].transcript).join(" | ")); } catch (x) {}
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
        ev("error:" + e.error); if (e.message) dlog("  message: " + e.message); if (e.error !== "aborted") error = e.error;
        // lỗi quyền/thiết bị: Safari có thể không gọi onend → kết thúc ngay, không bắt người dùng chờ
        if (/allowed|audio-capture/.test(e.error)) { clearTimeout(guard); guard = setTimeout(() => { if (!ended) { try { rec.abort(); } catch (x) {} finalize(); } }, 400); }
      };
      rec.onend = () => { ev("end"); finalize(); };
      try { rec.start(); dlog("  rec.start() đã gọi"); } catch (e) { error = e.message; ev("start-fail: " + e.message); finalize(); }
    });
  }

  const ERR = SAFARI ? {
    "not-allowed": "Safari chưa cho dùng micro hoặc nhận dạng giọng nói. Mac: Safari › Cài đặt cho trang web này › Micrô → Cho phép, và Cài đặt hệ thống › Quyền riêng tư & Bảo mật › Nhận dạng lời nói → bật Safari. iPhone/iPad: Cài đặt › Safari › Micrô → Cho phép. Rồi tải lại trang.",
    "service-not-allowed": (IOS ? "Nếu thanh địa chỉ có chữ \"Riêng tư\": Safari chặn nhận dạng giọng nói trong tab Riêng tư — hãy mở trang ở tab thường (tab Riêng tư cũng xoá tiến độ học khi đóng). Nếu không phải: " : "") + "Safari cần bật Đọc chính tả của Apple. Mac: Cài đặt hệ thống › Bàn phím › Đọc chính tả → Bật. iPhone/iPad: Cài đặt › Cài đặt chung › Bàn phím › Bật Đọc chính tả (và Siri). Rồi tải lại trang.",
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
      <details class="card" id="s-dbg">
        <summary>🐞 Gỡ lỗi nhận dạng giọng nói</summary>
        <p class="muted small">Dùng khi bấm 🎙 mà không nhận được chữ. Đổi tuỳ chọn rồi bấm <b>Thử nhận dạng ngay</b> và nói "hello, how are you"; sao chép log gửi người hỗ trợ.</p>
        <div class="row-wrap small">
          <label><input type="checkbox" id="s-d-session"> Đổi âm thanh iPhone sang "phát + thu" (audioSession)</label>
          <label><input type="checkbox" id="s-d-cont"> continuous (nghe liên tục)</label>
          <label><input type="checkbox" id="s-d-interim"> interimResults (chữ tạm)</label>
          <label>Số phương án <select id="s-d-alts"><option>1</option><option>5</option></select></label>
        </div>
        <div class="row-wrap">
          <button class="btn" id="s-d-sr">🎙 Thử nhận dạng ngay</button>
          <button class="btn ghost" id="s-d-mic">Thử micro</button>
          <button class="btn ghost" id="s-d-env">Thông tin máy</button>
          <button class="btn ghost" id="s-d-copy">📋 Sao chép log</button>
          <button class="btn ghost" id="s-d-clear">Xoá log</button>
        </div>
        <pre id="s-dbg-log" class="small" style="white-space:pre-wrap;word-break:break-word;max-height:300px;overflow:auto;background:var(--bg);padding:8px;border-radius:8px;margin-top:8px"></pre>
      </details>
      <p class="muted small">Cách luyện: nghe câu mẫu 1–2 lần, rồi bấm 🎙 (hoặc Enter). Ở chế độ “Nghe rồi nói”, web phát câu mẫu rồi tự bật micro;
        ở chế độ “Nói đè”, bạn nói cùng lúc với audio. Máy nhận dạng thường tự sửa lỗi phát âm nhẹ, nên hãy dùng 🔁 A/B để tự so ngữ điệu và nhịp.
        Phím: Enter = bắt đầu/dừng · ← → = câu trước/sau · Ctrl+Space = nghe lại.</p>
      </div>`;

    const save = () => { st[key] = cur; Store.save(); };
    const scoreOf = (l) => (Store.data.shadow || {})[`${book}:${n}:${l.id}`];
    const engineNote = () => {
      $("#s-engine", body).textContent = !SR ? "⚠ Trình duyệt không hỗ trợ nhận dạng — chỉ ghi âm"
        : SAFARI ? `🍎 Nhận dạng của Apple (cần bật Đọc chính tả)${exclusive ? " · không ghi âm A/B" : ""}`
        : localMode ? "🔒 Nhận dạng trên máy (offline)" : "🌐 Nhận dạng online (Google/Microsoft)";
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
      dots();
    }

    const play = () => playLine(ln, cur.rate);

    function stopNow() { ctl.stop && ctl.stop(); }

    // Safari: "Nghe rồi nói" chia 2 lần bấm (phát câu mẫu → bấm lần nữa để nói), vì Safari chỉ bật
    // nhận dạng ngay trong lúc bấm. rec.start() được gọi đồng bộ, KHÔNG có await nào trước nó.
    let turn = null;
    async function startSafari(line) {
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
      dlog(`=== Shadowing câu ${cur.i + 1} · chế độ ${cur.mode} ===`);
      const segDur = line.start != null ? (line.end - line.start) / cur.rate : 6;
      if (exclusive) releaseMic();
      btn.innerHTML = "⏹ Đang nghe bạn nói… (bấm để dừng)"; btn.classList.add("on");
      $("#s-live", body).textContent = "…";
      const pListen = listen(line.text, segDur * 1000 * 1.8 + 4000, (t) => ($("#s-live", body).textContent = t || "…"), ctl);
      const rc = { recorder: null, chunks: [] };
      if (!exclusive && window.MediaRecorder && navigator.mediaDevices) {
        getMic().then((stream) => {
          if (!busy) return;
          rc.recorder = new MediaRecorder(stream);
          rc.recorder.ondataavailable = (e) => e.data.size && rc.chunks.push(e.data);
          rc.recorder.start();
        }).catch(() => {});
      }
      if (cur.mode === "over") play();
      const res = await pListen;
      if (!exclusive && !res.text && (res.error === "no-speech" || res.error === "audio-capture")) {
        // ghi âm song song có thể đã chiếm micro → lần sau chỉ nhận dạng
        exclusive = true; localStorage.setItem(EXCL_KEY, "1"); engineNote();
        const cb = $("#s-recab", body); if (cb) cb.checked = false;
        res.hint = "Đã tắt ghi âm A/B: Safari trên máy này có thể không cho vừa ghi âm vừa nhận dạng. Bấm 🎙 thử lại.";
      }
      await finish(line, res, rc.recorder, rc.chunks);
      if (exclusive) releaseMic();
    }

    async function start() {
      if (busy) return stopNow();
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
          recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        }
      } catch (e) {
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
      recorder && recorder.start();
      const pListen = listen(line.text, segDur * 1000 * 1.8 + 4000, (t) => ($("#s-live", body).textContent = t || "…"), ctl);
      if (cur.mode === "over") play();
      const res = await pListen;
      await finish(line, res, recorder, chunks);
    }

    async function finish(line, res, recorder, chunks) {
      const btn = $("#s-go", body);
      if (cur.mode === "over") Player.stop();
      if (recorder && recorder.state !== "inactive") {
        await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
        if (chunks.length) {
          if (recordings[line.id]) URL.revokeObjectURL(recordings[line.id]);
          recordings[line.id] = URL.createObjectURL(new Blob(chunks, { type: chunks[0].type }));
        }
      }
      busy = false; ctl = {};
      btn.innerHTML = `🎙 Thử lại <span class="muted small">Enter</span>`; btn.classList.remove("on");
      if (ln !== line) return;
      $("#s-ab", body).disabled = $("#s-mine", body).disabled = !recordings[line.id];
      showResult(line, res);
    }

    function showResult(line, res) {
      $("#s-live", body).textContent = "";
      if (!res.text) {
        $("#s-result", body).innerHTML = html`<div class="verdict low">${res.hint || ERR[res.error] || "Lỗi nhận dạng."}</div>
          <p class="muted small">Mã lỗi: ${res.error || "?"}${SAFARI ? " · Safari" : ""}${IOS ? " · iOS" : ""}</p>
          ${res.trace && SAFARI ? raw(html`<p class="muted small" style="word-break:break-word">Chi tiết: ${res.trace}</p>`) : ""}`;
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
      const url = recordings[ln.id]; if (!url) return;
      Player.stop(); myAudio.src = url; myAudio.playbackRate = 1;
      await myAudio.play().catch(() => {});
      await new Promise((r) => (myAudio.onended = myAudio.onpause = r));
    }
    async function ab() {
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
      recab.onchange = (e) => { exclusive = !e.target.checked; localStorage.setItem(EXCL_KEY, exclusive ? "1" : "0"); if (exclusive) releaseMic(); engineNote(); };
    }
    $("#s-play", body).onclick = play;
    $("#s-go", body).onclick = start;
    $("#s-ab", body).onclick = ab;
    $("#s-mine", body).onclick = playMine;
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
    wireDebug();

    function envInfo() {
      dlog(`UA: ${navigator.userAgent}`);
      dlog(`IOS=${IOS} SAFARI=${SAFARI} SpeechRecognition=${!!window.SpeechRecognition} webkitSpeechRecognition=${!!window.webkitSpeechRecognition}`);
      dlog(`secureContext=${window.isSecureContext} mediaDevices=${!!navigator.mediaDevices} MediaRecorder=${!!window.MediaRecorder} audioSession=${navigator.audioSession ? navigator.audioSession.type : "không có"}`);
      dlog(`ghi âm A/B=${!exclusive} · tab ${document.visibilityState} · player ${Player.audio.paused ? "dừng" : "đang phát"}`);
      if (navigator.permissions && navigator.permissions.query) {
        ["microphone"].forEach((name) => navigator.permissions.query({ name })
          .then((r) => dlog(`quyền ${name}: ${r.state}`)).catch((e) => dlog(`quyền ${name}: không kiểm được (${e.message})`)));
      } else dlog("navigator.permissions: không có");
    }

    function wireDebug() {
      const g = (id) => $("#" + id, body);
      g("s-d-session").checked = !!DBG.session; g("s-d-cont").checked = !!DBG.cont; g("s-d-interim").checked = !!DBG.interim;
      g("s-d-alts").value = String(DBG.alts);
      g("s-d-session").onchange = (e) => { DBG.session = e.target.checked; saveDbg(); dlog("tuỳ chọn session=" + DBG.session); };
      g("s-d-cont").onchange = (e) => { DBG.cont = e.target.checked; saveDbg(); dlog("tuỳ chọn continuous=" + DBG.cont); };
      g("s-d-interim").onchange = (e) => { DBG.interim = e.target.checked; saveDbg(); dlog("tuỳ chọn interim=" + DBG.interim); };
      g("s-d-alts").onchange = (e) => { DBG.alts = +e.target.value; saveDbg(); dlog("tuỳ chọn alts=" + DBG.alts); };
      g("s-d-env").onclick = envInfo;
      g("s-d-clear").onclick = () => { dbgLines.length = 0; dlog("(đã xoá log)"); };
      g("s-d-copy").onclick = () => {
        const t = dbgLines.join("\n");
        const done = () => U.toast("Đã sao chép log");
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done).catch(() => fallback());
        else fallback();
        function fallback() { const r = document.createRange(); r.selectNodeContents(g("s-dbg-log")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { document.execCommand("copy"); done(); } catch (e) { U.toast("Hãy giữ ngón tay trên log để chọn và sao chép"); } }
      };
      g("s-d-mic").onclick = async () => {
        dlog("thử getUserMedia…");
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
          dlog("micro OK: " + s.getAudioTracks().map((t) => `${t.label || "(không tên)"} ${t.readyState}`).join(", "));
          s.getTracks().forEach((t) => t.stop());
        } catch (e) { dlog(`micro LỖI: ${e.name} ${e.message}`); }
      };
      // gọi rec.start() ngay trong lúc bấm, không phát câu mẫu → tách lỗi nhận dạng khỏi lỗi phát audio
      let dctl = {};
      g("s-d-sr").onclick = async () => {
        if (dctl.stop) { dctl.stop(); return; }
        if (busy) return U.toast("Đang luyện — dừng lượt hiện tại trước");
        Player.stop();
        if (exclusive) releaseMic();
        dlog("=== Thử nhận dạng ngay ===");
        g("s-d-sr").textContent = "⏹ Dừng thử";
        const res = await listen("hello how are you", 8000, () => {}, dctl);
        dctl = {}; g("s-d-sr").textContent = "🎙 Thử nhận dạng ngay";
        dlog(`KẾT QUẢ: ${res.text ? "\"" + res.text + "\"" : "không có chữ"} · lỗi=${res.error || "-"} · ${res.trace}`);
      };
      if (!dbgLines.length) envInfo();
    }
    go(cur.i);
  }

  let KEYS = null;
  document.addEventListener("keydown", (e) => { if (KEYS && document.getElementById("sh-root")) KEYS(e); });
  // rời trang thì tắt micro
  window.addEventListener("hashchange", () => {
    if (!/\/shadow$/.test(location.hash)) releaseMic();
  });

  window.Shadow = { render, supported: !!SR };
})();
