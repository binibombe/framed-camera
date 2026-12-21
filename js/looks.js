(function (global) {
  const LOOKS = {
    Original: {
      matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      contrast: 1,
      sat: 1,
      fade: 0,
      grain: 0,
      lift: [0, 0, 0],
      gain: [1, 1, 1],
      shadow: [0, 0, 0],
      highlight: [0, 0, 0],
      rolloff: 0,
    },
    CINE: {
      matrix: [1.06, -0.04, -0.02, -0.03, 1.02, 0.01, -0.04, 0.02, 1.08],
      contrast: 1.16,
      sat: 0.9,
      fade: 0.035,
      grain: 0.07,
      lift: [-0.01, 0.0, 0.015],
      gain: [1.03, 1.0, 0.96],
      shadow: [-0.02, 0.01, 0.04],
      highlight: [0.04, 0.015, -0.02],
      rolloff: 0.18,
    },
    HONEY: {
      matrix: [1.08, 0.03, -0.04, 0.02, 1.02, -0.02, -0.03, 0.01, 0.9],
      contrast: 0.96,
      sat: 1.08,
      fade: 0.02,
      grain: 0.05,
      lift: [0.02, 0.012, -0.01],
      gain: [1.06, 1.02, 0.9],
      shadow: [0.03, 0.015, -0.02],
      highlight: [0.05, 0.03, -0.01],
      rolloff: 0.12,
    },
    SIENNA: {
      matrix: [1.1, 0.02, -0.05, 0.03, 0.98, -0.02, -0.02, 0.0, 0.88],
      contrast: 1.08,
      sat: 0.92,
      fade: 0.07,
      grain: 0.09,
      lift: [0.025, 0.01, -0.005],
      gain: [1.05, 0.98, 0.88],
      shadow: [0.04, 0.01, -0.02],
      highlight: [0.03, 0.01, -0.03],
      rolloff: 0.14,
    },
    ARC: {
      matrix: [0.99, 0.005, 0.005, -0.01, 1.02, 0.01, -0.005, 0.015, 1.04],
      contrast: 1.1,
      sat: 1.05,
      fade: 0.01,
      grain: 0.035,
      lift: [-0.004, 0.0, 0.006],
      gain: [0.99, 1.01, 1.03],
      shadow: [-0.01, 0.0, 0.02],
      highlight: [0.008, 0.012, 0.018],
      rolloff: 0.08,
    },
    MONO: {
      matrix: [0.28, 0.62, 0.1, 0.28, 0.62, 0.1, 0.28, 0.62, 0.1],
      contrast: 1.18,
      sat: 0,
      fade: 0.02,
      grain: 0.1,
      lift: [0, 0, 0],
      gain: [1, 1, 1],
      shadow: [0, 0, 0],
      highlight: [0, 0, 0],
      rolloff: 0.12,
    },
  };

  const LOOK_ORDER = ["Original", "CINE", "HONEY", "SIENNA", "ARC", "MONO"];
  const FRAMES = [
    { id: "none", label: "Ohne" },
    { id: "white", label: "Weiß" },
    { id: "paper", label: "Papier" },
    { id: "black", label: "Schwarz" },
    { id: "film", label: "Filmstreifen" },
    { id: "specs", label: "Specs" },
  ];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sCurve(x, contrast) {
    const c = clamp(contrast, 0.4, 1.8);
    const t = clamp(x, 0, 1);
    const shaped = t < 0.5 ? 0.5 * Math.pow(t * 2, c) : 1 - 0.5 * Math.pow((1 - t) * 2, c);
    return clamp(shaped, 0, 1);
  }

  function highlightRoll(x, amount) {
    const v = clamp(x, 0, 1);
    if (amount <= 0 || v < 0.72) return v;
    const t = (v - 0.72) / 0.28;
    return 0.72 + (1 - Math.pow(1 - t, 1 + amount * 1.8)) * 0.28 * (1 - amount * 0.18);
  }

  function hashNoise(x, y, seed) {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function defaultAdjust() {
    return {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      warmth: 0,
      sat: 0,
      fade: 0,
      grain: 0,
    };
  }

  function defaultFx() {
    return { grain: 10, halation: 10, vignette: 12, leak: 0 };
  }

  function applyGrade(imageData, lookName, adjust, fx, lookMix) {
    const look = LOOKS[lookName] || LOOKS.Original;
    const mix = lookMix == null ? 1 : clamp(lookMix, 0, 1);
    const data = imageData.data;
    const w = imageData.width;
    const h = imageData.height;
    const exp = Math.pow(2, (adjust.exposure || 0) / 50);
    const contrast = look.contrast * (1 + (adjust.contrast || 0) / 140);
    const sat = Math.max(0, look.sat * (1 + (adjust.sat || 0) / 100));
    const warmth = (adjust.warmth || 0) / 100;
    const fade = clamp(look.fade + (adjust.fade || 0) / 180, 0, 0.35);
    const grainAmt = clamp(look.grain * mix + (adjust.grain || 0) / 220 + (fx.grain || 0) / 280, 0, 0.45);
    const hi = (adjust.highlights || 0) / 100;
    const sh = (adjust.shadows || 0) / 100;
    const m = look.matrix;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let r = data[i] / 255;
        let g = data[i + 1] / 255;
        let b = data[i + 2] / 255;

        r *= exp;
        g *= exp;
        b *= exp;

        r *= 1 + warmth * 0.18;
        b *= 1 - warmth * 0.18;

        const lr = m[0] * r + m[1] * g + m[2] * b;
        const lg = m[3] * r + m[4] * g + m[5] * b;
        const lb = m[6] * r + m[7] * g + m[8] * b;
        r = lerp(r, lr, mix);
        g = lerp(g, lg, mix);
        b = lerp(b, lb, mix);

        r = r * lerp(1, look.gain[0], mix) + look.lift[0] * mix;
        g = g * lerp(1, look.gain[1], mix) + look.lift[1] * mix;
        b = b * lerp(1, look.gain[2], mix) + look.lift[2] * mix;

        let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum > 0.62) {
          const t = (lum - 0.62) / 0.38;
          r += look.highlight[0] * mix * t + hi * 0.18 * t;
          g += look.highlight[1] * mix * t + hi * 0.18 * t;
          b += look.highlight[2] * mix * t + hi * 0.18 * t;
        } else {
          const t = 1 - lum / 0.62;
          r += look.shadow[0] * mix * t + sh * 0.2 * t;
          g += look.shadow[1] * mix * t + sh * 0.2 * t;
          b += look.shadow[2] * mix * t + sh * 0.2 * t;
        }

        r = sCurve(highlightRoll(clamp(r, 0, 1.4), look.rolloff * mix), contrast);
        g = sCurve(highlightRoll(clamp(g, 0, 1.4), look.rolloff * mix), contrast);
        b = sCurve(highlightRoll(clamp(b, 0, 1.4), look.rolloff * mix), contrast);

        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = lum + (r - lum) * sat;
        g = lum + (g - lum) * sat;
        b = lum + (b - lum) * sat;

        r = fade + r * (1 - fade);
        g = fade + g * (1 - fade);
        b = fade + b * (1 - fade);

        if (grainAmt > 0) {
          const n = (hashNoise(x, y, 1.7) - 0.5) * grainAmt * (0.35 + lum * 0.8);
          r += n;
          g += n;
          b += n;
        }

        data[i] = clamp(r, 0, 1) * 255;
        data[i + 1] = clamp(g, 0, 1) * 255;
        data[i + 2] = clamp(b, 0, 1) * 255;
      }
    }
    return imageData;
  }

  function applyHalation(ctx, amount) {
    if (!amount) return;
    const { width, height } = ctx.canvas;
    const src = ctx.getImageData(0, 0, width, height);
    const glow = ctx.createImageData(width, height);
    const s = src.data;
    const g = glow.data;
    for (let i = 0; i < s.length; i += 4) {
      const lum = (0.2126 * s[i] + 0.7152 * s[i + 1] + 0.0722 * s[i + 2]) / 255;
      const t = Math.max(0, (lum - 0.82) / 0.18);
      g[i] = 255 * t;
      g[i + 1] = 168 * t;
      g[i + 2] = 92 * t;
      g[i + 3] = 255 * t;
    }
    const tmp = document.createElement("canvas");
    tmp.width = width;
    tmp.height = height;
    const tctx = tmp.getContext("2d");
    tctx.putImageData(glow, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = clamp(amount / 100, 0, 1) * 0.55;
    ctx.filter = "blur(" + Math.max(2, Math.round(width / 180)) + "px)";
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  function applyVignette(ctx, amount) {
    if (!amount) return;
    const { width, height } = ctx.canvas;
    const grd = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(0,0,0," + clamp(amount / 100, 0, 1) * 0.55 + ")");
    ctx.save();
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  function applyLeak(ctx, amount) {
    if (!amount) return;
    const { width, height } = ctx.canvas;
    const a = clamp(amount / 100, 0, 1);
    const grd = ctx.createLinearGradient(0, 0, width * 0.7, height);
    grd.addColorStop(0, "rgba(255, 92, 48," + 0.0 + ")");
    grd.addColorStop(0.35, "rgba(255, 140, 64," + 0.22 * a + ")");
    grd.addColorStop(0.7, "rgba(255, 64, 120," + 0.12 * a + ")");
    grd.addColorStop(1, "rgba(255, 210, 90," + 0.18 * a + ")");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  function renderToCanvas(source, canvas, lookName, adjust, fx, lookMix) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = source.width || source.videoWidth;
    canvas.height = source.height || source.videoHeight;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyGrade(image, lookName, adjust, fx, lookMix);
    ctx.putImageData(image, 0, 0);
    applyHalation(ctx, fx.halation);
    applyVignette(ctx, fx.vignette);
    applyLeak(ctx, fx.leak);
    return canvas;
  }

  function analyzeAuto(source) {
    const canvas = document.createElement("canvas");
    const maxSide = 240;
    const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let rSum = 0, gSum = 0, bSum = 0, lumSum = 0, satSum = 0;
    let clipHi = 0, clipLo = 0, n = 0;
    const hist = new Array(32).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      rSum += r; gSum += g; bSum += b; lumSum += lum;
      satSum += max === 0 ? 0 : (max - min) / max;
      if (lum > 248) clipHi++;
      if (lum < 8) clipLo++;
      hist[Math.min(31, lum >> 3)]++;
      n++;
    }
    const avgR = rSum / n, avgG = gSum / n, avgB = bSum / n;
    const avgLum = lumSum / n;
    const avgSat = satSum / n;
    const gray = (avgR + avgG + avgB) / 3;
    const warmthCast = (avgR - avgB) / 255;
    let p10 = 0, p90 = 31, acc = 0;
    for (let i = 0; i < 32; i++) {
      acc += hist[i];
      if (acc / n >= 0.1 && p10 === 0) p10 = i;
      if (acc / n >= 0.9) { p90 = i; break; }
    }
    const exposure = clamp(((128 - avgLum) / 128) * 42, -28, 32);
    const contrast = clamp((16 - (p90 - p10)) * 1.1, -6, 12);
    const highlights = clipHi / n > 0.03 ? -14 : avgLum > 170 ? -8 : 2;
    const shadows = clipLo / n > 0.04 ? 12 : avgLum < 80 ? 8 : 2;
    const warmth = clamp(-warmthCast * 40, -16, 16);
    const sat = avgSat < 0.22 ? 10 : avgSat > 0.48 ? -4 : 6;
    let look = "CINE";
    if (avgSat < 0.16) look = "MONO";
    else if (warmthCast > 0.08 && avgLum > 110) look = "HONEY";
    else if (warmthCast > 0.04) look = "SIENNA";
    else if (avgSat > 0.42 && avgLum > 120) look = "ARC";
    const mix = look === "MONO" ? 0.92 : 0.55;
    return {
      look,
      mix,
      adjust: {
        exposure: Math.round(exposure),
        contrast: Math.round(contrast),
        highlights: Math.round(highlights),
        shadows: Math.round(shadows),
        warmth: Math.round(warmth),
        sat: Math.round(sat),
        fade: 4,
        grain: 2,
      },
      fx: { grain: 4, halation: 4, vignette: 8, leak: 0 },
      summary:
        "Belichtung " +
        (exposure >= 0 ? "+" : "") +
        (exposure / 50).toFixed(1) +
        " · Kontrast " +
        (contrast >= 0 ? "+" : "") +
        Math.round(contrast) +
        " · Wärme optimiert",
      stats: { avgLum, avgSat, gray, clipHi: clipHi / n, clipLo: clipLo / n },
    };
  }

  global.FramedLooks = {
    LOOKS,
    LOOK_ORDER,
    FRAMES,
    defaultAdjust,
    defaultFx,
    applyGrade,
    renderToCanvas,
    analyzeAuto,
  };
})(window);
