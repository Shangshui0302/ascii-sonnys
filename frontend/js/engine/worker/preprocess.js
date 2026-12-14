import { clamp, clamp255 } from "./utils.js";

export function preprocessImage(src, w, h, cfg) {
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

export function computeGradients(luma, w, h) {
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
