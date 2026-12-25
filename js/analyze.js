(function (global) {
  const W = 160;
  const H = 120;

  function sourceReady(source) {
    if (!source) return false;
    if (source.tagName === "VIDEO") {
      return source.readyState >= 2 && source.videoWidth > 0 && source.videoHeight > 0;
    }
    if (source.tagName === "IMG") {
      return source.complete && source.naturalWidth > 0;
    }
    return (source.width || source.videoWidth || 0) > 0;
  }

  function visibleCrop(source) {
    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const finder = document.getElementById("finder");
    const fw = finder ? finder.clientWidth : sw;
    const fh = finder ? finder.clientHeight : sh;
    const scale = Math.max(fw / sw, fh / sh);
    const vw = Math.min(sw, fw / scale);
    const vh = Math.min(sh, fh / scale);
    const zoom = Math.max(1, Number(source.dataset.zoom || 1));
    const panX = Number(source.dataset.panX || 0);
    const panY = Number(source.dataset.panY || 0);
    const zw = vw / zoom;
    const zh = vh / zoom;
    let sx = (sw - vw) / 2 + (vw - zw) / 2 - (panX / Math.max(1, fw)) * zw;
    let sy = (sh - vh) / 2 + (vh - zh) / 2 - (panY / Math.max(1, fh)) * zh;
    sx = Math.max(0, Math.min(sw - zw, sx));
    sy = Math.max(0, Math.min(sh - zh, sy));
    return { sx, sy, vw: zw, vh: zh };
  }

  function grabFrame(source) {
    const crop = visibleCrop(source);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, crop.sx, crop.sy, crop.vw, crop.vh, 0, 0, W, H);
    return ctx.getImageData(0, 0, W, H);
  }

  function labelFromColor(box) {
    const purple = box.b > box.g + 30 && box.b > box.r + 12 && box.sat > 0.22;
    const warmBloom = box.r > box.g + 35 && box.r > box.b + 40 && box.sat > 0.4;
    if (purple || warmBloom) return "Blüte";
    if (box.g > box.r + 10 && box.g > box.b + 4) return "Baum";
    if (box.b >= box.r - 6 && box.sat < 0.36) return "Landschaft";
    if (Math.abs(box.r - box.g) < 14 && Math.abs(box.g - box.b) < 14) return "Struktur";
    return "Motiv";
  }

  function tipFor(box, level) {
    const area = box.w * box.h;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const onThird =
      Math.min(Math.abs(cx - 1 / 3), Math.abs(cx - 2 / 3)) < 0.08 ||
      Math.min(Math.abs(cy - 1 / 3), Math.abs(cy - 2 / 3)) < 0.08;
    if (!level) return "Kamera gerade halten";
    if (area < 0.1) return "Kontrastreiches Motiv – auf 2x zoomen";
    if (!onThird) return "Auf Drittellinie ausrichten";
    if (area > 0.52) return "Etwas zurückgehen und Luft lassen";
    return "Motiv sitzt – Horizont halten";
  }

  function padBox(box) {
    const padX = Math.max(0.02, box.w * 0.06);
    const padY = Math.max(0.02, box.h * 0.06);
    const x = Math.max(0, box.x - padX);
    const y = Math.max(0, box.y - padY);
    return {
      x,
      y,
      w: Math.min(1 - x, box.w + padX * 2),
      h: Math.min(1 - y, box.h + padY * 2),
    };
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function regionAround(mass, lum, data, sat, cx, cy, radius) {
    let minX = W;
    let minY = H;
    let maxX = 0;
    let maxY = 0;
    let count = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let satSum = 0;
    const x0 = Math.max(1, Math.floor(cx - radius));
    const x1 = Math.min(W - 2, Math.ceil(cx + radius));
    const y0 = Math.max(1, Math.floor(cy - radius));
    const y1 = Math.min(H - 2, Math.ceil(cy + radius));
    let peak = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) peak = Math.max(peak, mass[y * W + x]);
    }
    const cut = peak * 0.58;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = y * W + x;
        if (mass[p] < cut) continue;
        count++;
        const i = p * 4;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        satSum += sat[p];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (count < 18) {
      minX = clamp(cx - 18, 1, W - 20);
      maxX = minX + 36;
      minY = clamp(cy - 16, 1, H - 18);
      maxY = minY + 32;
      count = 1;
      rSum = 120;
      gSum = 120;
      bSum = 120;
      satSum = 0.2;
    }
    return {
      x: minX / W,
      y: minY / H,
      w: (maxX - minX + 1) / W,
      h: (maxY - minY + 1) / H,
      r: rSum / count,
      g: gSum / count,
      b: bSum / count,
      sat: satSum / count,
      peak,
    };
  }

  function findSubjects(image) {
    const d = image.data;
    const n = W * H;
    const lum = new Float32Array(n);
    const sat = new Float32Array(n);
    const mass = new Float32Array(n);
    let meanR = 0;
    let meanG = 0;
    let meanB = 0;

    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      lum[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      sat[p] = max === 0 ? 0 : (max - min) / max;
      meanR += r;
      meanG += g;
      meanB += b;
    }
    meanR /= n;
    meanG /= n;
    meanB /= n;

    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        const gx = lum[p + 1] - lum[p - 1];
        const gy = lum[p + W] - lum[p - W];
        const edge = Math.min(1, Math.hypot(gx, gy) / 42);
        const i = p * 4;
        const color = Math.min(1, Math.hypot(d[i] - meanR, d[i + 1] - meanG, d[i + 2] - meanB) / 150);
        const purple = d[i + 2] > d[i + 1] + 8 && d[i] + 12 > d[i + 1] ? 0.42 : 0;
        const bloom = d[i] > d[i + 1] + 30 && d[i] > d[i + 2] + 30 ? 0.28 : 0;
        let s = sat[p] * 0.42 + color * 0.28 + edge * 0.08 + purple + bloom;
        const smooth = edge < 0.16;
        const blueSky = d[i + 2] > d[i] + 6 && d[i + 2] >= d[i + 1] - 6 && sat[p] < 0.42;
        const brightSky = lum[p] > 150 && sat[p] < 0.34;
        const sky = y < H * 0.52 && smooth && (blueSky || brightSky || sat[p] < 0.22);
        if (sky) s *= 0.08;
        if (y < H * 0.5 && edge < 0.2) s *= 0.22;
        const cx = (x / W - 0.5) * 2;
        const cy = (y / H - 0.5) * 2;
        s *= 1.06 - 0.12 * (cx * cx + cy * cy);
        mass[p] = s;
      }
    }

    const subjects = [];
    const suppressed = new Uint8Array(n);
    for (let pass = 0; pass < 3; pass++) {
      let best = 0;
      let bx = W / 2;
      let by = H / 2;
      for (let y = 2; y < H - 2; y++) {
        for (let x = 2; x < W - 2; x++) {
          const p = y * W + x;
          if (suppressed[p]) continue;
          const local =
            (mass[p] + mass[p - 1] + mass[p + 1] + mass[p - W] + mass[p + W]) / 5;
          if (local > best) {
            best = local;
            bx = x;
            by = y;
          }
        }
      }
      if (best < 0.12 && pass > 0) break;
      const region = regionAround(mass, lum, d, sat, bx, by, pass === 0 ? 38 : 28);
      if (region.w > 0.64 || region.h > 0.7) {
        region.w = Math.min(region.w, 0.56);
        region.h = Math.min(region.h, 0.58);
        region.x = clamp(bx / W - region.w / 2, 0, 1 - region.w);
        region.y = clamp(by / H - region.h / 2, 0, 1 - region.h);
      }
      if (region.h > 0.5) {
        region.y = clamp(region.y + (region.h - 0.48) * 0.35, 0, 0.52);
        region.h = 0.48;
      }
      let massSum = 0;
      let edgeSum = 0;
      let massCount = 0;
      const rx0 = Math.max(1, Math.floor(region.x * W));
      const ry0 = Math.max(1, Math.floor(region.y * H));
      const rx1 = Math.min(W - 2, Math.ceil((region.x + region.w) * W));
      const ry1 = Math.min(H - 2, Math.ceil((region.y + region.h) * H));
      for (let y = ry0; y <= ry1; y++) {
        for (let x = rx0; x <= rx1; x++) {
          const p = y * W + x;
          massSum += mass[p];
          edgeSum += Math.abs(lum[p + 1] - lum[p - 1]) + Math.abs(lum[p + W] - lum[p - W]);
          massCount++;
        }
      }
      const structure = Math.min(1.6, edgeSum / Math.max(1, massCount) / 16);
      region.peak = (massSum / Math.max(1, massCount)) * (0.35 + structure);
      subjects.push(region);
      const x0 = Math.max(0, Math.floor(region.x * W) - 4);
      const y0 = Math.max(0, Math.floor(region.y * H) - 4);
      const x1 = Math.min(W - 1, Math.ceil((region.x + region.w) * W) + 4);
      const y1 = Math.min(H - 1, Math.ceil((region.y + region.h) * H) + 4);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) suppressed[y * W + x] = 1;
      }
    }
    subjects.sort((a, b) => b.peak - a.peak);
    return subjects;
  }

  function analyzeScene(source, options) {
    const started = performance.now();
    if (!sourceReady(source)) {
      throw new Error("source-not-ready");
    }
    const level = !options || options.level !== false;
    const subjects = findSubjects(grabFrame(source)).map((raw) => {
      const box = padBox(raw);
      return {
        box,
        label: labelFromColor(raw),
        rank: raw.peak,
      };
    });
    const best = subjects[0];
    return {
      box: best.box,
      label: best.label,
      tip: tipFor(best.box, level),
      subjects,
      source: "canvas",
      ms: Math.round((performance.now() - started) * 10) / 10,
    };
  }

  global.FramedAnalyze = { analyzeScene, sourceReady };
})(window);
