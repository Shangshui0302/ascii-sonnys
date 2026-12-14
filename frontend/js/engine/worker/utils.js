// Shared math, color, sampling, and dithering helpers for the ASCII engine worker

export const STAGGERED_6 = [
  [0.28, 0.20],
  [0.72, 0.16],
  [0.28, 0.52],
  [0.72, 0.48],
  [0.28, 0.84],
  [0.72, 0.80],
];

// External directional sampling offsets around cell for Alex Harri directional contrast enhancement
export const EXTERNAL_10 = [
  [0.28, -0.18], [0.72, -0.18], // top
  [-0.22, 0.20], [-0.22, 0.52], [-0.22, 0.84], // left
  [1.22, 0.16], [1.22, 0.48], [1.22, 0.80], // right
  [0.28, 1.18], [0.72, 1.18], // bottom
];

// Which external samples affect each of the 6 inner circles
export const EXTERNAL_MAP = [
  [0, 2, 3], // top-left
  [1, 5, 6], // top-right
  [2, 3, 4], // mid-left
  [5, 6, 7], // mid-right
  [3, 4, 8], // bot-left
  [6, 7, 9], // bot-right
];

export const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => (v + 0.5) / 16 - 0.5);

export const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64 - 0.5);

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function hexToRgb(hex) {
  const h = (hex || '#000000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHueSat(r, g, b) {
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

export function hueDistance(a, b) {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

export function hash2D(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function ign(x, y) {
  return ((52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1)) % 1) - 0.5;
}

export function sampleCircleLuma(luma, w, h, cx, cy, radX, radY) {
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

export function computeFgColor(r, g, b, cellLuma, cfg, paletteRgb, duoRgb) {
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
