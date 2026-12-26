/* ==========================================================================
   Cloud DevOps Hub — 7-Screen SPA Controller
   Preserves InterviewX's exact interaction logic, state flow, adaptive
   probe engine, sessionStorage draft persistence (6h TTL), Web Speech TTS/STT,
   SVG charts, Role Evidence Map, and Answer Retry Lab.
   Automatically uses /api/* backend when available (optional server.js), and
   falls back seamlessly to window.CDHEngine for 100% standalone operation.
   ========================================================================== */

(function () {
  "use strict";

  const SESSION_DRAFT_KEY = "cdh-active-interview-v1";
  const DRAFT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
  const MAX_PROBES = 3;

  const state = {
    screen: "landing-screen",
    participant: null,
    sessionId: null,
    setup: {
      role: "",
      experience: "2–4 years",
      interviewType: "Technical + System Design",
      jd: "",
      resume: ""
    },
    voiceAccent: "indian",
    mediaStream: null,
    audioCtx: null,
    analyser: null,
    micAnimFrame: null,
    interview: {
      questions: [],
      cursor: 0,
      probesUsed: 0,
      answers: [],
      memoryUsed: false,
      memoryNote: "",
      openingMessage: "",
      startedAt: null,
      timerInterval: null
    },
    report: null,
    recognition: null,
    isListening: false,
    apiAvailable: false
  };

  /* ---------- Utilities ---------- */
  const $ = (id) => document.getElementById(id);

  function showToast(msg, ms = 3200) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), ms);
  }

  function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    const target = $(screenId);
    if (target) target.classList.add("active");
    state.screen = screenId;
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDuration(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  /* ---------- Draft Persistence (6h TTL) ---------- */
  function saveDraft() {
    try {
      const payload = {
        savedAt: Date.now(),
        sessionId: state.sessionId,
        setup: state.setup,
        interview: {
          questions: state.interview.questions,
          cursor: state.interview.cursor,
          probesUsed: state.interview.probesUsed,
          answers: state.interview.answers,
          memoryUsed: state.interview.memoryUsed,
          memoryNote: state.interview.memoryNote,
          startedAt: state.interview.startedAt
        },
        currentDraftText: $("answer-input") ? $("answer-input").value : ""
      };
      sessionStorage.setItem(SESSION_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  function clearDraft() {
    try {
      sessionStorage.removeItem(SESSION_DRAFT_KEY);
    } catch {
      // Ignore
    }
  }

  /* ---------- Optional Backend API Helper ---------- */
  /* ---------- Database (Google Sheet) ---------- */
  const SHEET_URL = "https://script.google.com/macros/s/AKfycbxMeK-VgQce-aJ-TqXTfni0UgWWNOB4JKsPeXvt0NgjbGVuNzoW55oTR4dkoI264pB8uQ/exec"; // paste your Apps Script web app URL between the quotes
  function track(data) {
    if (!SHEET_URL) return;
    fetch(SHEET_URL, { method: "POST", mode: "no-cors", keepalive: true,
      body: JSON.stringify({ sessionId: state.sessionId, ...data }) }).catch(() => {});
  }

  function isLinkedIn(url) {
    return /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^\/\s]+\/?(\?.*)?$/i.test(url);
  }

  async function readPdf(file) {
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    let text = "";
    for (let p = 1; p <= Math.min(pdf.numPages, 6); p++) {
      const content = await (await pdf.getPage(p)).getTextContent();
      text += content.items.map((i) => i.str + (i.hasEOL ? "\n" : " ")).join("") + "\n";
    }
    return text.trim().slice(0, 12000);
  }

  async function apiPost(path, body) {
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  /* ---------- Voice / TTS ---------- */
  let speechRequest = 0; // lets a newer request cancel one still waiting for voices

  // Voices load asynchronously: ask early so they are ready by the first click.
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();

  function stopSpeaking() {
    speechRequest++;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function setAvatarState(mode) {
    const wrap = $("avatar-stage-wrap");
    const label = $("avatar-state-label");
    const wave = $("stage-waveform");
    if (!wrap || !label) return;
    wrap.dataset.state = mode;
    const names = {
      speaking: "Speaking…",
      listening: "Listening to your answer…",
      thinking: "Reviewing your evidence…",
      ready: "Ready"
    };
    label.textContent = names[mode] || "Ready";
    if (wave) {
      wave.classList.toggle("idle", mode === "ready");
      wave.classList.toggle("mint", mode === "listening");
    }
  }

    function pickBrowserVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const lang = state.voiceAccent === "indian" ? /en[-_]IN/i : /en[-_]US/i;
    const female = /female|google us english|heera|neerja|veena|zira|samantha|aria|jenny|isha|ava|allison|susan|karen|moira|tessa/i;
    // Never fall back to a voice known to be male.
    const male = /\bmale\b|ravi|prabhat|hemant|rishi|david|mark|guy|alex|fred|daniel|george/i;
    return (
      voices.find((v) => lang.test(v.lang) && female.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang) && female.test(v.name)) ||
      voices.find((v) => lang.test(v.lang) && !male.test(v.name)) ||
      null
    );
  }
  
  function speakText(text, onEnd, voicesWaited) {
    if (!text || !("speechSynthesis" in window)) {
      if (onEnd) onEnd();
      return;
    }
    stopSpeaking();

    const synth = window.speechSynthesis;
    if (!voicesWaited && !synth.getVoices().length) {
      const request = speechRequest;
      let done = false;
      const resume = () => {
        if (done) return;
        done = true;
        synth.removeEventListener?.("voiceschanged", resume);
        if (request === speechRequest) speakText(text, onEnd, true);
      };
      synth.addEventListener?.("voiceschanged", resume);
      setTimeout(resume, 1500); // some browsers never fire the event
      return;
    }

    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickBrowserVoice();
    if (voice) utter.voice = voice;
    utter.rate = 0.98;
    utter.pitch = 1.0;
    utter.onstart = () => setAvatarState("speaking");
    utter.onend = () => {
      if (state.isListening) setAvatarState("listening");
      else setAvatarState("ready");
      if (onEnd) onEnd();
    };
    utter.onerror = () => {
      setAvatarState(state.isListening ? "listening" : "ready");
      if (onEnd) onEnd();
    };
    try {
      window.speechSynthesis.speak(utter);
    } catch {
      setAvatarState("ready");
      if (onEnd) onEnd();
    }
  }

  /* ---------- Camera & Microphone ---------- */
  async function enableDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Camera/mic not supported in this browser. You can continue with text.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true
      });
      state.mediaStream = stream;

      const devVideo = $("device-video");
      const pipVideo = $("pip-video");
      const placeholder = $("camera-placeholder");
      const pipPlaceholder = $("pip-placeholder");

      if (devVideo) {
        devVideo.srcObject = stream;
        devVideo.style.display = "block";
      }
      if (placeholder) placeholder.style.display = "none";
      if (pipVideo) {
        pipVideo.srcObject = stream;
        pipVideo.style.display = "block";
      }
      if (pipPlaceholder) pipPlaceholder.style.display = "none";
      if ($("camera-status-label")) $("camera-status-label").textContent = "Camera & mic ready · Local only";

      // Mic level meter
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          state.audioCtx = new AudioCtx();
          const source = state.audioCtx.createMediaStreamSource(stream);
          state.analyser = state.audioCtx.createAnalyser();
          state.analyser.fftSize = 256;
          source.connect(state.analyser);
          const data = new Uint8Array(state.analyser.frequencyBinCount);
          const tick = () => {
            if (!state.analyser) return;
            state.analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            const pct = Math.min(100, Math.max(4, Math.round((avg / 100) * 100)));
            const fill = $("mic-meter-fill");
            if (fill) fill.style.width = `${pct}%`;
            state.micAnimFrame = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        // Ignore meter errors
      }
      showToast("Camera and microphone ready (local preview only).");
    } catch {
      showToast("Permission denied or device unavailable. You can continue without camera.");
    }
  }

  function stopDevices() {
    if (state.micAnimFrame) cancelAnimationFrame(state.micAnimFrame);
    state.micAnimFrame = null;
    if (state.audioCtx) {
      state.audioCtx.close().catch(() => {});
      state.audioCtx = null;
      state.analyser = null;
    }
    if (state.mediaStream) {
      state.mediaStream.getTracks().forEach((t) => t.stop());
      state.mediaStream = null;
    }
    if ($("device-video")) $("device-video").style.display = "none";
    if ($("camera-placeholder")) $("camera-placeholder").style.display = "block";
    if ($("pip-video")) $("pip-video").style.display = "none";
    if ($("pip-placeholder")) $("pip-placeholder").style.display = "inline";
  }

  /* ---------- Speech Recognition (STT) ---------- */
  function toggleSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("Live speech recognition works in Chrome/Edge. You can type your answer directly.");
      return;
    }
    if (state.isListening) {
      stopListening();
      return;
    }
    stopSpeaking();
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = state.voiceAccent === "indian" ? "en-IN" : "en-US";

    let finalBuffer = $("answer-input").value ? $("answer-input").value.trim() + " " : "";

    rec.onstart = () => {
      state.isListening = true;
      $("speak-toggle-btn").textContent = "⏹ Stop speaking";
      $("speak-toggle-btn").classList.add("danger");
      $("mic-status").textContent = "Listening… speak naturally and pause when done.";
      setAvatarState("listening");
    };

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalBuffer += transcript + " ";
        } else {
          interim += transcript;
        }
      }
      $("answer-input").value = (finalBuffer + interim).trim();
      updateLiveAnswerSignals();
      saveDraft();
    };

    rec.onerror = (event) => {
      $("mic-status").textContent = `Mic status: ${event.error}. You can keep typing anytime.`;
    };

    rec.onend = () => {
      state.isListening = false;
      $("speak-toggle-btn").textContent = "🎙 Start speaking";
      $("speak-toggle-btn").classList.remove("danger");
      setAvatarState("ready");
    };

    state.recognition = rec;
    try {
      rec.start();
    } catch {
      showToast("Unable to start microphone dictation. Please type your answer.");
    }
  }

  function stopListening() {
    if (state.recognition) {
      try { state.recognition.stop(); } catch { /* ignore */ }
      state.recognition = null;
    }
    state.isListening = false;
    if ($("speak-toggle-btn")) {
      $("speak-toggle-btn").textContent = "🎙 Start speaking";
      $("speak-toggle-btn").classList.remove("danger");
    }
  }

  /* ---------- Live Signal Chips in Answer Panel ---------- */
  function updateLiveAnswerSignals() {
    const text = $("answer-input").value || "";
    const words = window.CDHEngine.wordCount(text);
    const pill = $("word-count-pill");
    if (pill) {
      pill.textContent = `${words} word${words === 1 ? "" : "s"} (aim 70+)`;
      pill.classList.toggle("good", words >= 70);
    }
    $("sig-words")?.classList.toggle("hit", words >= 70);
    $("sig-action")?.classList.toggle("hit", window.CDHEngine.ACTION_VERB_RE.test(text));
    $("sig-metric")?.classList.toggle("hit", window.CDHEngine.METRIC_RE.test(text));
    $("sig-structure")?.classList.toggle("hit", window.CDHEngine.STRUCTURE_RE.test(text));
  }

  /* ---------- Setup Presets & Counters ---------- */
  function updateSetupCounters() {
    const jdLen = ($("setup-jd").value || "").trim().length;
    const resLen = ($("setup-resume").value || "").trim().length;
    $("jd-count").textContent = `${jdLen} / 50 min chars`;
    $("resume-count").textContent = `${resLen} / 50 min chars`;
    $("jd-count").style.color = jdLen >= 50 ? "#0e7a45" : "";
    $("resume-count").style.color = resLen >= 50 ? "#0e7a45" : "";
  }

  function applyPreset(name) {
    const preset = window.CDHEngine.SAMPLE_PRESETS[name];
    if (!preset) return;
    $("setup-role").value = preset.role;
    $("setup-level").value = preset.experience;
    $("setup-type").value = preset.type;
    $("setup-jd").value = preset.jd;
    $("setup-resume").value = preset.resume;
    updateSetupCounters();
    showToast(`Loaded "${name}" preset.`);
  }

  /* ---------- Start Interview Flow ---------- */
  async function launchInterview() {
    showScreen("loading-screen");
    const stepIds = ["ls-1", "ls-2", "ls-3", "ls-4"];
    stepIds.forEach((id) => {
      const el = $(id);
      if (el) el.classList.remove("done");
    });

    const mark = (i) => {
      const el = $(stepIds[i]);
      if (el) {
        el.classList.add("done");
        el.textContent = "✓ " + el.textContent.replace(/^[›✓]\s*/, "");
      }
    };

    setTimeout(() => mark(0), 280);
    setTimeout(() => mark(1), 620);

    // Try optional backend first; fall back cleanly to local CDHEngine
    let generated = await apiPost("/api/interview", {
      action: "questions",
      sessionId: state.sessionId,
      setup: state.setup
    });

    if (!generated || !Array.isArray(generated.questions) || !generated.questions.length) {
      await new Promise((r) => setTimeout(r, 950));
      generated = window.CDHEngine.generateQuestions(state.setup);
    }

    mark(2);
    await new Promise((r) => setTimeout(r, 340));
    mark(3);
    await new Promise((r) => setTimeout(r, 260));

    state.interview = {
      questions: generated.questions,
      cursor: 0,
      probesUsed: 0,
      answers: [],
      memoryUsed: !!generated.memoryUsed,
      memoryNote: generated.memoryNote || "",
      openingMessage: generated.openingMessage || "",
      startedAt: Date.now(),
      timerInterval: null
    };

    startTimer();
    showScreen("interview-screen");
    renderCurrentQuestion();
  }

  function startTimer() {
    clearInterval(state.interview.timerInterval);
    state.interview.timerInterval = setInterval(() => {
      const sec = Math.max(0, Math.floor((Date.now() - (state.interview.startedAt || Date.now())) / 1000));
      if ($("timer-display")) $("timer-display").textContent = formatDuration(sec);
    }, 1000);
  }

  function renderCurrentQuestion() {
    const q = state.interview.questions[state.interview.cursor];
    if (!q) {
      finishInterview();
      return;
    }

    const totalCore = state.interview.questions.filter((item) => !item.isProbe).length || 15;
    const label = q.isProbe
      ? `Round ${q.round} · Follow-up Probe`
      : `Round ${q.round} · Q${q.number} / ${totalCore}`;

    $("round-label").textContent = label;
    $("probe-badge").classList.toggle("show", !!q.isProbe);
    $("probe-badge").textContent = q.isProbe ? `⚡ Adaptive Follow-up (${state.interview.probesUsed}/${MAX_PROBES})` : "";
    $("question-skill").textContent = q.skill;
    $("live-question-text").textContent = `“${q.text}”`;
    $("hint-box").textContent = q.hint || "Use STAR: Problem → Action (I built/configured) → Measurable Result.";
    $("hint-box").classList.remove("show");
    $("memory-chip").textContent = state.interview.memoryUsed ? "Memory active" : "";

    const pct = Math.min(100, Math.round((state.interview.cursor / Math.max(1, state.interview.questions.length)) * 100));
    $("interview-progress-fill").style.width = `${pct}%`;

    $("answer-input").value = "";
    updateLiveAnswerSignals();
    saveDraft();

    apiPost("/api/progress", {
      sessionId: state.sessionId,
      cursor: state.interview.cursor,
      total: state.interview.questions.length
    });

    speakText(q.text);
  }

  function handleAnswerSubmit(skipped = false) {
    stopListening();
    stopSpeaking();

    const q = state.interview.questions[state.interview.cursor];
    if (!q) return;

    const text = skipped ? "" : ($("answer-input").value || "").trim();
    if (!skipped && !text) {
      showToast("Please type or speak an answer—or click Skip question.");
      return;
    }

    state.interview.answers.push({
      question: q,
      text,
      skipped
    });

    // Exact InterviewX adaptive follow-up probe logic:
    // For core questions #6+ (coreIndex >= 5) up to MAX_PROBES (3),
    // probe if < 70 words OR lacks action verb OR lacks measurable metric.
    if (!skipped && !q.isProbe) {
      const check = window.CDHEngine.answerNeedsDeeperEvidence(
        text,
        q.coreIndex,
        state.interview.probesUsed,
        MAX_PROBES
      );
      if (check.needsProbe) {
        setAvatarState("thinking");
        const probe = window.CDHEngine.generateAdaptiveProbe(q, text, check.reasons);
        state.interview.probesUsed += 1;
        state.interview.questions.splice(state.interview.cursor + 1, 0, {
          id: `${q.id}-probe-${state.interview.probesUsed}`,
          coreIndex: q.coreIndex,
          number: q.number,
          round: q.round,
          skill: probe.skill,
          text: probe.text,
          hint: probe.hint,
          isProbe: true
        });
        showToast("Riya is asking an adaptive follow-up to strengthen your evidence.");
      }
    }

    state.interview.cursor += 1;
    saveDraft();

    if (state.interview.cursor >= state.interview.questions.length) {
      finishInterview();
    } else {
      renderCurrentQuestion();
    }
  }

  /* ---------- Finish & Render Coaching Report ---------- */
  async function finishInterview() {
    clearInterval(state.interview.timerInterval);
    stopListening();
    stopSpeaking();
    clearDraft();

    showScreen("loading-screen");
    $("ls-1").textContent = "› Scoring all answers across Relevance, Structure, Clarity & Evidence…";
    $("ls-2").textContent = "› Mapping spoken proof against your Role Evidence Map…";
    $("ls-3").textContent = "› Identifying weakest answer for the Retry Lab…";
    $("ls-4").textContent = "› Updating private coaching gap memory…";

    let report = await apiPost("/api/interview", {
      action: "feedback",
      sessionId: state.sessionId,
      setup: state.setup,
      answers: state.interview.answers
    });

    if (!report || typeof report.overallScore !== "number") {
      await new Promise((r) => setTimeout(r, 650));
      report = window.CDHEngine.buildReport({
        setup: state.setup,
        answers: state.interview.answers
      });
    }

    state.report = report;
    track({ role: state.setup.role, score: report.overallScore, status: "Completed" });
    renderReport(report);
    showScreen("results-screen");
  }

  function renderDonut(label, pct, color) {
    const c = 2 * Math.PI * 30;
    const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return `
      <div class="donut-item">
        <div class="donut-svg-wrap">
          <svg viewBox="0 0 72 72">
            <circle cx="36" cy="36" r="30" fill="none" stroke="#eceae5" stroke-width="7"></circle>
            <circle cx="36" cy="36" r="30" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
          </svg>
          <b>${pct}%</b>
        </div>
        <span>${escapeHtml(label)}</span>
      </div>
    `;
  }

  function renderRadarSvg(comp) {
    const cx = 110;
    const cy = 110;
    const maxR = 76;
    const vals = [comp.relevance, comp.structure, comp.evidence, comp.clarity];
    const labels = ["Relevance", "Structure", "Evidence", "Clarity"];
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

    const poly = (radiusScale) =>
      angles.map((a) => `${(cx + Math.cos(a) * maxR * radiusScale).toFixed(1)},${(cy + Math.sin(a) * maxR * radiusScale).toFixed(1)}`).join(" ");

    const dataPoly = angles
      .map((a, i) => {
        const r = Math.max(8, (vals[i] / 100) * maxR);
        return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
      })
      .join(" ");

    const labelNodes = angles
      .map((a, i) => {
        const lx = cx + Math.cos(a) * (maxR + 22);
        const ly = cy + Math.sin(a) * (maxR + 18);
        return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="700" fill="#171b26">${labels[i]}</text>`;
      })
      .join("");

    return `
      <svg viewBox="0 0 220 220" width="220" height="220" aria-label="4-axis competency radar chart">
        <polygon points="${poly(1)}" fill="#f8f7f5" stroke="#dedad3" stroke-width="1" />
        <polygon points="${poly(0.66)}" fill="none" stroke="#e4e1db" stroke-width="1" />
        <polygon points="${poly(0.33)}" fill="none" stroke="#eae8e3" stroke-width="1" />
        <line x1="${cx}" y1="${cy - maxR}" x2="${cx}" y2="${cy + maxR}" stroke="#e4e1db" stroke-width="1" />
        <line x1="${cx - maxR}" y1="${cy}" x2="${cx + maxR}" y2="${cy}" stroke="#e4e1db" stroke-width="1" />
        <polygon points="${dataPoly}" fill="rgba(245,82,0,0.22)" stroke="#f55200" stroke-width="2.5" />
        ${labelNodes}
      </svg>
    `;
  }

  function renderReport(r) {
    $("report-title").textContent = `${state.setup.role || "Cloud & DevOps"} Readiness Report`;
    $("report-memory-banner").textContent = r.memoryNote;
    $("overall-score-num").textContent = r.overallScore;
    const circumference = 2 * Math.PI * 50;
    $("overall-ring-arc").style.strokeDashoffset = String(circumference * (1 - r.overallScore / 100));
    $("overall-ring-arc").style.stroke = r.overallScore >= 75 ? "#22c55e" : r.overallScore >= 55 ? "#f55200" : "#d93f52";
    $("readiness-pill").textContent = `Role Readiness: ${r.roleReadiness}%`;
    $("verdict-heading").textContent = r.verdict;

    const riskPill = $("risk-pill");
    riskPill.textContent = `Recruiter Risk: ${r.recruiterRisk}`;
    riskPill.className = "status-pill " + (r.recruiterRisk === "Low" ? "" : r.recruiterRisk === "Medium" ? "warn" : "danger");

    // 3 Diagnostic Donuts
    $("diagnostic-donuts").innerHTML =
      renderDonut("Completion", r.completionRate, "#2563eb") +
      renderDonut("Credible", r.credibleRate, "#18b86a") +
      renderDonut("Evidence", r.evidenceCoverage, "#f55200");

    // Quality distribution stack
    const segDefs = [
      { key: "strong", label: "Strong", color: "#18b86a" },
      { key: "credible", label: "Credible", color: "#3b82f6" },
      { key: "weak", label: "Weak", color: "#f59e0b" },
      { key: "irrelevant", label: "Brief", color: "#ef4444" },
      { key: "skipped", label: "Skipped", color: "#cbd5e1" }
    ];
    const total = Math.max(1, r.totalQuestions);
    $("quality-stack").innerHTML = segDefs
      .filter((s) => (r.distribution[s.key] || 0) > 0)
      .map((s) => `<div style="width:${((r.distribution[s.key] / total) * 100).toFixed(1)}%; background:${s.color}" title="${s.label}: ${r.distribution[s.key]}"></div>`)
      .join("");
    $("quality-legend").innerHTML = segDefs
      .map((s) => `<span><i style="background:${s.color}"></i>${s.label} (${r.distribution[s.key] || 0})</span>`)
      .join("");

    // Radar + Competency Bars
    $("radar-chart-slot").innerHTML = renderRadarSvg(r.competencies);
    $("competency-bars").innerHTML = [
      { k: "Relevance", v: r.competencies.relevance, cls: "" },
      { k: "Structure", v: r.competencies.structure, cls: "orange" },
      { k: "Clarity", v: r.competencies.clarity, cls: "" },
      { k: "Evidence", v: r.competencies.evidence, cls: "orange" }
    ]
      .map((item) => `
        <div class="metric-bar-row">
          <span>${item.k}</span>
          <div class="bar-track"><div class="bar-fill ${item.cls}" style="width:${item.v}%"></div></div>
          <b>${item.v}</b>
        </div>
      `)
      .join("");

    // Strengths & Improvements
    $("strengths-list").innerHTML = r.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
    $("improvements-list").innerHTML = r.improvements.map((s) => `<li>${escapeHtml(s)}</li>`).join("");

    // Role Evidence Map
    $("evidence-map-grid").innerHTML = r.evidenceMap
      .map((item) => {
        const cls = item.status === "Proved" ? "" : item.status === "Partial" ? "warn" : "danger";
        return `
          <div class="evidence-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="mono-tag" style="background:var(--white); color:var(--muted); border-color:var(--line)">${item.importance}</span>
              <span class="status-pill ${cls}">${item.status}</span>
            </div>
            <h4>${escapeHtml(item.requirement)}</h4>
            <p>${escapeHtml(item.evidence)}</p>
            <p style="color:var(--obsidian); font-weight:600;">Next: ${escapeHtml(item.nextAction)}</p>
          </div>
        `;
      })
      .join("");

    // Question-by-Question Accordion
    $("qa-accordion").innerHTML = r.reviews
      .map((rev) => {
        const cls = rev.score >= 78 ? "" : rev.score >= 58 ? "warn" : "danger";
        return `
          <details class="qa-item">
            <summary>
              <span>${rev.isProbe ? "⚡ " : ""}Q${rev.number} · ${escapeHtml(rev.skill)}</span>
              <span class="status-pill ${cls}">${rev.skipped ? "Skipped" : rev.score + "/100"}</span>
            </summary>
            <div class="qa-body">
              <div><strong>Prompt:</strong> ${escapeHtml(rev.question)}</div>
              <div class="qa-answer-box">${rev.skipped ? "<em>No answer submitted.</em>" : escapeHtml(rev.answer)}</div>
              <div><strong>Coach feedback:</strong> ${escapeHtml(rev.feedback)}</div>
              ${rev.missingSignals && rev.missingSignals.length ? `<div><strong>Missing signals:</strong> ${escapeHtml(rev.missingSignals.join(" · "))}</div>` : ""}
              <div><strong>Stronger approach:</strong> ${escapeHtml(rev.strongerApproach)}</div>
            </div>
          </details>
        `;
      })
      .join("");

    // 7-Day Plan
    $("seven-day-plan").innerHTML = r.sevenDayPlan
      .map((d) => `<div class="plan-day"><b>${escapeHtml(d.day)}</b><p>${escapeHtml(d.task)}</p></div>`)
      .join("");

    // Answer Retry Lab setup
    const select = $("retry-select");
    select.innerHTML = r.reviews
      .map((rev) => `<option value="${escapeHtml(rev.id)}">${rev.isProbe ? "Probe " : ""}Q${rev.number}: ${escapeHtml(rev.skill)} (${rev.score}/100)</option>`)
      .join("");
    if (r.weakestId) select.value = r.weakestId;
    loadRetryQuestion(select.value);
  }

  function loadRetryQuestion(id) {
    if (!state.report) return;
    const rev = state.report.reviews.find((item) => item.id === id) || state.report.reviews[0];
    if (!rev) return;
    $("retry-question-label").textContent = `“${rev.question}”`;
    $("retry-original-score").textContent = `Original score: ${rev.score}/100`;
    $("retry-answer-input").value = rev.answer || "";
    $("retry-result-box").classList.remove("show");
  }

  async function compareRetry() {
    if (!state.report) return;
    const id = $("retry-select").value;
    const rev = state.report.reviews.find((item) => item.id === id);
    const newText = ($("retry-answer-input").value || "").trim();
    if (!rev || !newText) {
      showToast("Write your improved answer before comparing.");
      return;
    }

    let res = await apiPost("/api/interview", {
      action: "compare",
      sessionId: state.sessionId,
      original: rev,
      retryText: newText
    });

    if (!res || typeof res.afterScore !== "number") {
      res = window.CDHEngine.compareRetryAnswer(rev, newText);
    }

    const sign = res.delta >= 0 ? "+" : "";
    $("retry-delta-badge").textContent = `${sign}${res.delta} pts`;
    $("retry-delta-badge").style.color = res.delta >= 0 ? "#0e7a45" : "#d93f52";
    $("retry-before-after").textContent = `Before: ${res.beforeScore}/100  →  After: ${res.afterScore}/100`;
    $("retry-verdict").textContent = res.verdict;
    $("retry-feedback").textContent = res.updatedFeedback;
    $("retry-improved-list").innerHTML = (res.improvedList || []).map((i) => `<li>${escapeHtml(i)}</li>`).join("");
    $("retry-result-box").classList.add("show");
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    document.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      if (action === "go-home") {
        e.preventDefault();
        stopListening();
        stopSpeaking();
        showScreen("landing-screen");
      } else if (action === "go-register") {
        e.preventDefault();
        showScreen("registration-screen");
      } else if (action === "restart-new") {
        e.preventDefault();
        showScreen("setup-screen");
      }
    });

    // Registration
    $("registration-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("reg-error");
      err.classList.remove("show");

      if ($("registration-website").value.trim()) return; // Honeypot

      const name = $("reg-name").value.trim();
      const email = $("reg-email").value.trim();
      const mobile = $("reg-mobile").value.trim();
      const qualification = $("reg-qual").value;
      const experience = $("reg-exp").value;
      const consent = $("reg-consent").checked;

      if (!name || !email || !mobile || !qualification || !experience) {
        err.textContent = "Please complete all required fields before continuing.";
        err.classList.add("show");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        err.textContent = "Please enter a valid email address.";
        err.classList.add("show");
        return;
      }
      const whatsapp = $("reg-whatsapp").value.trim();
      const linkedin = $("reg-linkedin").value.trim();
      if (!/^\+?[0-9 -]{10,16}$/.test(whatsapp)) {
        err.textContent = "Please enter your WhatsApp number.";
        err.classList.add("show");
        return;
      }
      if (linkedin && !isLinkedIn(linkedin)) {
        err.textContent = "Please enter a LinkedIn profile URL like https://www.linkedin.com/in/your-name";
        err.classList.add("show");
        return;
      }
      if (!consent) {
        err.textContent = "Please confirm the practice-only consent checkbox.";
        err.classList.add("show");
        return;
      }

      const regRes = await apiPost("/api/register", { name, email, mobile, qualification, experience });
      state.participant = { name, email, mobile, qualification, experience };
      $("setup-level").value = /student|less than/i.test(experience) ? "Fresher / 0–1 year"
        : /^1/.test(experience) && !/^10/.test(experience) ? "2–4 years"
        : /^3/.test(experience) ? "3–5 years"
        : /^6/.test(experience) ? "5–8 years" : "8+ years / Architect";
      state.sessionId = (regRes && regRes.sessionId) || `cdh-${Date.now()}`;

      track({ name, email, mobile, whatsapp, linkedin, qualification, experience, status: "Registered" });

      if (!$("setup-role").value.trim()) {
        applyPreset("Multi-Cloud DevOps Engineer");
      }
      showScreen("setup-screen");
    });

    $("reg-linkedin").addEventListener("input", (e) => {
      const link = $("linkedin-open");
      link.hidden = !isLinkedIn(e.target.value.trim());
      if (!link.hidden) link.href = e.target.value.trim();
    });

    // Presets
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });

    // Counters
    $("setup-jd").addEventListener("input", updateSetupCounters);
    $("setup-resume").addEventListener("input", updateSetupCounters);

    // Résumé File Upload (.txt / .md / .pdf)
    $("resume-file").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showToast("Please upload a file smaller than 5 MB.");
        return;
      }
      if (file.name.toLowerCase().endsWith(".pdf")) {
        showToast("Reading your résumé…");
        const text = await readPdf(file).catch(() => "");
        if (text.length > 50) {
          $("setup-resume").value = text;
          updateSetupCounters();
          showToast(`Loaded ${file.name}.`);
        } else {
          showToast("Could not read text from this PDF (it may be a scanned image). Please paste your résumé.");
        }
      } else {
        const text = await file.text();
        $("setup-resume").value = text.slice(0, 12000);
        updateSetupCounters();
        showToast(`Loaded ${file.name}.`);
      }
    });

    // Setup Form
    $("setup-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const err = $("setup-error");
      err.classList.remove("show");

      const role = $("setup-role").value.trim();
      const jd = $("setup-jd").value.trim();
      const resume = $("setup-resume").value.trim();

      if (!role || jd.length < 50 || resume.length < 50) {
        err.textContent = "Please provide a target role and at least 50 characters in both Job Description and Résumé.";
        err.classList.add("show");
        return;
      }

      state.setup = {
        role,
        experience: $("setup-level").value,
        interviewType: $("setup-type").value,
        jd,
        resume
      };
      showScreen("device-screen");
    });

    // Device Check
    $("enable-devices-btn").addEventListener("click", enableDevices);
    $("skip-camera-btn").addEventListener("click", () => {
      stopDevices();
      showToast("Continuing without camera (audio/text mode).");
    });
    $("voice-select").addEventListener("change", (e) => {
      state.voiceAccent = e.target.value;
    });
    $("preview-voice-btn").addEventListener("click", () => {
      state.voiceAccent = $("voice-select").value;
      speakText("Hello, I'm Riya from Cloud DevOps Hub. Let's walk through your Multi-Cloud and DevOps experience.");
    });
    $("start-interview-btn").addEventListener("click", launchInterview);

    // Live Interview
    $("replay-btn").addEventListener("click", () => {
      const q = state.interview.questions[state.interview.cursor];
      if (q) speakText(q.text);
    });
    $("hint-btn").addEventListener("click", () => {
      $("hint-box").classList.toggle("show");
    });
    $("speak-toggle-btn").addEventListener("click", toggleSpeechRecognition);
    $("answer-input").addEventListener("input", () => {
      updateLiveAnswerSignals();
      saveDraft();
    });
    $("skip-btn").addEventListener("click", () => handleAnswerSubmit(true));
    $("submit-answer-btn").addEventListener("click", () => handleAnswerSubmit(false));

    // Exit Modal
    $("exit-interview-btn").addEventListener("click", () => $("exit-modal").classList.add("show"));
    $("exit-cancel-btn").addEventListener("click", () => $("exit-modal").classList.remove("show"));
    $("exit-home-btn").addEventListener("click", () => {
      $("exit-modal").classList.remove("show");
      clearInterval(state.interview.timerInterval);
      stopListening();
      stopSpeaking();
      stopDevices();
      clearDraft();
      showScreen("landing-screen");
    });
    $("exit-finish-btn").addEventListener("click", () => {
      $("exit-modal").classList.remove("show");
      finishInterview();
    });

    // Retry Lab & Print
    $("retry-select").addEventListener("change", (e) => loadRetryQuestion(e.target.value));
    $("compare-retry-btn").addEventListener("click", compareRetry);
    $("print-report-btn").addEventListener("click", () => window.print());

    // Offline/Online status banner
    window.addEventListener("offline", () => $("offline-banner")?.classList.add("show"));
    window.addEventListener("online", () => $("offline-banner")?.classList.remove("show"));
  }

  /* ---------- Init ---------- */
  bindEvents();
  updateSetupCounters();

  // Check for unexpired draft (6h TTL)
  try {
    const raw = sessionStorage.getItem(SESSION_DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.savedAt && Date.now() - parsed.savedAt < DRAFT_TTL_MS && parsed.interview?.questions?.length) {
        state.sessionId = parsed.sessionId;
        state.setup = parsed.setup || state.setup;
      } else {
        clearDraft();
      }
    }
  } catch {
    clearDraft();
  }
})();
