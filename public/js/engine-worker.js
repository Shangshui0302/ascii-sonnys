// ASCII Sonnys — High-Performance Dedicated Web Worker Rendering Engine
// Implements: 6D Shape-Vector (Alex Harri), Sobel/DoG Edge-Aware (Acerola),
// Luminance+Dither (Floyd-Steinberg/Atkinson/Bayer4/Bayer8/IGN), 4x6 Patch Template,
// 2x4 Braille Sub-Pixel Matrix, Optimal Dual-Color Quadrant Mosaic, Structure-Tensor Flow Field,
// Sky/Flat-Region Protection, Focal ROI Sharpening, Color/Palette Engine, and Direct Pixel Blitter.

const STAGGERED_6 = [
  [0.28, 0.20],
  [0.72, 0.16],
  [0.28, 0.52],
  [0.72, 0.48],
  [0.28, 0.84],
  [0.72, 0.80],
];

// External directional sampling offsets around cell for Alex Harri directional contrast enhancement
const EXTERNAL_10 = [
  [0.28, -0.18], [0.72, -0.18], // top
  [-0.22, 0.20], [-0.22, 0.52], [-0.22, 0.84], // left
  [1.22, 0.16], [1.22, 0.48], [1.22, 0.80], // right
  [0.28, 1.18], [0.72, 1.18], // bottom
];

// Which external samples affect each of the 6 inner circles
const EXTERNAL_MAP = [
  [0, 2, 3], // top-left
  [1, 5, 6], // top-right
  [2, 3, 4], // mid-left
  [5, 6, 7], // mid-right
  [3, 4, 8], // bot-left
  [6, 7, 9], // bot-right
];

const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => (v + 0.5) / 16 - 0.5);

const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64 - 0.5);

let state = {
  srcPixels: null, // Uint8ClampedArray(outW * outH * 4)
  outW: 0,
  outH: 0,
  atlas: null,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function hexToRgb(hex) {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHueSat(r, g, b) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  if (d < 1e-4) return [0, 0];
  let h = 0;
  if (max === rf) h = ((gf - bf) / d) % 6;
  else if (max === gf) h = (bf - rf) / d + 2;
  else h = (rf - gf) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  const s = max > 0 ? d / max : 0;
  return [h, s];
}

function hueDistance(a, b) {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

function hash2D(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function ign(x, y) {
  return ((52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1)) % 1) - 0.5;
}

function preprocessImage(src, w, h, cfg) {
  const len = w * h;
  const rgb = new Uint8ClampedArray(len * 3);
  const luma = new Float32Array(len);

  const expMul = Math.pow(2, cfg.exposure || 0);
  const brightAdd = (cfg.brightness || 0) * 255;
  const contrast = cfg.contrast ?? 1.0;
  const gamma = cfg.gamma ?? 1.0;
  const invGamma = gamma > 0.01 ? 1 / gamma : 1;
  const shadows = cfg.shadows || 0;
  const highlights = cfg.highlights || 0;
  const sat = cfg.saturation ?? 1.0;
  const hueRad = ((cfg.hueShift || 0) * Math.PI) / 180;
  const cosH = Math.cos(hueRad);
  const sinH = Math.sin(hueRad);
  const posterize = cfg.posterize | 0;
  const lumaMode = cfg.lumaMode || 'rec709';

  for (let i = 0, p = 0, q = 0; i < len; i++, p += 4, q += 3) {
    let r = src[p] * expMul + brightAdd;
    let g = src[p + 1] * expMul + brightAdd;
    let b = src[p + 2] * expMul + brightAdd;

    // Contrast around 128
    r = (r - 128) * contrast + 128;
    g = (g - 128) * contrast + 128;
    b = (b - 128) * contrast + 128;

    // Normalize 0..1 for gamma / shadows / highlights
    r = clamp(r / 255, 0, 1);
    g = clamp(g / 255, 0, 1);
    b = clamp(b / 255, 0, 1);

    if (invGamma !== 1) {
      r = Math.pow(r, invGamma);
      g = Math.pow(g, invGamma);
      b = Math.pow(b, invGamma);
    }

    if (shadows !== 0 || highlights !== 0) {
      const y0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shW = (1 - y0) * (1 - y0);
      const hiW = y0 * y0;
      const shift = shadows * shW * 0.45 + highlights * hiW * 0.45;
      r = clamp(r + shift, 0, 1);
      g = clamp(g + shift, 0, 1);
      b = clamp(b + shift, 0, 1);
    }

    if (sat !== 1.0) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = clamp(gray + (r - gray) * sat, 0, 1);
      g = clamp(gray + (g - gray) * sat, 0, 1);
      b = clamp(gray + (b - gray) * sat, 0, 1);
    }

    if (hueRad !== 0) {
      const nr = r * (0.299 + 0.701 * cosH + 0.168 * sinH) + g * (0.587 - 0.587 * cosH + 0.330 * sinH) + b * (0.114 - 0.114 * cosH - 0.497 * sinH);
      const ng = r * (0.299 - 0.299 * cosH - 0.328 * sinH) + g * (0.587 + 0.413 * cosH + 0.035 * sinH) + b * (0.114 - 0.114 * cosH + 0.292 * sinH);
      const nb = r * (0.299 - 0.300 * cosH + 1.250 * sinH) + g * (0.587 - 0.588 * cosH - 1.050 * sinH) + b * (0.114 + 0.886 * cosH - 0.203 * sinH);
      r = clamp(nr, 0, 1);
      g = clamp(ng, 0, 1);
      b = clamp(nb, 0, 1);
    }

    if (posterize >= 2) {
      const steps = posterize - 1;
      r = Math.round(r * steps) / steps;
      g = Math.round(g * steps) / steps;
      b = Math.round(b * steps) / steps;
    }

    rgb[q] = clamp255(r * 255);
    rgb[q + 1] = clamp255(g * 255);
    rgb[q + 2] = clamp255(b * 255);

    let y;
    if (lumaMode === 'max') {
      y = Math.max(r, g, b);
    } else if (lumaMode === 'perceptual') {
      const lin = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      y = lin > 0.008856 ? 1.16 * Math.cbrt(lin) - 0.16 : 9.033 * lin;
    } else if (lumaMode === 'satboost') {
      const base = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      y = clamp(base + (mx - mn) * 0.22, 0, 1);
    } else {
      y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    luma[i] = y;
  }

  // Optional fast separable box denoise on luma
  if ((cfg.denoise || 0) > 0.05) {
    const k = clamp(cfg.denoise, 0, 1);
    const tmp = new Float32Array(len);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        tmp[row + x] = (luma[row + x - 1] + luma[row + x] * 2 + luma[row + x + 1]) * 0.25;
      }
      tmp[row] = luma[row];
      tmp[row + w - 1] = luma[row + w - 1];
    }
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const blur = (tmp[row - w + x] + tmp[row + x] * 2 + tmp[row + w + x]) * 0.25;
        luma[row + x] = luma[row + x] * (1 - k) + blur * k;
      }
    }
  }

  // Optional Unsharp Mask on luma (and boosted in ROI!)
  const sharpen = cfg.sharpen || 0;
  const roiOn = !!cfg.roiEnabled;
  if (sharpen > 0.01 || (roiOn && (cfg.roiSharpBoost || 0) > 0.01)) {
    const blurred = new Float32Array(len);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        blurred[row + x] =
          (luma[row - w + x] + luma[row + w + x] + luma[row + x - 1] + luma[row + x + 1] + luma[row + x] * 4) * 0.125;
      }
    }
    const rx = (cfg.roiX ?? 0.5) * w;
    const ry = (cfg.roiY ?? 0.5) * h;
    const rr = Math.max(1, (cfg.roiRadius ?? 0.14) * Math.min(w, h));
    const rr2 = rr * rr;
    const roiSharp = cfg.roiSharpBoost || 0;

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      const dy = y - ry;
      for (let x = 1; x < w - 1; x++) {
        let amt = sharpen;
        if (roiOn) {
          const dx = x - rx;
          const d2 = dx * dx + dy * dy;
          if (d2 < rr2 * 2.25) {
            const t = clamp(1 - Math.sqrt(d2) / (rr * 1.5), 0, 1);
            amt += roiSharp * t * t;
          }
        }
        const idx = row + x;
        luma[idx] = clamp(luma[idx] + (luma[idx] - blurred[idx]) * amt * 1.6, 0, 1);
      }
    }
  }

  return { rgb, luma };
}

function computeGradients(luma, w, h) {
  const len = w * h;
  const gx = new Float32Array(len);
  const gy = new Float32Array(len);
  const mag = new Float32Array(len);

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    const up = row - w;
    const dn = row + w;
    for (let x = 1; x < w - 1; x++) {
      const tl = luma[up + x - 1];
      const tc = luma[up + x];
      const tr = luma[up + x + 1];
      const ml = luma[row + x - 1];
      const mr = luma[row + x + 1];
      const bl = luma[dn + x - 1];
      const bc = luma[dn + x];
      const br = luma[dn + x + 1];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;
      const idx = row + x;
      gx[idx] = dx;
      gy[idx] = dy;
      mag[idx] = Math.hypot(dx, dy);
    }
  }
  return { gx, gy, mag };
}

function sampleCircleLuma(luma, w, h, cx, cy, radX, radY) {
  const x0 = clamp(Math.floor(cx - radX), 0, w - 1);
  const x1 = clamp(Math.ceil(cx + radX), 0, w - 1);
  const y0 = clamp(Math.floor(cy - radY), 0, h - 1);
  const y1 = clamp(Math.ceil(cy + radY), 0, h - 1);
  const invRx = 1 / Math.max(0.5, radX);
  const invRy = 1 / Math.max(0.5, radY);
  let sum = 0;
  let cnt = 0;
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) * invRy;
    const dy2 = dy * dy;
    if (dy2 > 1) continue;
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) * invRx;
      if (dx * dx + dy2 <= 1) {
        sum += luma[row + x];
        cnt++;
      }
    }
  }
  return cnt > 0 ? sum / cnt : luma[clamp(Math.round(cy), 0, h - 1) * w + clamp(Math.round(cx), 0, w - 1)];
}

function computeFgColor(r, g, b, cellLuma, cfg, paletteRgb, duoRgb) {
  const mode = cfg.colorMode || 'boosted';
  if (mode === 'original') {
    return [r, g, b];
  }
  if (mode === 'boosted') {
    const boost = cfg.fgBoost ?? 1.25;
    // Slight lift in dark tones + multiplier so characters gleam against dim bg
    const lift = 14;
    return [
      clamp255(r * boost + lift * (boost - 0.85)),
      clamp255(g * boost + lift * (boost - 0.85)),
      clamp255(b * boost + lift * (boost - 0.85)),
    ];
  }
  if (mode === 'mono') {
    const [mr, mg, mb] = duoRgb.mono;
    const factor = 0.25 + 0.85 * cellLuma;
    return [clamp255(mr * factor), clamp255(mg * factor), clamp255(mb * factor)];
  }
  if (mode === 'duotone') {
    const t = clamp(cellLuma, 0, 1);
    const [d, m, l] = duoRgb.stops;
    if (t < 0.5) {
      const u = t * 2;
      return [
        clamp255(d[0] + (m[0] - d[0]) * u),
        clamp255(d[1] + (m[1] - d[1]) * u),
        clamp255(d[2] + (m[2] - d[2]) * u),
      ];
    }
    const u = (t - 0.5) * 2;
    return [
      clamp255(m[0] + (l[0] - m[0]) * u),
      clamp255(m[1] + (l[1] - m[1]) * u),
      clamp255(m[2] + (l[2] - m[2]) * u),
    ];
  }
  if (mode === 'palette' && paletteRgb.length) {
    let best = paletteRgb[0];
    let bestD = Infinity;
    for (let i = 0; i < paletteRgb.length; i++) {
      const p = paletteRgb[i];
      const dr = r - p[0];
      const dg = g - p[1];
      const db = b - p[2];
      // Weighted perceptual RGB distance
      const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
      if (dist < bestD) {
        bestD = dist;
        best = p;
      }
    }
    return best;
  }
  return [r, g, b];
}

function renderFrame(cfg, animTime = 0, paletteHexes = []) {
  const { srcPixels, outW, outH, atlas } = state;
  if (!srcPixels || !atlas || !outW || !outH) return null;

  const t0 = performance.now();
  const { cellW, cellH } = atlas;
  const cols = Math.floor(outW / cellW);
  const rows = Math.floor(outH / cellH);
  const totalCells = cols * rows;

  const { rgb, luma } = preprocessImage(srcPixels, outW, outH, cfg);

  const needGrad =
    cfg.algorithm === 'sobel' ||
    cfg.algorithm === 'flow' ||
    cfg.skyMode !== 'normal' ||
    (cfg.animMode !== 'off' && cfg.animLockEdges);
  const grads = needGrad ? computeGradients(luma, outW, outH) : null;

  // Prepare color helpers
  const paletteRgb = (paletteHexes || []).map(hexToRgb);
  const duoRgb = {
    mono: hexToRgb(cfg.monoColor),
    stops: [hexToRgb(cfg.duotoneDark), hexToRgb(cfg.duotoneMid), hexToRgb(cfg.duotoneLight)],
  };
  const solidBg = hexToRgb(cfg.bgColor);
  const gradTop = hexToRgb(cfg.bgGradTop);
  const gradBot = hexToRgb(cfg.bgGradBottom);

  // Per-cell arrays
  const cellR = new Uint8Array(totalCells);
  const cellG = new Uint8Array(totalCells);
  const cellB = new Uint8Array(totalCells);
  const cellL = new Float32Array(totalCells);
  const cellSky = new Float32Array(totalCells);
  const cellRoi = new Float32Array(totalCells);
  const cellEdgeMag = new Float32Array(totalCells);

  const rxNorm = cfg.roiX ?? 0.415;
  const ryNorm = cfg.roiY ?? 0.38;
  const rrNorm = Math.max(0.02, cfg.roiRadius ?? 0.13);

  // Pass 1: Aggregate cell stats (mean color, mean luma, gradient, sky mask, ROI mask)
  for (let cy = 0; cy < rows; cy++) {
    const py0 = cy * cellH;
    const ny = (cy + 0.5) / rows;
    for (let cx = 0; cx < cols; cx++) {
      const px0 = cx * cellW;
      const nx = (cx + 0.5) / cols;
      const cIdx = cy * cols + cx;

      let sr = 0, sg = 0, sb = 0, sl = 0, smag = 0;
      const area = cellW * cellH;
      for (let dy = 0; dy < cellH; dy++) {
        const rowOff = (py0 + dy) * outW + px0;
        for (let dx = 0; dx < cellW; dx++) {
          const pIdx = rowOff + dx;
          const q = pIdx * 3;
          sr += rgb[q];
          sg += rgb[q + 1];
          sb += rgb[q + 2];
          sl += luma[pIdx];
          if (grads) smag += grads.mag[pIdx];
        }
      }
      const mr = sr / area;
      const mg = sg / area;
      const mb = sb / area;
      const ml = sl / area;
      const mmag = grads ? smag / area : 0;

      cellR[cIdx] = mr | 0;
      cellG[cIdx] = mg | 0;
      cellB[cIdx] = mb | 0;
      cellL[cIdx] = ml;
      cellEdgeMag[cIdx] = mmag;

      // ROI focal factor (keeps tiny characters crisp and immune to sky suppression!)
      let roiW = 0;
      if (cfg.roiEnabled) {
        const ddx = (nx - rxNorm) * (outW / outH);
        const ddy = ny - ryNorm;
        const dist = Math.hypot(ddx, ddy);
        if (dist < rrNorm * 1.4) {
          const t = clamp(1 - dist / (rrNorm * 1.4), 0, 1);
          roiW = t * t * (3 - 2 * t);
        }
      }
      cellRoi[cIdx] = roiW;

      // Sky / Flat-region mask
      if (cfg.skyMode !== 'normal' && grads) {
        const gTh = Math.max(0.005, cfg.skyGradThreshold ?? 0.08);
        let flat = clamp(1 - mmag / gTh, 0, 1);
        if (cfg.skyUseHueMask) {
          const [hue, sat] = rgbToHueSat(mr, mg, mb);
          const hd = hueDistance(hue, cfg.skyHueTarget ?? 218);
          const hRange = Math.max(5, cfg.skyHueRange ?? 40);
          const hMatch = clamp(1 - hd / hRange, 0, 1) * clamp((sat - 0.12) / 0.25, 0, 1);
          flat *= hMatch;
        }
        // Protect focal ROI from being suppressed as sky
        flat *= (1 - roiW * 0.92);
        cellSky[cIdx] = flat;
      }
    }
  }

  // Output cell grid decisions
  const outCharIdx = new Uint16Array(totalCells);
  const outFgR = new Uint8Array(totalCells);
  const outFgG = new Uint8Array(totalCells);
  const outFgB = new Uint8Array(totalCells);
  const outFgA = new Float32Array(totalCells); // glyph alpha multiplier (for sky sparsity / shimmer)
  const outBgR = new Uint8Array(totalCells);
  const outBgG = new Uint8Array(totalCells);
  const outBgB = new Uint8Array(totalCells);
  const outBgA = new Uint8Array(totalCells);

  const invert = !!cfg.invert;
  const animMode = cfg.animMode || 'off';
  const animPhase = animTime * (cfg.animSpeed ?? 0.6) * 2.0;
  const animAmt = cfg.animAmount ?? 0.45;

  // Compute default per-cell FG and BG colors
  for (let cy = 0; cy < rows; cy++) {
    const ny = cy / Math.max(1, rows - 1);
    const gBgR = gradTop[0] + (gradBot[0] - gradTop[0]) * ny;
    const gBgG = gradTop[1] + (gradBot[1] - gradTop[1]) * ny;
    const gBgB = gradTop[2] + (gradBot[2] - gradTop[2]) * ny;

    for (let cx = 0; cx < cols; cx++) {
      const cIdx = cy * cols + cx;
      const r = cellR[cIdx];
      const g = cellG[cIdx];
      const b = cellB[cIdx];
      const l = cellL[cIdx];

      const [fr, fg, fb] = computeFgColor(r, g, b, l, cfg, paletteRgb, duoRgb);
      outFgR[cIdx] = fr;
      outFgG[cIdx] = fg;
      outFgB[cIdx] = fb;
      outFgA[cIdx] = clamp(cfg.fgOpacity ?? 1.0, 0.05, 1.0);

      if (cfg.bgMode === 'originalDim') {
        const dim = cfg.bgDim ?? 0.72;
        outBgR[cIdx] = clamp255(r * dim);
        outBgG[cIdx] = clamp255(g * dim);
        outBgB[cIdx] = clamp255(b * dim);
        outBgA[cIdx] = 255;
      } else if (cfg.bgMode === 'solid') {
        outBgR[cIdx] = solidBg[0];
        outBgG[cIdx] = solidBg[1];
        outBgB[cIdx] = solidBg[2];
        outBgA[cIdx] = 255;
      } else if (cfg.bgMode === 'gradient') {
        outBgR[cIdx] = clamp255(gBgR);
        outBgG[cIdx] = clamp255(gBgG);
        outBgB[cIdx] = clamp255(gBgB);
        outBgA[cIdx] = 255;
      } else if (cfg.bgMode === 'underlay') {
        outBgR[cIdx] = solidBg[0];
        outBgG[cIdx] = solidBg[1];
        outBgB[cIdx] = solidBg[2];
        outBgA[cIdx] = 255;
      } else {
        // transparent
        outBgR[cIdx] = 0;
        outBgG[cIdx] = 0;
        outBgB[cIdx] = 0;
        outBgA[cIdx] = 0;
      }
    }
  }

  // Pass 2: Algorithm-specific glyph selection
  const alg = cfg.algorithm || 'shape6d';

  if (alg === 'shape6d') {
    const mainCount = atlas.mainCount;
    const gVec6 = atlas.vec6;
    const globalExp = cfg.shapeGlobalContrast ?? 1.35;
    const dirExp = cfg.shapeDirContrast ?? 1.55;
    const sampleScale = cfg.shapeSampleScale ?? 1.0;
    const radX = cellW * 0.24 * sampleScale;
    const radY = cellH * 0.24 * sampleScale;
    const v6 = new Float32Array(6);
    const ext = new Float32Array(10);

    for (let cy = 0; cy < rows; cy++) {
      const py0 = cy * cellH;
      for (let cx = 0; cx < cols; cx++) {
        const px0 = cx * cellW;
        const cIdx = cy * cols + cx;
        const roiW = cellRoi[cIdx];

        // Sample 6 staggered circles inside cell
        let maxIn = 1e-4;
        for (let k = 0; k < 6; k++) {
          let val = sampleCircleLuma(
            luma, outW, outH,
            px0 + STAGGERED_6[k][0] * cellW,
            py0 + STAGGERED_6[k][1] * cellH,
            radX, radY
          );
          if (invert) val = 1 - val;
          v6[k] = val;
          if (val > maxIn) maxIn = val;
        }

        // External directional contrast enhancement (Alex Harri!)
        const localDirExp = dirExp + roiW * ((cfg.roiContrastBoost ?? 1.35) - 1) * 1.4;
        if (localDirExp > 1.01) {
          for (let e = 0; e < 10; e++) {
            let val = sampleCircleLuma(
              luma, outW, outH,
              px0 + EXTERNAL_10[e][0] * cellW,
              py0 + EXTERNAL_10[e][1] * cellH,
              radX, radY
            );
            if (invert) val = 1 - val;
            ext[e] = val;
          }
          for (let k = 0; k < 6; k++) {
            const links = EXTERNAL_MAP[k];
            const maxVal = Math.max(v6[k], ext[links[0]], ext[links[1]], ext[links[2]], 1e-4);
            v6[k] = maxVal * Math.pow(v6[k] / maxVal, localDirExp);
          }
        }

        // Global contrast exponent within cell
        const localGlobalExp = globalExp + roiW * ((cfg.roiContrastBoost ?? 1.35) - 1);
        if (localGlobalExp > 1.01 && maxIn > 1e-4) {
          for (let k = 0; k < 6; k++) {
            v6[k] = maxIn * Math.pow(clamp(v6[k] / maxIn, 0, 1), localGlobalExp);
          }
        }

        // Nearest neighbor in 6D shape-vector space
        let bestIdx = 0;
        let bestDist = Infinity;
        const a0 = v6[0], a1 = v6[1], a2 = v6[2], a3 = v6[3], a4 = v6[4], a5 = v6[5];
        for (let g = 0, off = 0; g < mainCount; g++, off += 6) {
          const d0 = a0 - gVec6[off];
          const d1 = a1 - gVec6[off + 1];
          const d2 = a2 - gVec6[off + 2];
          const d3 = a3 - gVec6[off + 3];
          const d4 = a4 - gVec6[off + 4];
          const d5 = a5 - gVec6[off + 5];
          const dist = d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3 + d4 * d4 + d5 * d5;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = g;
          }
        }
        outCharIdx[cIdx] = bestIdx;
      }
    }
  } else if (alg === 'sobel') {
    const sorted = atlas.sortedMainIndices;
    const nChars = sorted.length;
    const edgeTh = cfg.edgeThreshold ?? 0.2;
    const edgeDom = cfg.edgeDominance ?? 0.85;
    const dogStr = cfg.dogStrength ?? 0.35;
    const eIdx = atlas.edgeIndices;

    for (let cy = 0; cy < rows; cy++) {
      const py0 = cy * cellH;
      for (let cx = 0; cx < cols; cx++) {
        const px0 = cx * cellW;
        const cIdx = cy * cols + cx;
        const roiW = cellRoi[cIdx];

        // 4-bin orientation histogram (0: horiz edge '-', 1: vert '|', 2: diag '/', 3: diag '\')
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
        let maxMag = 0;
        let sumMag = 0;
        for (let dy = 0; dy < cellH; dy++) {
          const rowOff = (py0 + dy) * outW + px0;
          for (let dx = 0; dx < cellW; dx++) {
            const p = rowOff + dx;
            const m = grads.mag[p];
            sumMag += m;
            if (m > maxMag) maxMag = m;
            if (m > edgeTh * 0.55) {
              // Gradient points PERPENDICULAR to the edge!
              // So edge angle = gradAngle + pi/2
              let ang = Math.atan2(grads.gy[p], grads.gx[p]) + Math.PI * 0.5;
              if (ang < 0) ang += Math.PI;
              if (ang >= Math.PI) ang -= Math.PI;
              const deg = (ang * 180) / Math.PI;
              const wgt = m * m;
              if (deg < 22.5 || deg >= 157.5) b0 += wgt; // horizontal '-'
              else if (deg < 67.5) b3 += wgt; // '\' (top-left to bottom-right in screen coords)
              else if (deg < 112.5) b1 += wgt; // vertical '|'
              else b2 += wgt; // '/' (bottom-left to top-right)
            }
          }
        }

        const totalVote = b0 + b1 + b2 + b3;
        const cellConf = (maxMag * (0.65 + dogStr * 0.55) + (sumMag / (cellW * cellH)) * 0.65) * (1 + roiW * 0.45);
        const effTh = edgeTh * (1 - roiW * 0.25);

        if (cellConf > effTh && totalVote > 1e-6) {
          const maxVote = Math.max(b0, b1, b2, b3);
          if (maxVote / totalVote >= (1 - edgeDom) * 0.6) {
            if (maxVote === b0) outCharIdx[cIdx] = eIdx.horiz;
            else if (maxVote === b1) outCharIdx[cIdx] = eIdx.vert;
            else if (maxVote === b2) outCharIdx[cIdx] = eIdx.diagPos;
            else outCharIdx[cIdx] = eIdx.diagNeg;
            // Slightly accentuate edge glyph luminance
            outFgR[cIdx] = clamp255(outFgR[cIdx] * 1.12 + 12);
            outFgG[cIdx] = clamp255(outFgG[cIdx] * 1.12 + 12);
            outFgB[cIdx] = clamp255(outFgB[cIdx] * 1.12 + 12);
            continue;
          }
        }

        let lv = cellL[cIdx];
        if (invert) lv = 1 - lv;
        const idx = clamp(Math.floor(lv * nChars), 0, nChars - 1);
        outCharIdx[cIdx] = sorted[idx];
      }
    }
  } else if (alg === 'luminance') {
    const sorted = atlas.sortedMainIndices;
    const nChars = sorted.length;
    const dMode = cfg.ditherMode || 'none';
    const dStr = cfg.ditherStrength ?? 0.65;
    const buf = new Float32Array(totalCells);
    for (let i = 0; i < totalCells; i++) {
      buf[i] = invert ? 1 - cellL[i] : cellL[i];
    }

    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const cIdx = cy * cols + cx;
        let val = buf[cIdx];

        if (dMode === 'bayer4') {
          val += (BAYER4[(cy & 3) * 4 + (cx & 3)] * dStr) / Math.max(1, nChars - 1) * 2.5;
        } else if (dMode === 'bayer8') {
          val += (BAYER8[(cy & 7) * 8 + (cx & 7)] * dStr) / Math.max(1, nChars - 1) * 2.5;
        } else if (dMode === 'ign') {
          val += (ign(cx, cy) * dStr) / Math.max(1, nChars - 1) * 2.5;
        }

        const qIdx = clamp(Math.round(clamp(val, 0, 1) * (nChars - 1)), 0, nChars - 1);
        outCharIdx[cIdx] = sorted[qIdx];

        if (dMode === 'floyd' || dMode === 'atkinson') {
          const qVal = qIdx / Math.max(1, nChars - 1);
          const err = (val - qVal) * dStr;
          if (dMode === 'floyd') {
            if (cx + 1 < cols) buf[cIdx + 1] += err * (7 / 16);
            if (cy + 1 < rows) {
              if (cx > 0) buf[cIdx + cols - 1] += err * (3 / 16);
              buf[cIdx + cols] += err * (5 / 16);
              if (cx + 1 < cols) buf[cIdx + cols + 1] += err * (1 / 16);
            }
          } else {
            // Atkinson diffusion (6/8 diffused -> crisp retro highlights!)
            const e8 = err / 8;
            if (cx + 1 < cols) buf[cIdx + 1] += e8;
            if (cx + 2 < cols) buf[cIdx + 2] += e8;
            if (cy + 1 < rows) {
              if (cx > 0) buf[cIdx + cols - 1] += e8;
              buf[cIdx + cols] += e8;
              if (cx + 1 < cols) buf[cIdx + cols + 1] += e8;
            }
            if (cy + 2 < rows) buf[cIdx + cols * 2] += e8;
          }
        }
      }
    }
  } else if (alg === 'template') {
    const mainCount = atlas.mainCount;
    const gPatches = atlas.patches;
    const patch = new Float32Array(24);
    const pw = 4, ph = 6;

    for (let cy = 0; cy < rows; cy++) {
      const py0 = cy * cellH;
      for (let cx = 0; cx < cols; cx++) {
        const px0 = cx * cellW;
        const cIdx = cy * cols + cx;
        const roiW = cellRoi[cIdx];

        for (let py = 0; py < ph; py++) {
          const y0 = py0 + Math.floor((py * cellH) / ph);
          const y1 = py0 + Math.max(Math.floor((py * cellH) / ph) + 1, Math.floor(((py + 1) * cellH) / ph));
          for (let px = 0; px < pw; px++) {
            const x0 = px0 + Math.floor((px * cellW) / pw);
            const x1 = px0 + Math.max(Math.floor((px * cellW) / pw) + 1, Math.floor(((px + 1) * cellW) / pw));
            let s = 0, cnt = 0;
            for (let y = y0; y < y1; y++) {
              const row = y * outW;
              for (let x = x0; x < x1; x++) {
                s += luma[row + x];
                cnt++;
              }
            }
            let v = cnt > 0 ? s / cnt : 0;
            if (invert) v = 1 - v;
            if (roiW > 0.01) {
              const boost = 1 + roiW * ((cfg.roiContrastBoost ?? 1.35) - 1);
              v = clamp((v - 0.5) * boost + 0.5, 0, 1);
            }
            patch[py * pw + px] = v;
          }
        }

        let bestIdx = 0;
        let bestErr = Infinity;
        for (let g = 0, off = 0; g < mainCount; g++, off += 24) {
          let err = 0;
          for (let k = 0; k < 24; k++) {
            const d = patch[k] - gPatches[off + k];
            err += d * d;
          }
          if (err < bestErr) {
            bestErr = err;
            bestIdx = g;
          }
        }
        outCharIdx[cIdx] = bestIdx;
      }
    }
  } else if (alg === 'braille') {
    const bw = cols * 2;
    const bh = rows * 4;
    const sub = new Float32Array(bw * bh);
    const stepX = cellW / 2;
    const stepY = cellH / 4;

    for (let by = 0; by < bh; by++) {
      const y0 = Math.floor(by * stepY);
      const y1 = Math.max(y0 + 1, Math.min(outH, Math.floor((by + 1) * stepY)));
      for (let bx = 0; bx < bw; bx++) {
        const x0 = Math.floor(bx * stepX);
        const x1 = Math.max(x0 + 1, Math.min(outW, Math.floor((bx + 1) * stepX)));
        let s = 0, cnt = 0;
        for (let y = y0; y < y1; y++) {
          const row = y * outW;
          for (let x = x0; x < x1; x++) {
            s += luma[row + x];
            cnt++;
          }
        }
        let v = cnt > 0 ? s / cnt : 0;
        if (invert) v = 1 - v;
        sub[by * bw + bx] = v;
      }
    }

    const dMode = cfg.ditherMode || 'atkinson';
    const dStr = cfg.ditherStrength ?? 0.7;
    const baseTh = cfg.brailleThreshold ?? 0.5;
    const adaptive = !!cfg.brailleAdaptive;
    const bitsGrid = new Uint8Array(bw * bh);

    for (let by = 0; by < bh; by++) {
      const cy = Math.floor(by / 4);
      for (let bx = 0; bx < bw; bx++) {
        const cx = Math.floor(bx / 2);
        const idx = by * bw + bx;
        let val = sub[idx];
        let th = baseTh;
        if (adaptive) {
          const cellAvg = invert ? 1 - cellL[cy * cols + cx] : cellL[cy * cols + cx];
          th = baseTh * 0.65 + cellAvg * 0.35;
        }
        if (dMode === 'bayer4') val += BAYER4[(by & 3) * 4 + (bx & 3)] * dStr * 0.5;
        else if (dMode === 'bayer8') val += BAYER8[(by & 7) * 8 + (bx & 7)] * dStr * 0.5;
        else if (dMode === 'ign') val += ign(bx, by) * dStr * 0.5;

        const on = val >= th ? 1 : 0;
        bitsGrid[idx] = on;

        if (dMode === 'floyd' || dMode === 'atkinson') {
          const err = (val - on) * dStr;
          if (dMode === 'floyd') {
            if (bx + 1 < bw) sub[idx + 1] += err * (7 / 16);
            if (by + 1 < bh) {
              if (bx > 0) sub[idx + bw - 1] += err * (3 / 16);
              sub[idx + bw] += err * (5 / 16);
              if (bx + 1 < bw) sub[idx + bw + 1] += err * (1 / 16);
            }
          } else {
            const e8 = err / 8;
            if (bx + 1 < bw) sub[idx + 1] += e8;
            if (bx + 2 < bw) sub[idx + 2] += e8;
            if (by + 1 < bh) {
              if (bx > 0) sub[idx + bw - 1] += e8;
              sub[idx + bw] += e8;
              if (bx + 1 < bw) sub[idx + bw + 1] += e8;
            }
            if (by + 2 < bh) sub[idx + bw * 2] += e8;
          }
        }
      }
    }

    const bitMap = [0, 3, 1, 4, 2, 5, 6, 7];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        let code = 0;
        const bx0 = cx * 2;
        const by0 = cy * 4;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 2; c++) {
            if (bitsGrid[(by0 + r) * bw + (bx0 + c)]) {
              code |= 1 << bitMap[r * 2 + c];
            }
          }
        }
        outCharIdx[cy * cols + cx] = code;
      }
    }
  } else if (alg === 'quadrant') {
    // Optimal 2-color quadrant partition solver!
    const midX = Math.floor(cellW / 2);
    const midY = Math.floor(cellH / 2);
    const qr = new Float32Array(4);
    const qg = new Float32Array(4);
    const qb = new Float32Array(4);

    for (let cy = 0; cy < rows; cy++) {
      const py0 = cy * cellH;
      for (let cx = 0; cx < cols; cx++) {
        const px0 = cx * cellW;
        const cIdx = cy * cols + cx;

        const bounds = [
          [0, midX, 0, midY],
          [midX, cellW, 0, midY],
          [0, midX, midY, cellH],
          [midX, cellW, midY, cellH],
        ];
        for (let q = 0; q < 4; q++) {
          const [x0, x1, y0, y1] = bounds[q];
          let sr = 0, sg = 0, sb = 0, cnt = 0;
          for (let y = y0; y < y1; y++) {
            const row = (py0 + y) * outW + px0;
            for (let x = x0; x < x1; x++) {
              const p = (row + x) * 3;
              sr += rgb[p];
              sg += rgb[p + 1];
              sb += rgb[p + 2];
              cnt++;
            }
          }
          qr[q] = cnt ? sr / cnt : 0;
          qg[q] = cnt ? sg / cnt : 0;
          qb[q] = cnt ? sb / cnt : 0;
        }

        // Test all 8 unique dual-color masks (1..14, since mask and ~mask are symmetric)
        let bestMask = 15;
        let bestErr = Infinity;
        let bFgR = cellR[cIdx], bFgG = cellG[cIdx], bFgB = cellB[cIdx];
        let bBgR = bFgR, bBgG = bFgG, bBgB = bFgB;

        for (let mask = 1; mask <= 15; mask++) {
          let fR = 0, fG = 0, fB = 0, fN = 0;
          let bgR = 0, bgG = 0, bgB = 0, bgN = 0;
          for (let q = 0; q < 4; q++) {
            if (mask & (1 << q)) {
              fR += qr[q]; fG += qg[q]; fB += qb[q]; fN++;
            } else {
              bgR += qr[q]; bgG += qg[q]; bgB += qb[q]; bgN++;
            }
          }
          fR /= fN; fG /= fN; fB /= fN;
          if (bgN > 0) { bgR /= bgN; bgG /= bgN; bgB /= bgN; }
          else { bgR = fR; bgG = fG; bgB = fB; }

          let err = 0;
          for (let q = 0; q < 4; q++) {
            const tr = (mask & (1 << q)) ? fR : bgR;
            const tg = (mask & (1 << q)) ? fG : bgG;
            const tb = (mask & (1 << q)) ? fB : bgB;
            const dr = qr[q] - tr;
            const dg = qg[q] - tg;
            const db = qb[q] - tb;
            err += dr * dr + dg * dg + db * db;
          }
          if (err < bestErr) {
            bestErr = err;
            bestMask = mask;
            bFgR = fR; bFgG = fG; bFgB = fB;
            bBgR = bgR; bBgG = bgG; bBgB = bgB;
          }
        }

        outCharIdx[cIdx] = bestMask;
        outFgR[cIdx] = clamp255(bFgR);
        outFgG[cIdx] = clamp255(bFgG);
        outFgB[cIdx] = clamp255(bFgB);
        if (cfg.bgMode !== 'transparent') {
          outBgR[cIdx] = clamp255(bBgR);
          outBgG[cIdx] = clamp255(bBgG);
          outBgB[cIdx] = clamp255(bBgB);
          outBgA[cIdx] = 255;
        }
      }
    }
  } else if (alg === 'flow') {
    // Structure-Tensor Oriented Living Strokes (with edge-locking animation!)
    const fIdx = atlas.flowIndices;
    const cohBoost = cfg.flowCoherenceBoost ?? 1.25;
    const strokeCon = cfg.flowStrokeContrast ?? 1.15;

    for (let cy = 0; cy < rows; cy++) {
      const py0 = cy * cellH;
      for (let cx = 0; cx < cols; cx++) {
        const px0 = cx * cellW;
        const cIdx = cy * cols + cx;

        let jxx = 0, jxy = 0, jyy = 0;
        for (let dy = 0; dy < cellH; dy++) {
          const row = (py0 + dy) * outW + px0;
          for (let dx = 0; dx < cellW; dx++) {
            const p = row + dx;
            const gx = grads.gx[p];
            const gy = grads.gy[p];
            jxx += gx * gx;
            jxy += gx * gy;
            jyy += gy * gy;
          }
        }
        const trace = jxx + jyy + 1e-8;
        const diff = jxx - jyy;
        const disc = Math.sqrt(diff * diff + 4 * jxy * jxy);
        const coherence = clamp((disc / trace) * cohBoost, 0, 1);
        // Tangent direction (perpendicular to dominant gradient)
        let theta = 0.5 * Math.atan2(2 * jxy, diff) + Math.PI * 0.5;

        // Subtle animated breeze: locked on strong architectural edges!
        if (animMode !== 'off') {
          const edgeLock = cfg.animLockEdges ? clamp(1 - cellEdgeMag[cIdx] * 6.5 - cellRoi[cIdx], 0, 1) : 1;
          const wave = Math.sin(cx * 0.08 + cy * 0.04 - animPhase) * animAmt * 0.75 * edgeLock;
          theta += wave;
        }

        let deg = ((theta * 180) / Math.PI) % 180;
        if (deg < 0) deg += 180;

        let lv = cellL[cIdx];
        if (invert) lv = 1 - lv;
        lv = clamp((lv - 0.5) * strokeCon + 0.5, 0, 1);

        if (coherence > 0.32 && lv > 0.08) {
          const weightBin = clamp(Math.floor(lv * 3), 0, 2);
          if (deg < 22.5 || deg >= 157.5) outCharIdx[cIdx] = fIdx.horiz[weightBin];
          else if (deg < 67.5) outCharIdx[cIdx] = fIdx.diagNeg[weightBin];
          else if (deg < 112.5) outCharIdx[cIdx] = fIdx.vert[weightBin];
          else outCharIdx[cIdx] = fIdx.diagPos[weightBin];
        } else {
          const dots = fIdx.dots;
          outCharIdx[cIdx] = dots[clamp(Math.floor(lv * dots.length), 0, dots.length - 1)];
        }
      }
    }
  }

  // Pass 3: Sky / Flat-Region Smart Treatment & Subtle Animation Modulators
  const skyMode = cfg.skyMode || 'normal';
  const skySparsity = cfg.skySparsity ?? 0.72;
  const skyAlpha = cfg.skyAlpha ?? 0.45;
  const skyGlyphIndices = atlas.skyIndices || [0];
  const spaceIdx = atlas.chars.indexOf(' ');
  const emptyCharIdx = spaceIdx >= 0 ? spaceIdx : 0;

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const cIdx = cy * cols + cx;
      const sf = cellSky[cIdx];

      if (sf > 0.35 && skyMode !== 'normal') {
        if (skyMode === 'clean') {
          outCharIdx[cIdx] = emptyCharIdx;
          outFgA[cIdx] = 0;
        } else if (skyMode === 'blueprint') {
          const onGrid = (cx % 3 === 0) && (cy % 2 === 0);
          outCharIdx[cIdx] = onGrid ? skyGlyphIndices[0] : emptyCharIdx;
          outFgA[cIdx] = onGrid ? skyAlpha : 0;
        } else if (skyMode === 'sparse') {
          const h = hash2D(cx, cy);
          if (h < skySparsity * sf) {
            outCharIdx[cIdx] = emptyCharIdx;
            outFgA[cIdx] = 0;
          } else {
            outCharIdx[cIdx] = skyGlyphIndices[Math.floor(hash2D(cx + 19, cy + 37) * skyGlyphIndices.length)];
            outFgA[cIdx] = skyAlpha * (0.65 + 0.35 * hash2D(cx + 7, cy + 13));
          }
        }
      }

      // Subtle Animation Pass (for non-flow algorithms too!)
      if (animMode !== 'off') {
        const edgeLock = cfg.animLockEdges
          ? clamp(1 - cellEdgeMag[cIdx] * 7.5 - cellRoi[cIdx], 0, 1)
          : 1;

        if (animMode === 'cloudShimmer') {
          const w1 = Math.sin(cx * 0.09 - animPhase + Math.sin(cy * 0.07) * 1.4);
          const w2 = Math.cos(cx * 0.05 + cy * 0.11 - animPhase * 0.7);
          const mod = 1 + (w1 * 0.5 + w2 * 0.5) * animAmt * 0.35 * edgeLock;
          outFgA[cIdx] = clamp(outFgA[cIdx] * mod, 0, 1);
          if (sf > 0.45 && outFgA[cIdx] > 0.01) {
            outFgA[cIdx] *= 0.65 + 0.35 * Math.sin(animPhase * 1.3 + hash2D(cx, cy) * 6.28);
          }
        } else if (animMode === 'windWave') {
          const wave = Math.sin(cx * 0.07 + cy * 0.03 - animPhase * 1.2);
          const boost = 1 + wave * animAmt * 0.28 * edgeLock;
          outFgR[cIdx] = clamp255(outFgR[cIdx] * boost);
          outFgG[cIdx] = clamp255(outFgG[cIdx] * boost);
          outFgB[cIdx] = clamp255(outFgB[cIdx] * boost);
        } else if (animMode === 'matrixPulse') {
          const colSpeed = 0.6 + hash2D(cx, 1) * 1.2;
          const dropY = ((animPhase * 8 * colSpeed + hash2D(cx, 2) * rows) % rows);
          const dist = (dropY - cy + rows) % rows;
          if (dist < 8) {
            const pulse = (1 - dist / 8) * animAmt * edgeLock;
            outFgR[cIdx] = clamp255(outFgR[cIdx] + 90 * pulse);
            outFgG[cIdx] = clamp255(outFgG[cIdx] + 130 * pulse);
            outFgB[cIdx] = clamp255(outFgB[cIdx] + 150 * pulse);
          }
        } else if (animMode === 'breathGlow') {
          const b = 1 + Math.sin(animPhase * 0.9) * animAmt * 0.22;
          outFgR[cIdx] = clamp255(outFgR[cIdx] * b);
          outFgG[cIdx] = clamp255(outFgG[cIdx] * b);
          outFgB[cIdx] = clamp255(outFgB[cIdx] * b);
        }
      }
    }
  }

  // Pass 4: Ultra-fast Direct Pixel Blitter into outW x outH RGBA buffer
  const outBuf = new Uint8ClampedArray(outW * outH * 4);
  const alphas = atlas.alphas;
  const cellLen = cellW * cellH;
  const isUnderlay = cfg.bgMode === 'underlay';
  const isTransparent = cfg.bgMode === 'transparent';
  const underlayOp = clamp(cfg.underlayOpacity ?? 0.35, 0, 1);

  // Fill background / remainder border pixels first
  if (!isTransparent) {
    for (let y = 0; y < outH; y++) {
      const ny = y / Math.max(1, outH - 1);
      const rDef = cfg.bgMode === 'gradient' ? (gradTop[0] + (gradBot[0] - gradTop[0]) * ny) | 0 : solidBg[0];
      const gDef = cfg.bgMode === 'gradient' ? (gradTop[1] + (gradBot[1] - gradTop[1]) * ny) | 0 : solidBg[1];
      const bDef = cfg.bgMode === 'gradient' ? (gradTop[2] + (gradBot[2] - gradTop[2]) * ny) | 0 : solidBg[2];
      const rowOff = y * outW;
      for (let x = 0; x < outW; x++) {
        const p4 = (rowOff + x) * 4;
        if (isUnderlay) {
          const p3 = (rowOff + x) * 3;
          outBuf[p4] = (rDef * (1 - underlayOp) + rgb[p3] * underlayOp) | 0;
          outBuf[p4 + 1] = (gDef * (1 - underlayOp) + rgb[p3 + 1] * underlayOp) | 0;
          outBuf[p4 + 2] = (bDef * (1 - underlayOp) + rgb[p3 + 2] * underlayOp) | 0;
          outBuf[p4 + 3] = 255;
        } else {
          outBuf[p4] = rDef;
          outBuf[p4 + 1] = gDef;
          outBuf[p4 + 2] = bDef;
          outBuf[p4 + 3] = 255;
        }
      }
    }
  }

  const gridLines = clamp(cfg.gridLines || 0, 0, 0.6);

  for (let cy = 0; cy < rows; cy++) {
    const py0 = cy * cellH;
    for (let cx = 0; cx < cols; cx++) {
      const px0 = cx * cellW;
      const cIdx = cy * cols + cx;
      const glyphOff = outCharIdx[cIdx] * cellLen;
      const fgR = outFgR[cIdx];
      const fgG = outFgG[cIdx];
      const fgB = outFgB[cIdx];
      const fgAlphaMul = outFgA[cIdx];
      const bgR = outBgR[cIdx];
      const bgG = outBgG[cIdx];
      const bgB = outBgB[cIdx];

      for (let dy = 0; dy < cellH; dy++) {
        const y = py0 + dy;
        const rowPixel = y * outW + px0;
        const glyphRow = glyphOff + dy * cellW;
        const isGridH = gridLines > 0 && dy === 0;

        for (let dx = 0; dx < cellW; dx++) {
          const p4 = (rowPixel + dx) * 4;
          const aRaw = alphas[glyphRow + dx];
          const a = (aRaw * fgAlphaMul) / 255;

          if (isTransparent) {
            if (a > 0.004) {
              outBuf[p4] = fgR;
              outBuf[p4 + 1] = fgG;
              outBuf[p4 + 2] = fgB;
              outBuf[p4 + 3] = clamp255(a * 255);
            }
          } else {
            let br = isUnderlay ? outBuf[p4] : bgR;
            let bg = isUnderlay ? outBuf[p4 + 1] : bgG;
            let bb = isUnderlay ? outBuf[p4 + 2] : bgB;

            if (isGridH || (gridLines > 0 && dx === 0)) {
              br = br + (255 - br) * gridLines * 0.35;
              bg = bg + (255 - bg) * gridLines * 0.35;
              bb = bb + (255 - bb) * gridLines * 0.35;
            }

            if (a > 0.004) {
              const inv = 1 - a;
              outBuf[p4] = (br * inv + fgR * a) | 0;
              outBuf[p4 + 1] = (bg * inv + fgG * a) | 0;
              outBuf[p4 + 2] = (bb * inv + fgB * a) | 0;
              outBuf[p4 + 3] = 255;
            } else if (!isUnderlay) {
              outBuf[p4] = br | 0;
              outBuf[p4 + 1] = bg | 0;
              outBuf[p4 + 2] = bb | 0;
              outBuf[p4 + 3] = 255;
            }
          }
        }
      }
    }
  }

  // Pass 5: Post-FX (RGB Split / Chromatic Aberration, Scanlines, Vignette, Film Grain)
  const rgbSplit = clamp(Math.round(cfg.rgbSplit || 0), 0, 12);
  if (!isTransparent && rgbSplit > 0) {
    const snap = new Uint8ClampedArray(outBuf);
    for (let y = 0; y < outH; y++) {
      const rowOff = y * outW;
      for (let x = 0; x < outW; x++) {
        const xr = clamp(x + rgbSplit, 0, outW - 1);
        const xb = clamp(x - rgbSplit, 0, outW - 1);
        const p4 = (rowOff + x) * 4;
        outBuf[p4] = snap[(rowOff + xr) * 4];
        outBuf[p4 + 2] = snap[(rowOff + xb) * 4 + 2];
      }
    }
  }

  const scanStr = clamp(cfg.scanlineStrength || 0, 0, 0.7);
  const scanPitch = Math.max(2, cfg.scanlinePitch | 0 || 3);
  const vigStr = clamp(cfg.vignette || 0, 0, 0.9);
  const grainStr = clamp(cfg.grain || 0, 0, 0.4);

  if (!isTransparent && (scanStr > 0.005 || vigStr > 0.005 || grainStr > 0.005)) {
    const halfW = outW * 0.5;
    const halfH = outH * 0.5;
    let seed = 1337 + ((animTime * 60) | 0);
    for (let y = 0; y < outH; y++) {
      const scanMul = scanStr > 0 && (y % scanPitch === 0) ? 1 - scanStr : 1;
      const ny = (y - halfH) / halfH;
      const ny2 = ny * ny;
      const rowOff = y * outW;
      for (let x = 0; x < outW; x++) {
        let mul = scanMul;
        if (vigStr > 0) {
          const nx = (x - halfW) / halfW;
          const r2 = nx * nx + ny2;
          mul *= clamp(1 - r2 * vigStr * 0.52, 0.15, 1);
        }
        let gAdd = 0;
        if (grainStr > 0) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          gAdd = (((seed >>> 16) & 255) / 255 - 0.5) * grainStr * 64;
        }
        const p4 = (rowOff + x) * 4;
        outBuf[p4] = clamp255(outBuf[p4] * mul + gAdd);
        outBuf[p4 + 1] = clamp255(outBuf[p4 + 1] * mul + gAdd);
        outBuf[p4 + 2] = clamp255(outBuf[p4 + 2] * mul + gAdd);
      }
    }
  }

  const elapsedMs = Math.round(performance.now() - t0);
  return {
    outBuf,
    outW,
    outH,
    cols,
    rows,
    elapsedMs,
    grid: {
      cols,
      rows,
      charIdx: outCharIdx,
      fgR: outFgR,
      fgG: outFgG,
      fgB: outFgB,
      fgA: outFgA,
      bgR: outBgR,
      bgG: outBgG,
      bgB: outBgB,
      bgA: outBgA,
    },
  };
}

self.onmessage = (ev) => {
  const msg = ev.data;
  if (msg.type === 'SET_SOURCE') {
    state.srcPixels = new Uint8ClampedArray(msg.buffer);
    state.outW = msg.outW;
    state.outH = msg.outH;
    self.postMessage({ type: 'SOURCE_READY', version: msg.version });
    return;
  }

  if (msg.type === 'SET_ATLAS') {
    state.atlas = msg.atlas;
    self.postMessage({ type: 'ATLAS_READY', version: msg.version });
    return;
  }

  if (msg.type === 'RENDER') {
    const res = renderFrame(msg.config, msg.animTime || 0, msg.paletteHexes || []);
    if (!res) {
      self.postMessage({ type: 'RENDER_EMPTY', jobId: msg.jobId });
      return;
    }
    const transfers = [
      res.outBuf.buffer,
      res.grid.charIdx.buffer,
      res.grid.fgR.buffer,
      res.grid.fgG.buffer,
      res.grid.fgB.buffer,
      res.grid.fgA.buffer,
      res.grid.bgR.buffer,
      res.grid.bgG.buffer,
      res.grid.bgB.buffer,
      res.grid.bgA.buffer,
    ];
    self.postMessage(
      {
        type: 'RENDER_DONE',
        jobId: msg.jobId,
        outBuf: res.outBuf.buffer,
        outW: res.outW,
        outH: res.outH,
        cols: res.cols,
        rows: res.rows,
        elapsedMs: res.elapsedMs,
        grid: res.grid,
      },
      transfers
    );
  }
};
