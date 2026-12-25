(function () {
  const $ = (id) => document.getElementById(id);
  const SAMPLES = [
    "./samples/jacaranda.jpg",
    "./samples/tree.jpg",
    "./samples/mountains.jpg",
    "./samples/flowers.jpg",
    "./samples/street.jpg",
    "./samples/rose.jpg",
    "./samples/valley.jpg",
  ];
  const ASPECTS = ["3:4", "4:5", "1:1", "9:16"];
  const GRID_MODES = [
    { id: "thirds", label: "Drittel" },
    { id: "golden", label: "Goldener Schnitt" },
    { id: "video", label: "Video" },
    { id: "off", label: "Aus" },
  ];
  const TIMERS = [0, 3, 10];

  const state = {
    mode: "photo",
    facing: "environment",
    stream: null,
    track: null,
    audioStream: null,
    recordStream: null,
    cameraStarting: false,
    usingSample: true,
    sampleIndex: 0,
    aspect: "3:4",
    zoom: 1,
    punchZoom: 1,
    panX: 0,
    panY: 0,
    hardwareZoom: false,
    autoZoom: false,
    autoZoomReady: false,
    autoZoomPaused: false,
    autoZoomTarget: 1,
    autoZoomAt: 0,
    zoomAnim: 0,
    capturing: false,
    aimZoom: 1,
    grid: 0,
    timer: 0,
    ev: 0,
    torch: false,
    torchSupported: false,
    level: 0,
    levelReady: false,
    scanning: false,
    coach: null,
    custom: false,
    ready: false,
    recording: false,
    recorder: null,
    chunks: [],
    recStarted: 0,
    recTimer: 0,
    lastShot: null,
    lastVideo: null,
    capture: null,
    look: "Original",
    lookMix: 1,
    adjust: FramedLooks.defaultAdjust(),
    fx: FramedLooks.defaultFx(),
    frame: "specs",
    history: [],
    future: [],
    comparing: false,
    autoOn: false,
    ghostOn: false,
    reviewLook: "Original",
    reviewRaf: 0,
  };

  const els = {
    finder: $("finder"),
    video: $("video"),
    sample: $("sample"),
    ghost: $("ghost"),
    liveLook: $("live-look"),
    grid: $("grid"),
    videoGuides: $("video-guides"),
    autoZoomPill: $("auto-zoom-pill"),
    horizon: $("horizon"),
    scanline: $("scanline"),
    subject: $("subject"),
    subjectLabel: $("subject-label"),
    hint: $("hint"),
    coachPills: $("coach-pills"),
    coachName: $("coach-name"),
    readyBadge: $("ready-badge"),
    shutter: $("btn-shutter"),
    scan: $("btn-scan"),
    gate: $("gate"),
    editor: $("view-editor"),
    camera: $("view-camera"),
    review: $("view-review"),
    flash: $("flash"),
    toast: $("toast"),
    fallback: $("fallback-bar"),
    recPill: $("rec-pill"),
    recTime: $("rec-time"),
    countdown: $("countdown"),
    more: $("more-sheet"),
    evSheet: $("ev-sheet"),
  };

  function haptic() {
    if (navigator.vibrate) navigator.vibrate(12);
  }

  function toast(msg) {
    els.toast.hidden = false;
    els.toast.textContent = msg;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function currentSource() {
    return state.usingSample ? els.sample : els.video;
  }

  function sourceSize() {
    const src = currentSource();
    return {
      w: src.videoWidth || src.naturalWidth || src.width || 1280,
      h: src.videoHeight || src.naturalHeight || src.height || 720,
    };
  }

  function aspectValue(label) {
    const [a, b] = label.split(":").map(Number);
    return a / b;
  }

  function applyFinderAspect() {
    els.finder.dataset.aspect = state.aspect;
    $("aspect-label").textContent = state.aspect;
  }

  function applyGrid() {
    const mode = GRID_MODES[state.grid];
    const videoMode = state.mode === "video";
    els.grid.dataset.mode = !videoMode && mode.id !== "off" && mode.id !== "video" ? mode.id : videoMode ? "off" : mode.id;
    if (!videoMode && mode.id === "video") els.grid.dataset.mode = "thirds";
    const showGuides = videoMode;
    els.videoGuides.hidden = !showGuides;
    els.videoGuides.classList.toggle("is-on", showGuides);
    els.videoGuides.style.display = showGuides ? "block" : "none";
    els.videoGuides.setAttribute("aria-hidden", showGuides ? "false" : "true");
    $("grid-label").textContent = videoMode ? "Video" : mode.label;
    $("btn-grid").classList.toggle("is-on", mode.id !== "off");
    $("btn-grid").setAttribute("aria-label", "Raster " + mode.label);
  }

  function formatZoom(z) {
    return z.toFixed(1).replace(".", ",") + "×";
  }

  function visualZoom() {
    return (state.hardwareZoom ? 1 : state.zoom) * state.punchZoom;
  }

  function captureZoom() {
    return visualZoom();
  }

  function displayedZoom() {
    return state.zoom * state.punchZoom;
  }

  function applyZoomVisual() {
    const src = currentSource();
    const z = visualZoom();
    const transform = "translate(" + state.panX.toFixed(2) + "px, " + state.panY.toFixed(2) + "px) scale(" + z + ")";
    src.dataset.zoom = String(z);
    src.dataset.panX = String(state.panX);
    src.dataset.panY = String(state.panY);
    els.video.dataset.zoom = state.hardwareZoom ? String(state.punchZoom) : String(state.zoom * state.punchZoom);
    els.video.dataset.panX = String(state.panX);
    els.video.dataset.panY = String(state.panY);
    els.sample.dataset.zoom = String(state.zoom * state.punchZoom);
    els.sample.dataset.panX = String(state.panX);
    els.sample.dataset.panY = String(state.panY);
    src.style.transform = transform;
    els.ghost.style.transform = transform;
    document.querySelectorAll(".zoom-btn").forEach((btn) => {
      const value = Number(btn.dataset.zoom);
      btn.classList.toggle("is-active", Math.abs(value - state.zoom) < 0.08);
    });
    if (els.autoZoomPill) {
      const showReady = state.autoZoomReady && !state.autoZoomPaused && !state.capturing;
      const showPunch = state.capturing && state.punchZoom > 1.02;
      els.autoZoomPill.hidden = !(showReady || showPunch || state.autoZoom);
      if (showPunch || state.autoZoom) {
        els.autoZoomPill.textContent = "✦ Auto-Zoom " + formatZoom(displayedZoom());
      } else if (showReady) {
        els.autoZoomPill.textContent = "✦ Auto-Zoom bereit " + formatZoom(state.autoZoomTarget);
      }
    }
  }

  function applyEvPreview() {
    const filter = "brightness(" + Math.pow(2, state.ev).toFixed(3) + ")";
    els.video.style.filter = filter;
    els.sample.style.filter = filter;
    const label = "EV " + (state.ev >= 0 ? "+" : "") + state.ev.toFixed(1);
    $("ev-label").textContent = label;
    $("btn-ev").classList.toggle("is-on", state.ev !== 0);
    $("ev-readout").textContent = (state.ev >= 0 ? "+" : "") + state.ev.toFixed(1);
    $("ev-slider").value = String(Math.round(state.ev * 10));
  }

  function setHint(text) {
    els.hint.textContent = text;
  }

  function updateHorizon() {
    const deg = state.level;
    const left = els.horizon.querySelector(".h-left");
    const right = els.horizon.querySelector(".h-right");
    left.style.transform = "translateY(" + deg * 1.6 + "px) rotate(" + deg + "deg)";
    right.style.transform = "translateY(" + -deg * 1.6 + "px) rotate(" + deg + "deg)";
    const level = Math.abs(deg) < 1.15;
    els.horizon.classList.toggle("is-level", level);
    els.horizon.dataset.tilt = deg.toFixed(2);
    updateReady();
  }

  function framingAligned() {
    if (!state.coach) return false;
    const b = state.coach.box;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const nearThird =
      Math.min(Math.abs(cx - 1 / 3), Math.abs(cx - 2 / 3), Math.abs(cx - 0.5)) < 0.12 &&
      Math.min(Math.abs(cy - 1 / 3), Math.abs(cy - 2 / 3), Math.abs(cy - 0.5)) < 0.14;
    const sized = b.w * b.h > 0.1 && b.w * b.h < 0.72;
    return nearThird && sized && Math.abs(state.level) < 1.15;
  }

  function updateReady() {
    state.ready = framingAligned();
    els.readyBadge.hidden = !state.ready;
    els.shutter.classList.toggle("is-ready", state.ready && !state.recording);
    if (state.coach) {
      els.coachPills.hidden = false;
      els.coachName.textContent = state.coach.label;
    }
  }

  function placeSubject(box, label, custom) {
    const r = els.finder.getBoundingClientRect();
    const inset = 8;
    const left = Math.max(inset, Math.min(r.width - inset - 24, box.x * r.width));
    const top = Math.max(inset, Math.min(r.height - inset - 24, box.y * r.height));
    const width = Math.max(24, Math.min(r.width - inset - left, box.w * r.width));
    const height = Math.max(24, Math.min(r.height - inset - top, box.h * r.height));
    els.subject.hidden = false;
    els.subject.classList.toggle("is-custom", !!custom);
    els.subject.style.left = left + "px";
    els.subject.style.top = top + "px";
    els.subject.style.width = width + "px";
    els.subject.style.height = height + "px";
    els.subjectLabel.textContent = label + " ↗";
    state.custom = !!custom;
  }

  function stopTracking() {
    clearInterval(state.trackTimer);
    state.trackTimer = 0;
  }

  function startTracking() {
    stopTracking();
    state.trackTimer = setInterval(() => {
      if (!state.coach || state.custom || state.scanning || state.tracking || els.camera.hidden) return;
      const source = currentSource();
      if (!FramedAnalyze.sourceReady(source)) return;
      state.tracking = true;
      try {
        const next = FramedAnalyze.analyzeScene(source, {
          level: Math.abs(state.level) < 1.15,
        });
        const a = state.coach.box;
        const b = next.box;
        const overlap =
          Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
          Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        if (overlap < 0.02) return;
        const mix = 0.35;
        state.coach.box = {
          x: a.x + (b.x - a.x) * mix,
          y: a.y + (b.y - a.y) * mix,
          w: a.w + (b.w - a.w) * mix,
          h: a.h + (b.h - a.h) * mix,
        };
        state.coach.label = next.label;
        placeSubject(state.coach.box, state.coach.label, false);
        updateReady();
        armAutoZoom(next);
      } catch (err) {
      } finally {
        state.tracking = false;
      }
    }, 480);
  }

  function setKiState(on) {
    els.scan.classList.toggle("is-on", on);
    els.scan.classList.remove("is-cancel");
    els.scan.setAttribute("aria-pressed", on ? "true" : "false");
    els.scan.innerHTML = on
      ? '<span class="scan-spark" aria-hidden="true">✦</span><span class="scan-caption">An</span>'
      : '<span class="scan-spark" aria-hidden="true">✦</span><span class="scan-caption">KI</span>';
  }

  function clearCoach() {
    stopTracking();
    state.coach = null;
    state.custom = false;
    els.subject.hidden = true;
    els.coachPills.hidden = true;
    els.readyBadge.hidden = true;
    setKiState(false);
    state.autoZoom = false;
    state.autoZoomReady = false;
    state.autoZoomPaused = false;
    applyZoomVisual();
    setHint("Tippe ✦ für den KI-Modus");
    updateReady();
  }

  function needsLevelPermission() {
    return typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
  }

  function showLevelChip(show) {
    const chip = $("btn-level-chip");
    if (chip) chip.hidden = !show;
  }

  function attachLevelListener() {
    if (state.levelListening) return;
    window.addEventListener("deviceorientation", onOrient, true);
    state.levelListening = true;
    state.levelReady = true;
    showLevelChip(false);
  }

  function requestLevelPermission() {
    if (state.levelReady) return Promise.resolve(true);
    if (!needsLevelPermission()) {
      attachLevelListener();
      return Promise.resolve(true);
    }
    let pending;
    try {
      pending = DeviceOrientationEvent.requestPermission();
    } catch (err) {
      showLevelChip(true);
      toast("Wasserwaage ist hier nicht verfügbar");
      return Promise.resolve(false);
    }
    return pending
      .then((res) => {
        if (res !== "granted") {
          showLevelChip(true);
          toast("Wasserwaage braucht die Bewegungsfreigabe");
          return false;
        }
        attachLevelListener();
        return true;
      })
      .catch(() => {
        showLevelChip(true);
        toast("Wasserwaage braucht die Bewegungsfreigabe");
        return false;
      });
  }

  function screenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === "number") return screen.orientation.angle;
    if (typeof window.orientation === "number") return window.orientation;
    return 0;
  }

  function tiltFromEvent(e) {
    if (e.beta == null || e.gamma == null) return null;
    const angle = screenAngle();
    if (angle === 90) return e.beta;
    if (angle === -90 || angle === 270) return -e.beta;
    if (angle === 180) return -e.gamma;
    return e.gamma;
  }

  function onOrient(e) {
    const raw = tiltFromEvent(e);
    if (raw == null || Number.isNaN(raw)) return;
    state.level = state.levelReady && state.levelSamples
      ? state.level * 0.65 + raw * 0.35
      : raw;
    state.levelSamples = (state.levelSamples || 0) + 1;
    if (!state.levelRaf) {
      state.levelRaf = requestAnimationFrame(() => {
        state.levelRaf = 0;
        updateHorizon();
      });
    }
  }

  const CAM_GRANTED_KEY = "framed_cam_granted";

  function cameraWasGranted() {
    try {
      return localStorage.getItem(CAM_GRANTED_KEY) === "1";
    } catch (err) {
      return false;
    }
  }

  function markCameraGranted() {
    try {
      localStorage.setItem(CAM_GRANTED_KEY, "1");
    } catch (err) {}
  }

  async function cameraPermissionGranted() {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return false;
      const status = await navigator.permissions.query({ name: "camera" });
      return status && status.state === "granted";
    } catch (err) {
      return false;
    }
  }

  function cameraTrackLive() {
    return !!(state.track && state.stream && state.track.readyState === "live");
  }

  async function resumePreview() {
    if (!cameraTrackLive()) return false;
    state.usingSample = false;
    els.video.hidden = false;
    els.sample.hidden = true;
    els.fallback.hidden = true;
    if (els.video.srcObject !== state.stream) els.video.srcObject = state.stream;
    if (els.video.paused) {
      try {
        await els.video.play();
      } catch (err) {}
    }
    return true;
  }

  function watchTrack(track, stream) {
    if (!track || track._framedWatch) return;
    track._framedWatch = true;
    const recover = () => {
      if (track !== state.track || state.usingSample) return;
      if (document.visibilityState !== "visible") return;
      resumeCameraIfNeeded();
    };
    track.addEventListener("ended", recover);
    if (stream) stream.addEventListener("inactive", recover);
  }

  async function startCamera(options) {
    const force = !!(options && options.force);
    if (!force && cameraTrackLive()) {
      await resumePreview();
      return;
    }
    if (state.cameraStarting) return;
    state.cameraStarting = true;
    stopStream();
    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: state.facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      state.stream = stream;
      state.track = stream.getVideoTracks()[0];
      watchTrack(state.track, stream);
      els.video.srcObject = stream;
      await els.video.play();
      state.usingSample = false;
      els.video.hidden = false;
      els.sample.hidden = true;
      els.fallback.hidden = true;
      markCameraGranted();
      await refineTrack();
      applyZoomVisual();
      applyEvPreview();
    } finally {
      state.cameraStarting = false;
    }
  }

  async function refineTrack() {
    if (!state.track || !state.track.getCapabilities) return;
    const caps = state.track.getCapabilities();
    state.torchSupported = !!(caps.torch || (caps.fillLightMode && caps.fillLightMode.includes("torch")));
    $("btn-torch").hidden = !state.torchSupported;
    if (caps.zoom) {
      state.hardwareZoom = true;
      await setHardwareZoom(state.zoom);
    } else {
      state.hardwareZoom = false;
    }
  }

  async function setHardwareZoom(z) {
    if (!state.track || !state.hardwareZoom) return;
    const caps = state.track.getCapabilities();
    if (!caps.zoom) return;
    const value = Math.max(caps.zoom.min, Math.min(caps.zoom.max, z));
    try {
      await state.track.applyConstraints({ advanced: [{ zoom: value }] });
    } catch (err) {
      state.hardwareZoom = false;
    }
  }

  function stopStream() {
    const stream = state.stream;
    state.stream = null;
    state.track = null;
    els.video.srcObject = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stopMic();
  }

  function stopMic() {
    if (state.audioStream) {
      state.audioStream.getTracks().forEach((t) => t.stop());
    }
    state.audioStream = null;
    state.recordStream = null;
  }

  function loadSample(index) {
    state.sampleIndex = (index + SAMPLES.length) % SAMPLES.length;
    state.usingSample = true;
    els.sample.hidden = false;
    els.video.hidden = true;
    els.fallback.hidden = false;
    els.sample.onload = () => applyZoomVisual();
    els.sample.src = SAMPLES[state.sampleIndex];
    setHint("Beispielszene · ✦ findet das Motiv");
  }

  async function bootCameraOrSample() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("no media");
      await startCamera();
      setHint("Tippe ✦ für den KI-Modus");
    } catch (err) {
      loadSample(0);
    }
  }

  async function resumeCameraIfNeeded() {
    if (state.usingSample || !els.gate.hidden) return;
    if (await resumePreview()) return;
    if (!cameraWasGranted() && !(await cameraPermissionGranted())) return;
    try {
      await startCamera({ force: true });
      setHint("Tippe ✦ für den KI-Modus");
    } catch (err) {
      els.gate.hidden = false;
    }
  }

  async function bootApp() {
    const preferCamera = cameraWasGranted() || (await cameraPermissionGranted());
    if (preferCamera) {
      els.gate.hidden = true;
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("no media");
        await startCamera();
        setHint("Tippe ✦ für den KI-Modus");
        if (needsLevelPermission()) showLevelChip(true);
        else attachLevelListener();
        return;
      } catch (err) {
        els.gate.hidden = false;
      }
    }
    loadSample(0);
    if (needsLevelPermission()) showLevelChip(false);
    else attachLevelListener();
  }

  function cropRectForCapture() {
    const { w, h } = sourceSize();
    const target = aspectValue(state.aspect);
    let cw = w;
    let ch = h;
    if (w / h > target) cw = h * target;
    else ch = w / target;
    const zoom = captureZoom();
    cw /= zoom;
    ch /= zoom;
    const finderW = Math.max(1, els.finder.clientWidth);
    const finderH = Math.max(1, els.finder.clientHeight);
    const cx = w / 2 - (state.panX / finderW) * cw;
    const cy = h / 2 - (state.panY / finderH) * ch;
    let x = cx - cw / 2;
    let y = cy - ch / 2;
    x = Math.max(0, Math.min(w - cw, x));
    y = Math.max(0, Math.min(h - ch, y));
    return { x, y, w: cw, h: ch };
  }

  function captureCanvas() {
    const src = currentSource();
    const crop = cropRectForCapture();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(crop.w));
    canvas.height = Math.max(2, Math.round(crop.h));
    const ctx = canvas.getContext("2d");
    ctx.filter = "brightness(" + Math.pow(2, state.ev).toFixed(3) + ")";
    ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";
    return canvas;
  }

  function flash() {
    els.flash.hidden = false;
    setTimeout(() => {
      els.flash.hidden = true;
    }, 280);
  }

  function shotStamp() {
    const d = new Date();
    return (
      state.aspect +
      " · " +
      displayedZoom().toFixed(1) +
      "x · EV " +
      (state.ev >= 0 ? "+" : "") +
      state.ev.toFixed(1) +
      " · " +
      d.toLocaleString("de-DE")
    );
  }

  function openEditor(canvas) {
    state.capture = canvas;
    state.look = "Original";
    state.lookMix = 1;
    state.adjust = FramedLooks.defaultAdjust();
    state.fx = FramedLooks.defaultFx();
    state.frame = "specs";
    state.history = [];
    state.future = [];
    state.autoOn = false;
    $("btn-auto").classList.remove("is-on");
    $("auto-summary").hidden = true;
    syncAdjustUi();
    els.toast.hidden = true;
    els.camera.hidden = true;
    els.review.hidden = true;
    els.editor.hidden = false;
    $("shot-meta").textContent = shotStamp();
    $("print-specs").textContent = displayedZoom().toFixed(1) + "x · " + state.aspect + " · " + new Date().toLocaleString("de-DE");
    $("print-wrap").dataset.frame = state.frame;
    buildLookStrip();
    buildFrameStrip();
    renderEditor();
    pushHistory();
  }

  function previewSize(src) {
    const max = 1400;
    const scale = Math.min(1, max / Math.max(src.width, src.height));
    return {
      w: Math.max(2, Math.round(src.width * scale)),
      h: Math.max(2, Math.round(src.height * scale)),
    };
  }

  function renderEditor(original) {
    if (!state.capture) return;
    const canvas = $("editor-canvas");
    const size = previewSize(state.capture);
    const tmp = document.createElement("canvas");
    tmp.width = size.w;
    tmp.height = size.h;
    tmp.getContext("2d").drawImage(state.capture, 0, 0, size.w, size.h);
    if (original || state.comparing) {
      canvas.width = size.w;
      canvas.height = size.h;
      canvas.getContext("2d").drawImage(tmp, 0, 0);
      return;
    }
    FramedLooks.renderToCanvas(tmp, canvas, state.look, state.adjust, state.fx, state.lookMix);
  }

  function exportCanvas() {
    const out = document.createElement("canvas");
    FramedLooks.renderToCanvas(state.capture, out, state.look, state.adjust, state.fx, state.lookMix);
    return applyFrameExport(out);
  }

  function applyFrameExport(photo) {
    if (state.frame === "none") return photo;
    const pad = state.frame === "paper" ? 0.07 : state.frame === "film" ? 0.08 : 0.045;
    const bottom = state.frame === "specs" ? 0.12 : pad;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(photo.width * (1 + pad * 2));
    canvas.height = Math.round(photo.height * (1 + pad + bottom));
    const ctx = canvas.getContext("2d");
    const colors = {
      white: "#ffffff",
      paper: "#efe6d6",
      black: "#111111",
      film: "#0b0b0b",
      specs: "#ffffff",
    };
    ctx.fillStyle = colors[state.frame] || "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (state.frame === "film") {
      ctx.fillStyle = "#d8d2c4";
      for (let y = 16; y < canvas.height - 16; y += 22) {
        ctx.fillRect(10, y, 14, 10);
        ctx.fillRect(canvas.width - 24, y, 14, 10);
      }
    }
    ctx.drawImage(photo, Math.round(photo.width * pad), Math.round(photo.height * pad));
    if (state.frame === "specs") {
      ctx.fillStyle = "#222";
      ctx.font = "600 28px -apple-system, Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Aufgenommen mit Framed", canvas.width / 2, photo.height + photo.height * pad + 36);
      ctx.fillStyle = "#777";
      ctx.font = "500 22px -apple-system, Inter, sans-serif";
      ctx.fillText($("print-specs").textContent, canvas.width / 2, photo.height + photo.height * pad + 68);
    }
    return canvas;
  }

  function snapshotState() {
    return JSON.stringify({
      look: state.look,
      lookMix: state.lookMix,
      adjust: state.adjust,
      fx: state.fx,
      frame: state.frame,
      autoOn: state.autoOn,
    });
  }

  function restoreState(raw) {
    const s = JSON.parse(raw);
    state.look = s.look;
    state.lookMix = s.lookMix;
    state.adjust = s.adjust;
    state.fx = s.fx;
    state.frame = s.frame;
    state.autoOn = s.autoOn;
    $("print-wrap").dataset.frame = state.frame;
    $("btn-auto").classList.toggle("is-on", state.autoOn);
    syncAdjustUi();
    buildLookStrip();
    buildFrameStrip();
    renderEditor();
  }

  function pushHistory() {
    state.history.push(snapshotState());
    if (state.history.length > 30) state.history.shift();
    state.future = [];
  }

  function syncAdjustUi() {
    const map = {
      "adj-exposure": "exposure",
      "adj-contrast": "contrast",
      "adj-highlights": "highlights",
      "adj-shadows": "shadows",
      "adj-warmth": "warmth",
      "adj-sat": "sat",
      "adj-fade": "fade",
      "adj-grain": "grain",
    };
    Object.keys(map).forEach((id) => {
      const input = $(id);
      input.value = String(state.adjust[map[id]] || 0);
      input.parentElement.querySelector("em").textContent = input.value;
    });
    $("fx-grain").value = String(state.fx.grain);
    $("fx-halation").value = String(state.fx.halation);
    $("fx-vignette").value = String(state.fx.vignette);
    $("fx-leak").value = String(state.fx.leak);
    ["fx-grain", "fx-halation", "fx-vignette", "fx-leak"].forEach((id) => {
      $(id).parentElement.querySelector("em").textContent = $(id).value;
    });
  }

  function buildLookStrip(targetId, selected, onPick) {
    const strip = $(targetId || "look-strip");
    strip.innerHTML = "";
    const source = state.capture;
    FramedLooks.LOOK_ORDER.forEach((name) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-card" + (name === (selected || state.look) ? " is-active" : "");
      const c = document.createElement("canvas");
      c.width = 144;
      c.height = 144;
      if (source) {
        const tmp = document.createElement("canvas");
        tmp.width = 144;
        tmp.height = 144;
        const ctx = tmp.getContext("2d");
        const side = Math.min(source.width, source.height);
        ctx.drawImage(
          source,
          (source.width - side) / 2,
          (source.height - side) / 2,
          side,
          side,
          0,
          0,
          144,
          144
        );
        FramedLooks.renderToCanvas(tmp, c, name, FramedLooks.defaultAdjust(), { grain: 10, halation: 8, vignette: 8, leak: 0 }, 1);
      }
      const label = document.createElement("span");
      label.textContent = name;
      btn.append(c, label);
      btn.addEventListener("click", () => {
        if (onPick) onPick(name);
        else {
          state.look = name;
          state.lookMix = 1;
          if (!state.autoOn) {
            state.adjust = FramedLooks.defaultAdjust();
          }
          pushHistory();
          buildLookStrip();
          renderEditor();
        }
      });
      strip.appendChild(btn);
    });
  }

  function buildFrameStrip() {
    const strip = $("frame-strip");
    strip.innerHTML = "";
    FramedLooks.FRAMES.forEach((frame) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "frame-card" + (frame.id === state.frame ? " is-active" : "");
      const sw = document.createElement("div");
      sw.className = "swatch";
      const label = document.createElement("span");
      label.textContent = frame.label;
      btn.append(sw, label);
      btn.addEventListener("click", () => {
        state.frame = frame.id;
        $("print-wrap").dataset.frame = frame.id;
        pushHistory();
        buildFrameStrip();
      });
      strip.appendChild(btn);
    });
  }

  async function shareFile(file) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Framed" });
        return;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  async function savePhoto() {
    const canvas = exportCanvas();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
    const file = new File([blob], "Framed-" + Date.now() + ".jpg", { type: "image/jpeg" });
    await shareFile(file);
  }

  function rememberThumb(url) {
    const img = $("last-thumb");
    img.src = url;
    img.hidden = false;
    state.lastShot = url;
  }

  async function takePhoto() {
    flash();
    haptic();
    const canvas = captureCanvas();
    rememberThumb(canvas.toDataURL("image/jpeg", 0.7));
    openEditor(canvas);
  }

  function shouldPunchToMotif() {
    return (
      state.mode === "photo" &&
      !!state.coach &&
      !state.autoZoomPaused &&
      state.autoZoomReady &&
      framingMoveNeeded()
    );
  }

  function framingMoveNeeded() {
    if (!state.coach || !state.coach.box) return false;
    const target = framingTarget(state.coach.box);
    const cx = state.coach.box.x + state.coach.box.w / 2;
    const cy = state.coach.box.y + state.coach.box.h / 2;
    const offCenter = Math.hypot(cx - 0.5, cy - 0.5) > 0.06;
    return target.zoom > displayedZoom() + 0.08 || (offCenter && target.zoom > displayedZoom() + 0.05);
  }

  function framingTarget(box) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const suggested = suggestedZoom(box);
    const centerZoomX = Math.abs(cx - 0.5) < 0.49 ? 1 / Math.max(0.08, 1 - 2 * Math.abs(cx - 0.5)) : 3;
    const centerZoomY = Math.abs(cy - 0.5) < 0.49 ? 1 / Math.max(0.08, 1 - 2 * Math.abs(cy - 0.5)) : 3;
    const zoom = Math.max(displayedZoom(), suggested, Math.min(3, centerZoomX), Math.min(3, centerZoomY));
    const clamped = Math.max(1, Math.min(3, Math.round(zoom * 10) / 10));
    const fw = Math.max(1, els.finder.clientWidth);
    const fh = Math.max(1, els.finder.clientHeight);
    const punch = clamped / Math.max(1, state.zoom);
    const visual = (state.hardwareZoom ? 1 : state.zoom) * punch;
    let panX = -(cx - 0.5) * fw * visual;
    let panY = -(cy - 0.5) * fh * visual;
    const maxX = Math.max(0, ((visual - 1) * fw) / 2);
    const maxY = Math.max(0, ((visual - 1) * fh) / 2);
    panX = Math.max(-maxX, Math.min(maxX, panX));
    panY = Math.max(-maxY, Math.min(maxY, panY));
    return { zoom: clamped, punch, panX, panY };
  }

  function armAutoZoom(result) {
    if (state.autoZoomPaused || !state.coach) {
      state.autoZoomReady = false;
      applyZoomVisual();
      return;
    }
    const box = (result && result.box) || state.coach.box;
    const strong = motifIsStrong(result || state.coach);
    const target = framingTarget(box);
    state.autoZoomTarget = target.zoom;
    state.autoZoomReady = strong || framingMoveNeeded();
    applyZoomVisual();
    if (state.autoZoomReady) {
      setHint("Motiv bereit · Auslösen zoomt ran");
    }
  }

  function panForMotif(box, visual) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const fw = Math.max(1, els.finder.clientWidth);
    const fh = Math.max(1, els.finder.clientHeight);
    let panX = -(cx - 0.5) * fw * visual;
    let panY = -(cy - 0.5) * fh * visual;
    const maxX = Math.max(0, ((visual - 1) * fw) / 2);
    const maxY = Math.max(0, ((visual - 1) * fh) / 2);
    return {
      panX: Math.max(-maxX, Math.min(maxX, panX)),
      panY: Math.max(-maxY, Math.min(maxY, panY)),
    };
  }

  function animatePunch(target, duration) {
    const startPunch = state.punchZoom;
    const box = state.coach && state.coach.box;
    const started = performance.now();
    const ms = duration == null ? 420 : duration;
    cancelAnimationFrame(state.zoomAnim);
    return new Promise((resolve) => {
      const step = (now) => {
        const t = ms <= 0 ? 1 : Math.min(1, (now - started) / ms);
        const eased = 1 - Math.pow(1 - t, 3);
        state.punchZoom = startPunch + (target.punch - startPunch) * eased;
        const visual = visualZoom();
        const pan = box ? panForMotif(box, visual) : { panX: 0, panY: 0 };
        state.panX = pan.panX;
        state.panY = pan.panY;
        applyZoomVisual();
        if (t < 1) {
          state.zoomAnim = requestAnimationFrame(step);
          return;
        }
        state.punchZoom = target.punch;
        const endPan = box ? panForMotif(box, visualZoom()) : { panX: target.panX, panY: target.panY };
        state.panX = endPan.panX;
        state.panY = endPan.panY;
        applyZoomVisual();
        resolve();
      };
      state.zoomAnim = requestAnimationFrame(step);
    });
  }

  async function restoreAimFraming() {
    state.punchZoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.zoom = state.aimZoom || state.zoom;
    state.autoZoom = false;
    if (state.hardwareZoom) await setHardwareZoom(state.zoom);
    applyZoomVisual();
    if (state.coach) placeSubject(state.coach.box, state.coach.label, state.custom);
  }

  async function capturePhotoWithMotif() {
    if (state.capturing) return;
    state.capturing = true;
    state.aimZoom = state.zoom;
    stopTracking();
    try {
      if (shouldPunchToMotif()) {
        const target = framingTarget(state.coach.box);
        els.subject.hidden = true;
        setHint("Zoomt aufs Motiv…");
        state.autoZoom = true;
        await animatePunch(target, 420);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      await takePhoto();
    } finally {
      await restoreAimFraming();
      state.capturing = false;
      state.autoZoom = false;
      if (state.coach && !els.camera.hidden) {
        placeSubject(state.coach.box, state.coach.label, state.custom);
        startTracking();
        armAutoZoom(state.coach);
      } else if (state.coach) {
        armAutoZoom(state.coach);
      }
      applyZoomVisual();
    }
  }

  function pickRecorderMime() {
    const types = [
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    if (!window.MediaRecorder) return "";
    return types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }

  async function ensureMicStream() {
    if (!state.stream) return null;
    if (state.recordStream && state.recordStream.getAudioTracks().some((t) => t.readyState === "live")) {
      return state.recordStream;
    }
    try {
      const audio = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      state.audioStream = audio;
      state.recordStream = new MediaStream([
        ...state.stream.getVideoTracks(),
        ...audio.getAudioTracks(),
      ]);
      return state.recordStream;
    } catch (err) {
      return state.stream;
    }
  }

  async function startRecording() {
    if (state.usingSample) {
      toast("Videoaufnahme braucht die Live-Kamera");
      return;
    }
    if (!window.MediaRecorder) {
      toast("Aufnahme wird von diesem Browser nicht unterstützt");
      return;
    }
    const stream = await ensureMicStream();
    const mime = pickRecorderMime();
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 }) : new MediaRecorder(stream);
    state.chunks = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) state.chunks.push(e.data);
    };
    rec.onstop = () => finishRecording(rec.mimeType || mime || "video/webm");
    rec.start(200);
    state.recorder = rec;
    state.recording = true;
    state.recStarted = Date.now();
    els.shutter.classList.add("is-recording", "is-video");
    els.recPill.hidden = false;
    state.recTimer = setInterval(updateRecTime, 250);
    updateRecTime();
    haptic();
  }

  function updateRecTime() {
    const s = Math.floor((Date.now() - state.recStarted) / 1000);
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    els.recTime.textContent = mm + ":" + ss;
  }

  function stopRecording() {
    if (state.recorder && state.recording) {
      state.recorder.stop();
    }
    state.recording = false;
    clearInterval(state.recTimer);
    els.shutter.classList.remove("is-recording");
    els.recPill.hidden = true;
  }

  function finishRecording(mime) {
    stopMic();
    const blob = new Blob(state.chunks, { type: mime });
    const url = URL.createObjectURL(blob);
    state.lastVideo = { blob, url, mime, duration: (Date.now() - state.recStarted) / 1000 };
    rememberThumb("./icons/icon-192.png");
    openReview();
  }

  function openReview() {
    els.camera.hidden = true;
    els.editor.hidden = true;
    els.review.hidden = false;
    const video = $("review-video");
    video.src = state.lastVideo.url;
    video.hidden = false;
    $("review-canvas").hidden = true;
    state.reviewLook = "Original";
    $("review-meta").textContent =
      "Video · " +
      state.aspect +
      " · " +
      state.zoom +
      "x · " +
      new Date().toLocaleString("de-DE");
    $("review-specs").textContent = state.zoom + "x · " + state.aspect;
    buildReviewLooks();
  }

  function buildReviewLooks() {
    const strip = $("review-look-strip");
    strip.innerHTML = "";
    FramedLooks.LOOK_ORDER.forEach((name) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-card" + (name === state.reviewLook ? " is-active" : "");
      const c = document.createElement("canvas");
      c.width = 144;
      c.height = 144;
      const label = document.createElement("span");
      label.textContent = name;
      btn.append(c, label);
      btn.addEventListener("click", () => {
        state.reviewLook = name;
        buildReviewLooks();
        previewReviewLook();
      });
      strip.appendChild(btn);
    });
    paintReviewThumbs();
  }

  function paintReviewThumbs() {
    const video = $("review-video");
    const draw = () => {
      document.querySelectorAll("#review-look-strip canvas").forEach((c, i) => {
        const name = FramedLooks.LOOK_ORDER[i];
        const tmp = document.createElement("canvas");
        tmp.width = 144;
        tmp.height = 144;
        tmp.getContext("2d").drawImage(video, 0, 0, 144, 144);
        FramedLooks.renderToCanvas(tmp, c, name, FramedLooks.defaultAdjust(), FramedLooks.defaultFx(), 1);
      });
    };
    if (video.readyState >= 2) draw();
    else video.addEventListener("loadeddata", draw, { once: true });
  }

  function previewReviewLook() {
    const video = $("review-video");
    const canvas = $("review-canvas");
    cancelAnimationFrame(state.reviewRaf);
    if (state.reviewLook === "Original") {
      video.hidden = false;
      canvas.hidden = true;
      return;
    }
    video.hidden = true;
    canvas.hidden = false;
    const tick = () => {
      if (video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        FramedLooks.renderToCanvas(
          video,
          canvas,
          state.reviewLook,
          FramedLooks.defaultAdjust(),
          FramedLooks.defaultFx(),
          1
        );
      }
      state.reviewRaf = requestAnimationFrame(tick);
    };
    video.play().catch(() => {});
    tick();
  }

  async function saveVideo() {
    if (!state.lastVideo) return;
    const ext = state.lastVideo.mime.includes("mp4") ? "mp4" : "webm";
    const file = new File([state.lastVideo.blob], "Framed-" + Date.now() + "." + ext, {
      type: state.lastVideo.mime,
    });
    await shareFile(file);
  }

  async function runTimerThen(fn) {
    const seconds = TIMERS[state.timer];
    if (!seconds) {
      await fn();
      return;
    }
    els.countdown.hidden = false;
    for (let i = seconds; i > 0; i--) {
      els.countdown.textContent = String(i);
      haptic();
      await new Promise((r) => setTimeout(r, 1000));
    }
    els.countdown.hidden = true;
    await fn();
  }

  async function onShutter() {
    if (state.capturing) return;
    if (state.mode === "video") {
      if (state.recording) stopRecording();
      else await runTimerThen(startRecording);
      return;
    }
    await runTimerThen(capturePhotoWithMotif);
  }

  function waitForSource(source, timeout) {
    if (FramedAnalyze.sourceReady(source)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (FramedAnalyze.sourceReady(source)) {
          resolve(true);
          return;
        }
        if (Date.now() - started > timeout) {
          resolve(false);
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
  }

  async function scanScene() {
    if (state.coach) {
      clearCoach();
      return;
    }
    if (state.scanning) return;
    state.scanning = true;
    els.scanline.hidden = false;
    setKiState(true);
    els.scan.classList.add("is-cancel");
    setHint("Motiv wird gesucht…");
    haptic();
    state.autoZoomPaused = false;
    try {
      const source = currentSource();
      const ready = await waitForSource(source, 1200);
      if (!ready) throw new Error("source-not-ready");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      let result = FramedAnalyze.analyzeScene(source, {
        level: Math.abs(state.level) < 1.15,
      });
      state.coach = result;
      placeSubject(result.box, result.label, false);
      setHint(result.tip);
      updateReady();
      armAutoZoom(result);
      setKiState(true);
      startTracking();
    } catch (err) {
      setHint("Motiv unklar – Rahmen selbst ziehen");
      setKiState(false);
    }
    els.scanline.hidden = true;
    state.scanning = false;
  }

  function suggestedZoom(box) {
    const area = Math.max(0.04, box.w * box.h);
    if (area >= 0.36) return 1;
    const target = Math.sqrt(0.4 / area);
    return Math.max(1.2, Math.min(2.4, Math.round(target * 10) / 10));
  }

  function motifIsStrong(result) {
    if (!result || !result.box) return false;
    const area = result.box.w * result.box.h;
    const rank = result.subjects && result.subjects[0] ? result.subjects[0].rank : 0.3;
    return rank >= 0.18 && area >= 0.05 && area < 0.36;
  }

  function animateZoom(target, options) {
    const goal = Math.max(1, Math.min(3, target));
    const start = state.zoom;
    const startX = state.panX;
    const startY = state.panY;
    const started = performance.now();
    const duration = options && options.instant ? 0 : 480;
    cancelAnimationFrame(state.zoomAnim);
    state.punchZoom = 1;
    state.autoZoom = false;
    return new Promise((resolve) => {
      const step = (now) => {
        const t = duration <= 0 ? 1 : Math.min(1, (now - started) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        state.zoom = start + (goal - start) * eased;
        state.panX = startX * (1 - eased);
        state.panY = startY * (1 - eased);
        applyZoomVisual();
        if (state.hardwareZoom) setHardwareZoom(state.zoom);
        if (t < 1) {
          state.zoomAnim = requestAnimationFrame(step);
          return;
        }
        state.zoom = goal;
        state.aimZoom = goal;
        state.panX = 0;
        state.panY = 0;
        applyZoomVisual();
        resolve();
      };
      state.zoomAnim = requestAnimationFrame(step);
    });
  }

  function zoomTowardSubject() {
    if (!state.coach) return;
    setHint("Motiv bereit · Auslösen zoomt ran");
    haptic();
  }

  async function setZoom(z, manual) {
    if (manual) {
      state.autoZoomPaused = true;
      state.autoZoom = false;
      state.autoZoomReady = false;
      setHint("Zoom gewählt · Auslösen ohne Auto-Zoom");
    }
    await animateZoom(z);
    if (state.coach && !state.autoZoomPaused) armAutoZoom(state.coach);
  }

  function bindDraw() {
    const layer = $("draw-layer");
    let drag = null;
    const rel = (e) => {
      const r = els.finder.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return {
        x: (p.clientX - r.left) / r.width,
        y: (p.clientY - r.top) / r.height,
      };
    };
    const start = (e) => {
      if (e.target.closest(".zoom-row, .ev-pill, .subject, .handle")) return;
      const p = rel(e);
      drag = { x: p.x, y: p.y, x2: p.x, y2: p.y };
    };
    const move = (e) => {
      if (!drag) return;
      const p = rel(e);
      drag.x2 = p.x;
      drag.y2 = p.y;
      const box = {
        x: Math.min(drag.x, drag.x2),
        y: Math.min(drag.y, drag.y2),
        w: Math.abs(drag.x2 - drag.x),
        h: Math.abs(drag.y2 - drag.y),
      };
      if (box.w > 0.03 && box.h > 0.03) {
        state.coach = { box, label: "Rahmen", tip: "Eigenen Rahmen gesetzt" };
        placeSubject(box, "Rahmen", true);
        setHint("Eigenen Rahmen gesetzt");
        updateReady();
      }
    };
    const end = () => {
      drag = null;
    };
    layer.addEventListener("pointerdown", start);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);

    let edit = null;
    els.subject.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      const handle = e.target.dataset.handle;
      const r = els.finder.getBoundingClientRect();
      const box = state.coach ? { ...state.coach.box } : { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
      edit = {
        handle: handle || "move",
        sx: e.clientX,
        sy: e.clientY,
        box,
        rw: r.width,
        rh: r.height,
      };
      els.subject.setPointerCapture(e.pointerId);
    });
    els.subject.addEventListener("pointermove", (e) => {
      if (!edit) return;
      const dx = (e.clientX - edit.sx) / edit.rw;
      const dy = (e.clientY - edit.sy) / edit.rh;
      const b = { ...edit.box };
      if (edit.handle === "move") {
        b.x = Math.max(0, Math.min(1 - b.w, b.x + dx));
        b.y = Math.max(0, Math.min(1 - b.h, b.y + dy));
      } else {
        if (edit.handle.includes("w")) {
          b.x += dx;
          b.w -= dx;
        }
        if (edit.handle.includes("e")) b.w += dx;
        if (edit.handle.includes("n")) {
          b.y += dy;
          b.h -= dy;
        }
        if (edit.handle.includes("s")) b.h += dy;
        b.w = Math.max(0.08, b.w);
        b.h = Math.max(0.08, b.h);
      }
      state.coach = { box: b, label: state.custom ? "Rahmen" : (state.coach && state.coach.label) || "Motiv", tip: "Rahmen angepasst" };
      placeSubject(b, state.coach.label, true);
      updateReady();
    });
    els.subject.addEventListener("pointerup", (e) => {
      if (edit && edit.handle === "move" && Math.hypot(e.clientX - edit.sx, e.clientY - edit.sy) < 8) {
        zoomTowardSubject();
      }
      edit = null;
    });
  }

  function bindUi() {
    $("btn-start").addEventListener("click", () => {
      const levelPromise = requestLevelPermission();
      els.gate.hidden = true;
      levelPromise.finally(() => {
        bootCameraOrSample();
      });
    });
    $("btn-sample-start").addEventListener("click", () => {
      const levelPromise = requestLevelPermission();
      els.gate.hidden = true;
      loadSample(0);
      levelPromise.catch(() => {});
    });
    $("btn-level-chip").addEventListener("click", () => {
      requestLevelPermission();
    });
    $("btn-aspect").addEventListener("click", () => {
      const i = ASPECTS.indexOf(state.aspect);
      state.aspect = ASPECTS[(i + 1) % ASPECTS.length];
      applyFinderAspect();
      haptic();
    });
    $("btn-grid").addEventListener("click", () => {
      do {
        state.grid = (state.grid + 1) % GRID_MODES.length;
      } while (state.mode === "photo" && GRID_MODES[state.grid].id === "video");
      applyGrid();
      toast("Raster: " + GRID_MODES[state.grid].label);
    });
    $("btn-timer").addEventListener("click", () => {
      state.timer = (state.timer + 1) % TIMERS.length;
      const v = TIMERS[state.timer];
      $("timer-badge").textContent = v ? v + " s" : "Aus";
      $("btn-timer").classList.toggle("is-on", !!v);
      toast(v ? "Timer " + v + "s" : "Timer aus");
    });
    $("btn-torch").addEventListener("click", async () => {
      if (!state.track || !state.torchSupported) return;
      state.torch = !state.torch;
      $("torch-state").textContent = state.torch ? "An" : "Aus";
      try {
        await state.track.applyConstraints({ advanced: [{ torch: state.torch }] });
        $("btn-torch").classList.toggle("is-on", state.torch);
      } catch (err) {
        toast("Licht wird nicht unterstützt");
      }
    });
    $("btn-more").addEventListener("click", () => {
      els.more.hidden = false;
    });
    $("btn-more-close").addEventListener("click", () => {
      els.more.hidden = true;
    });
    $("btn-level-enable").addEventListener("click", () => {
      requestLevelPermission();
      els.more.hidden = true;
    });
    $("btn-ev").addEventListener("click", () => {
      els.more.hidden = true;
      els.evSheet.hidden = !els.evSheet.hidden;
    });
    els.autoZoomPill.addEventListener("click", () => {
      if (state.capturing) return;
      state.autoZoomPaused = true;
      state.autoZoom = false;
      state.autoZoomReady = false;
      applyZoomVisual();
      setHint("Auto-Zoom aus · Auslösen ohne Zoom");
      haptic();
    });
    $("ev-slider").addEventListener("input", () => {
      state.ev = Number($("ev-slider").value) / 10;
      applyEvPreview();
    });
    document.querySelectorAll(".zoom-btn").forEach((btn) => {
      btn.addEventListener("click", () => setZoom(Number(btn.dataset.zoom), true));
    });
    $("btn-flip").addEventListener("click", async () => {
      state.facing = state.facing === "environment" ? "user" : "environment";
      $("facing-label").textContent = state.facing === "user" ? "Vorne" : "Hinten";
      els.more.hidden = true;
      if (!state.usingSample) {
        try {
          await startCamera({ force: true });
        } catch (err) {
          loadSample(state.sampleIndex);
        }
      }
    });
    $("mode-photo").addEventListener("click", () => setMode("photo"));
    $("mode-video").addEventListener("click", () => setMode("video"));
    els.shutter.addEventListener("click", onShutter);
    els.scan.addEventListener("click", scanScene);
    $("btn-gallery-fallback").addEventListener("click", () => $("file-gallery").click());
    $("btn-open-gallery").addEventListener("click", () => $("file-gallery").click());
    $("btn-next-sample").addEventListener("click", () => loadSample(state.sampleIndex + 1));
    $("file-gallery").addEventListener("change", onGallery);
    $("btn-ghost").addEventListener("click", () => {
      state.ghostOn = !state.ghostOn;
      $("ghost-state").textContent = state.ghostOn ? "An" : "Aus";
      $("ghost-opacity-row").hidden = !state.ghostOn;
      els.ghost.hidden = !state.ghostOn || !els.ghost.src;
    });
    $("btn-pick-ghost").addEventListener("click", () => $("file-ghost").click());
    $("file-ghost").addEventListener("change", onGhost);
    $("ghost-opacity").addEventListener("input", () => {
      els.ghost.style.opacity = String(Number($("ghost-opacity").value) / 100);
      $("ghost-opacity").parentElement.querySelector("em").textContent = $("ghost-opacity").value;
    });
    $("btn-last").addEventListener("click", () => {
      if (state.lastVideo && state.mode === "video") openReview();
      else if (state.capture) openEditor(state.capture);
      else $("file-gallery").click();
    });

    document.querySelectorAll("#view-editor .tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll("#view-editor .tab").forEach((t) => t.classList.remove("is-active"));
        tab.classList.add("is-active");
        ["looks", "adjust", "fx", "frames"].forEach((name) => {
          $("panel-" + name).hidden = tab.dataset.tab !== name;
        });
      });
    });

    const bindSlider = (id, obj, key, after) => {
      $(id).addEventListener("input", () => {
        obj()[key] = Number($(id).value);
        $(id).parentElement.querySelector("em").textContent = $(id).value;
        renderEditor();
      });
      $(id).addEventListener("change", () => {
        pushHistory();
        if (after) after();
      });
    };
    bindSlider("adj-exposure", () => state.adjust, "exposure");
    bindSlider("adj-contrast", () => state.adjust, "contrast");
    bindSlider("adj-highlights", () => state.adjust, "highlights");
    bindSlider("adj-shadows", () => state.adjust, "shadows");
    bindSlider("adj-warmth", () => state.adjust, "warmth");
    bindSlider("adj-sat", () => state.adjust, "sat");
    bindSlider("adj-fade", () => state.adjust, "fade");
    bindSlider("adj-grain", () => state.adjust, "grain");
    bindSlider("fx-grain", () => state.fx, "grain");
    bindSlider("fx-halation", () => state.fx, "halation");
    bindSlider("fx-vignette", () => state.fx, "vignette");
    bindSlider("fx-leak", () => state.fx, "leak");

    $("btn-auto").addEventListener("click", () => {
      if (state.autoOn) {
        state.autoOn = false;
        state.look = "Original";
        state.lookMix = 1;
        state.adjust = FramedLooks.defaultAdjust();
        state.fx = FramedLooks.defaultFx();
        $("btn-auto").classList.remove("is-on");
        $("auto-summary").hidden = true;
        syncAdjustUi();
        buildLookStrip();
        renderEditor();
        pushHistory();
        return;
      }
      const result = FramedLooks.analyzeAuto(state.capture);
      state.autoOn = true;
      state.look = result.look;
      state.lookMix = result.mix;
      state.adjust = result.adjust;
      state.fx = result.fx;
      $("btn-auto").classList.add("is-on");
      $("auto-summary").hidden = false;
      $("auto-summary").textContent = result.summary + " · Look " + result.look;
      syncAdjustUi();
      buildLookStrip();
      renderEditor();
      pushHistory();
      haptic();
    });

    const photo = document.querySelector("#print-wrap .print-photo");
    const holdStart = () => {
      state.comparing = true;
      renderEditor(true);
    };
    const holdEnd = () => {
      state.comparing = false;
      renderEditor();
    };
    photo.addEventListener("pointerdown", holdStart);
    photo.addEventListener("pointerup", holdEnd);
    photo.addEventListener("pointerleave", holdEnd);

    $("btn-save").addEventListener("click", savePhoto);
    $("btn-delete").addEventListener("click", () => {
      els.editor.hidden = true;
      els.camera.hidden = false;
      resumeCameraIfNeeded();
      if (state.coach) {
        placeSubject(state.coach.box, state.coach.label, state.custom);
        startTracking();
        armAutoZoom(state.coach);
      }
    });
    $("btn-undo").addEventListener("click", () => {
      if (state.history.length < 2) return;
      state.future.push(state.history.pop());
      restoreState(state.history[state.history.length - 1]);
    });
    $("btn-redo").addEventListener("click", () => {
      if (!state.future.length) return;
      const next = state.future.pop();
      state.history.push(next);
      restoreState(next);
    });
    $("btn-review-delete").addEventListener("click", () => {
      cancelAnimationFrame(state.reviewRaf);
      els.review.hidden = true;
      els.camera.hidden = false;
      resumeCameraIfNeeded();
    });
    $("btn-review-play").addEventListener("click", () => {
      $("review-video").play();
    });
    $("btn-review-save").addEventListener("click", saveVideo);

    window.addEventListener("resize", () => {
      if (state.coach) placeSubject(state.coach.box, state.coach.label, state.custom);
    });
  }

  function setMode(mode) {
    if (state.recording) stopRecording();
    state.mode = mode;
    $("mode-photo").classList.toggle("is-active", mode === "photo");
    $("mode-video").classList.toggle("is-active", mode === "video");
    $("mode-photo").setAttribute("aria-selected", mode === "photo" ? "true" : "false");
    $("mode-video").setAttribute("aria-selected", mode === "video" ? "true" : "false");
    els.shutter.classList.toggle("is-video", mode === "video");
    els.shutter.setAttribute("aria-label", mode === "video" ? "Aufnehmen" : "Auslösen");
    $("mode-status").textContent = mode === "video" ? "Video" : "Foto";
    if (mode === "video" && GRID_MODES[state.grid].id !== "video") {
      state.grid = GRID_MODES.findIndex((g) => g.id === "video");
    }
    if (mode === "photo" && GRID_MODES[state.grid].id === "video") {
      state.grid = 0;
    }
    applyGrid();
    resumeCameraIfNeeded();
    if (!state.coach) setHint("Tippe ✦ für den KI-Modus");
  }

  function onGallery(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      rememberThumb(canvas.toDataURL("image/jpeg", 0.7));
      openEditor(canvas);
    };
    img.src = URL.createObjectURL(file);
    els.more.hidden = true;
  }

  function onGhost(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    els.ghost.src = URL.createObjectURL(file);
    state.ghostOn = true;
    els.ghost.hidden = false;
    els.ghost.style.opacity = String(Number($("ghost-opacity").value) / 100);
    $("ghost-state").textContent = "An";
    $("ghost-opacity-row").hidden = false;
  }

  function registerSw() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resumeCameraIfNeeded();
  });
  window.addEventListener("pageshow", () => {
    resumeCameraIfNeeded();
  });

  applyFinderAspect();
  applyGrid();
  applyEvPreview();
  updateHorizon();
  bindDraw();
  bindUi();
  registerSw();
  bootApp();
})();
