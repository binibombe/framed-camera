(function (global) {
  const COCO_DE = {
    person: "Person",
    bicycle: "Fahrrad",
    car: "Auto",
    motorcycle: "Motorrad",
    bus: "Bus",
    truck: "LKW",
    bird: "Vogel",
    cat: "Katze",
    dog: "Hund",
    horse: "Pferd",
    backpack: "Rucksack",
    umbrella: "Schirm",
    handbag: "Tasche",
    bottle: "Flasche",
    cup: "Tasse",
    chair: "Stuhl",
    "potted plant": "Pflanze",
    bench: "Bank",
    "traffic light": "Ampel",
    "stop sign": "Schild",
    boat: "Boot",
    kite: "Drachen",
    skateboard: "Skateboard",
    surfboard: "Surfbrett",
    "tennis racket": "Schläger",
  };

  let detector = null;
  let detectorPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === "1") resolve();
        else existing.addEventListener("load", () => resolve(), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => {
        s.dataset.loaded = "1";
        resolve();
      };
      s.onerror = () => reject(new Error("script"));
      document.head.appendChild(s);
    });
  }

  function loadDetector() {
    if (detector) return Promise.resolve(detector);
    if (detectorPromise) return detectorPromise;
    detectorPromise = (async () => {
      try {
        await loadScript("./vendor/tf.min.js");
        await loadScript("./vendor/coco-ssd.min.js");
        if (!window.cocoSsd) return null;
        detector = await window.cocoSsd.load({
          base: "lite_mobilenet_v2",
          modelUrl: "./vendor/coco/model.json",
        });
        return detector;
      } catch (err) {
        detectorPromise = null;
        return null;
      }
    })();
    return detectorPromise;
  }

  function grabFrame(source, maxW) {
    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const scale = Math.min(1, maxW / sw);
    const w = Math.max(32, Math.round(sw * scale));
    const h = Math.max(32, Math.round(sh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, w, h);
    return { canvas, ctx, w, h, image: ctx.getImageData(0, 0, w, h) };
  }

  function saliency(frame) {
    const { w, h, image } = frame;
    const d = image.data;
    const n = w * h;
    const lum = new Float32Array(n);
    const sat = new Float32Array(n);
    const score = new Float32Array(n);
    let meanR = 0, meanG = 0, meanB = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      lum[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      sat[p] = max === 0 ? 0 : (max - min) / max;
      meanR += r; meanG += g; meanB += b;
    }
    meanR /= n; meanG /= n; meanB /= n;

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const gx = lum[p + 1] - lum[p - 1];
        const gy = lum[p + w] - lum[p - w];
        const edge = Math.min(1, Math.hypot(gx, gy) / 48);
        const i = p * 4;
        const color =
          Math.hypot(d[i] - meanR, d[i + 1] - meanG, d[i + 2] - meanB) / 180;
        const local =
          Math.abs(lum[p] - (lum[p - 1] + lum[p + 1] + lum[p - w] + lum[p + w]) / 4) / 40;
        let s = edge * 0.38 + Math.min(1, color) * 0.28 + sat[p] * 0.2 + Math.min(1, local) * 0.14;
        const isSky =
          y < h * 0.42 &&
          d[i + 2] > d[i] + 12 &&
          d[i + 2] > d[i + 1] &&
          sat[p] < 0.45 &&
          edge < 0.22;
        if (isSky) s *= 0.18;
        const cx = (x / w - 0.5) * 2;
        const cy = (y / h - 0.5) * 2;
        s *= 1.05 - 0.18 * (cx * cx + cy * cy);
        score[p] = s;
      }
    }

    const values = Array.from(score).sort((a, b) => a - b);
    const thresh = values[Math.floor(values.length * 0.78)] || 0.2;
    const seen = new Uint8Array(n);
    const boxes = [];
    const stack = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const start = y * w + x;
        if (seen[start] || score[start] < thresh) continue;
        let minX = x, maxX = x, minY = y, maxY = y, sum = 0, count = 0;
        let rSum = 0, gSum = 0, bSum = 0, satSum = 0;
        stack.length = 0;
        stack.push(start);
        seen[start] = 1;
        while (stack.length) {
          const p = stack.pop();
          const px = p % w;
          const py = (p / w) | 0;
          sum += score[p];
          count++;
          const i = p * 4;
          rSum += d[i]; gSum += d[i + 1]; bSum += d[i + 2];
          satSum += sat[p];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          const neigh = [p - 1, p + 1, p - w, p + w];
          for (let k = 0; k < 4; k++) {
            const q = neigh[k];
            if (q < 0 || q >= n || seen[q] || score[q] < thresh) continue;
            seen[q] = 1;
            stack.push(q);
          }
        }
        if (count < n * 0.012) continue;
        const bw = (maxX - minX + 1) / w;
        const bh = (maxY - minY + 1) / h;
        if (bw * bh > 0.82) continue;
        const cx = (minX + maxX) / 2 / w;
        const cy = (minY + maxY) / 2 / h;
        const thirds =
          1 -
          Math.min(
            Math.hypot(cx - 1 / 3, cy - 1 / 3),
            Math.hypot(cx - 2 / 3, cy - 1 / 3),
            Math.hypot(cx - 1 / 3, cy - 2 / 3),
            Math.hypot(cx - 2 / 3, cy - 2 / 3)
          );
        const area = bw * bh;
        const rank = (sum / count) * (0.55 + thirds * 0.45) * (area < 0.08 ? 0.8 : 1) * (area > 0.55 ? 0.7 : 1);
        boxes.push({
          x: minX / w,
          y: minY / h,
          w: bw,
          h: bh,
          rank,
          r: rSum / count,
          g: gSum / count,
          b: bSum / count,
          sat: satSum / count,
        });
      }
    }
    boxes.sort((a, b) => b.rank - a.rank);
    return boxes[0] || {
      x: 0.28, y: 0.28, w: 0.44, h: 0.4, rank: 0.2, r: 120, g: 120, b: 120, sat: 0.2,
    };
  }

  function labelFromColor(box) {
    const purple = box.b > 95 && box.r > 80 && box.b + 8 >= box.g && box.sat > 0.2;
    const warmBloom = box.sat > 0.34 && box.r > 160 && box.g > 80 && box.b < 110;
    if (purple || warmBloom) return "Blüte";
    if (box.g > box.r + 8 && box.g > box.b) return "Baum";
    if (box.b > box.r && box.b > box.g && box.sat < 0.3) return "Landschaft";
    if (Math.abs(box.r - box.g) < 12 && Math.abs(box.g - box.b) < 12) return "Struktur";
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
    if (area < 0.12) return "Kontrastreiches Motiv – auf 2x zoomen";
    if (!onThird) return "Auf Drittellinie ausrichten";
    if (area > 0.5) return "Etwas zurückgehen und Luft lassen";
    return "Motiv sitzt – Horizont halten";
  }

  function padBox(box) {
    const padX = Math.max(0.03, box.w * 0.08);
    const padY = Math.max(0.03, box.h * 0.08);
    const x = Math.max(0, box.x - padX);
    const y = Math.max(0, box.y - padY);
    return {
      x,
      y,
      w: Math.min(1 - x, box.w + padX * 2),
      h: Math.min(1 - y, box.h + padY * 2),
    };
  }

  async function detectObjects(source) {
    const model = await loadDetector();
    if (!model) return [];
    try {
      const preds = await model.detect(source, 8, 0.4);
      return preds.map((p) => ({
        label: COCO_DE[p.class] || p.class,
        score: p.score,
        x: p.bbox[0],
        y: p.bbox[1],
        w: p.bbox[2],
        h: p.bbox[3],
        raw: p.class,
      }));
    } catch (err) {
      return [];
    }
  }

  async function analyzeScene(source, options) {
    const level = !options || options.level !== false;
    const frame = grabFrame(source, 192);
    const sal = saliency(frame);
    let box = padBox(sal);
    let label = labelFromColor(sal);
    let sourceKind = "saliency";

    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const objects = options && options.skipDetect
      ? []
      : await Promise.race([
          detectObjects(source),
          new Promise((resolve) => setTimeout(() => resolve([]), 900)),
        ]);
    if (objects && objects.length) {
      objects.sort((a, b) => b.score * b.w * b.h - a.score * a.w * a.h);
      const best = objects[0];
      if (best.score >= 0.45) {
        box = padBox({
          x: best.x / sw,
          y: best.y / sh,
          w: best.w / sw,
          h: best.h / sh,
        });
        label = best.label;
        sourceKind = "detect";
      }
    }

    return {
      box,
      label,
      tip: tipFor(box, level),
      source: sourceKind,
    };
  }

  global.FramedAnalyze = { analyzeScene, loadDetector };
})(window);
