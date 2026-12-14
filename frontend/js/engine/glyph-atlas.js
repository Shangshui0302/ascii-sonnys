// Glyph Atlas Builder — Rasterizes system fonts, crisp 5x7 bitmap font, Braille (256), and Quadrant (16)
// Computes ink density, Alex Harri 6D staggered circle shape vectors, and 4x6 template patches.

import { BITMAP_FONT_5X7, EDGE_GLYPH_SETS } from '../config/constants.js';

// Alex Harri staggered 6-circle sampling coordinates in normalized [0..1] cell space
export const STAGGERED_CIRCLES_6 = [
  { x: 0.28, y: 0.20, r: 0.24 }, // top-left
  { x: 0.72, y: 0.16, r: 0.24 }, // top-right
  { x: 0.28, y: 0.52, r: 0.24 }, // mid-left
  { x: 0.72, y: 0.48, r: 0.24 }, // mid-right
  { x: 0.28, y: 0.84, r: 0.24 }, // bot-left
  { x: 0.72, y: 0.80, r: 0.24 }, // bot-right
];

export const QUADRANT_CHARS = [
  ' ', '▘', '▝', '▀',
  '▖', '▌', '▞', '▛',
  '▗', '▚', '▐', '▜',
  '▄', '▙', '▟', '█',
];

function rasterizeBitmap5x7(char, cellW, cellH) {
  const rows = BITMAP_FONT_5X7[char];
  if (!rows) return null;
  const alpha = new Uint8Array(cellW * cellH);
  const padX = cellW >= 7 ? 1 : 0;
  const padY = cellH >= 9 ? 1 : 0;
  const drawW = Math.max(1, cellW - padX * 2);
  const drawH = Math.max(1, cellH - padY * 2);

  for (let y = 0; y < drawH; y++) {
    const sy = Math.min(6, Math.floor((y * 7) / drawH));
    const row = rows[sy];
    for (let x = 0; x < drawW; x++) {
      const sx = Math.min(4, Math.floor((x * 5) / drawW));
      if (row[sx] === '1') {
        alpha[(y + padY) * cellW + (x + padX)] = 255;
      }
    }
  }
  return alpha;
}

function rasterizeQuadrantMask(maskIndex, cellW, cellH) {
  const alpha = new Uint8Array(cellW * cellH);
  const midX = Math.floor(cellW / 2);
  const midY = Math.floor(cellH / 2);
  const tl = (maskIndex & 1) !== 0;
  const tr = (maskIndex & 2) !== 0;
  const bl = (maskIndex & 4) !== 0;
  const br = (maskIndex & 8) !== 0;
  for (let y = 0; y < cellH; y++) {
    const isTop = y < midY;
    for (let x = 0; x < cellW; x++) {
      const isLeft = x < midX;
      const on = isTop ? (isLeft ? tl : tr) : (isLeft ? bl : br);
      if (on) alpha[y * cellW + x] = 255;
    }
  }
  return alpha;
}

function rasterizeBrailleMask(bits, cellW, cellH) {
  // Braille bit mapping:
  // bit 0: (0,0), bit 1: (0,1), bit 2: (0,2), bit 6: (0,3)
  // bit 3: (1,0), bit 4: (1,1), bit 5: (1,2), bit 7: (1,3)
  const alpha = new Uint8Array(cellW * cellH);
  if (bits === 0) return alpha;
  const dotBits = [0, 3, 1, 4, 2, 5, 6, 7];
  const padX = Math.max(0, Math.floor(cellW * 0.08));
  const padY = Math.max(0, Math.floor(cellH * 0.06));
  const usableW = Math.max(2, cellW - padX * 2);
  const usableH = Math.max(4, cellH - padY * 2);
  const stepX = usableW / 2;
  const stepY = usableH / 4;
  const radius = Math.max(0.65, Math.min(stepX, stepY) * 0.42);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      const bit = dotBits[row * 2 + col];
      if ((bits & (1 << bit)) === 0) continue;
      const cx = padX + (col + 0.5) * stepX;
      const cy = padY + (row + 0.5) * stepY;
      const x0 = Math.max(0, Math.floor(cx - radius - 1));
      const x1 = Math.min(cellW - 1, Math.ceil(cx + radius + 1));
      const y0 = Math.max(0, Math.floor(cy - radius - 1));
      const y1 = Math.min(cellH - 1, Math.ceil(cy + radius + 1));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5) - cx;
          const dy = (y + 0.5) - cy;
          const dist = Math.hypot(dx, dy);
          if (dist <= radius + 0.5) {
            const cov = Math.max(0, Math.min(1, radius + 0.5 - dist));
            const v = Math.round(cov * 255);
            const idx = y * cellW + x;
            if (v > alpha[idx]) alpha[idx] = v;
          }
        }
      }
    }
  }
  return alpha;
}

function rasterizeCanvasGlyph(ctx, char, cellW, cellH, fontSpec) {
  ctx.clearRect(0, 0, cellW, cellH);
  ctx.fillStyle = '#ffffff';
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(char, cellW * 0.5, cellH * 0.53);
  const data = ctx.getImageData(0, 0, cellW, cellH).data;
  const alpha = new Uint8Array(cellW * cellH);
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) {
    alpha[i] = data[j];
  }
  return alpha;
}

function computeDensity(alpha) {
  let sum = 0;
  for (let i = 0; i < alpha.length; i++) sum += alpha[i];
  return sum / (alpha.length * 255);
}

function computeShapeVector6(alpha, cellW, cellH) {
  const vec = new Float32Array(6);
  for (let c = 0; c < 6; c++) {
    const { x: cx, y: cy, r } = STAGGERED_CIRCLES_6[c];
    const r2 = r * r;
    let sum = 0;
    let count = 0;
    for (let y = 0; y < cellH; y++) {
      const ny = (y + 0.5) / cellH;
      const dy = ny - cy;
      if (dy * dy > r2) continue;
      for (let x = 0; x < cellW; x++) {
        const nx = (x + 0.5) / cellW;
        const dx = nx - cx;
        if (dx * dx + dy * dy <= r2) {
          sum += alpha[y * cellW + x] / 255;
          count++;
        }
      }
    }
    vec[c] = count > 0 ? sum / count : 0;
  }
  return vec;
}

function computePatch4x6(alpha, cellW, cellH) {
  const pw = 4;
  const ph = 6;
  const patch = new Float32Array(pw * ph);
  for (let py = 0; py < ph; py++) {
    const y0 = Math.floor((py * cellH) / ph);
    const y1 = Math.max(y0 + 1, Math.floor(((py + 1) * cellH) / ph));
    for (let px = 0; px < pw; px++) {
      const x0 = Math.floor((px * cellW) / pw);
      const x1 = Math.max(x0 + 1, Math.floor(((px + 1) * cellW) / pw));
      let sum = 0;
      let cnt = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += alpha[y * cellW + x] / 255;
          cnt++;
        }
      }
      patch[py * pw + px] = cnt > 0 ? sum / cnt : 0;
    }
  }
  return patch;
}

export function uniqueChars(str) {
  const seen = new Set();
  const list = [];
  for (const ch of Array.from(str || ' .:-=+*#%@')) {
    if (!seen.has(ch)) {
      seen.add(ch);
      list.push(ch);
    }
  }
  if (!seen.has(' ')) list.unshift(' ');
  return list;
}

export function sortCharsByDensity(charsStr, fontId, fontWeight = 500) {
  const chars = uniqueChars(charsStr);
  const cellW = 14;
  const cellH = 22;
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = cellH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const fontSpec = `${fontWeight} ${Math.round(cellH * 0.88)}px "${fontId}", monospace`;
  const scored = chars.map((ch) => {
    let alpha = fontId === 'pixel5x7' ? rasterizeBitmap5x7(ch, cellW, cellH) : null;
    if (!alpha) alpha = rasterizeCanvasGlyph(ctx, ch, cellW, cellH, fontSpec);
    return { ch, d: computeDensity(alpha) };
  });
  scored.sort((a, b) => a.d - b.d);
  return scored.map((s) => s.ch).join('');
}

export function buildGlyphAtlas(config, cellW, cellH) {
  const algorithm = config.algorithm;
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = cellH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const fontSize = Math.max(5, Math.round(cellH * (config.fontScale || 1.05)));
  const family = config.fontId === 'pixel5x7' ? 'monospace' : `"${config.fontId}", monospace`;
  const fontSpec = `${config.fontWeight || 500} ${fontSize}px ${family}`;

  const rasterize = (ch) => {
    if (config.fontId === 'pixel5x7') {
      const bm = rasterizeBitmap5x7(ch, cellW, cellH);
      if (bm) return bm;
    }
    return rasterizeCanvasGlyph(ctx, ch, cellW, cellH, fontSpec);
  };

  // Special geometric atlases for Braille (256) and Quadrant (16)
  if (algorithm === 'braille') {
    const chars = [];
    const alphas = new Uint8Array(256 * cellW * cellH);
    const cellLen = cellW * cellH;
    for (let i = 0; i < 256; i++) {
      chars.push(String.fromCharCode(0x2800 + i));
      const a = rasterizeBrailleMask(i, cellW, cellH);
      alphas.set(a, i * cellLen);
    }
    return {
      mode: 'braille',
      cellW,
      cellH,
      chars,
      alphas,
      densities: new Float32Array(256),
      vec6: new Float32Array(0),
      patches: new Float32Array(0),
      edgeIndices: {},
      skyIndices: [0],
      flowIndices: {},
    };
  }

  if (algorithm === 'quadrant') {
    const chars = [...QUADRANT_CHARS];
    const cellLen = cellW * cellH;
    const alphas = new Uint8Array(16 * cellLen);
    for (let i = 0; i < 16; i++) {
      alphas.set(rasterizeQuadrantMask(i, cellW, cellH), i * cellLen);
    }
    return {
      mode: 'quadrant',
      cellW,
      cellH,
      chars,
      alphas,
      densities: new Float32Array(16),
      vec6: new Float32Array(0),
      patches: new Float32Array(0),
      edgeIndices: {},
      skyIndices: [0],
      flowIndices: {},
    };
  }

  // Standard character atlas: main charset + edge glyphs + sky glyphs + flow glyphs
  const mainChars = uniqueChars(config.customCharset);
  const mainCount = mainChars.length;
  const charList = [...mainChars];
  const charToIdx = new Map();
  charList.forEach((ch, idx) => charToIdx.set(ch, idx));

  const ensureChar = (ch) => {
    if (!charToIdx.has(ch)) {
      charToIdx.set(ch, charList.length);
      charList.push(ch);
    }
    return charToIdx.get(ch);
  };

  const edgeSet = EDGE_GLYPH_SETS[config.edgeGlyphSetId] || EDGE_GLYPH_SETS.classic;
  const edgeIndices = {
    horiz: ensureChar(edgeSet.horiz),
    vert: ensureChar(edgeSet.vert),
    diagPos: ensureChar(edgeSet.diagPos),
    diagNeg: ensureChar(edgeSet.diagNeg),
    corner: ensureChar(edgeSet.corner),
  };

  const skyRaw = Array.from(config.skyGlyphs || '·.');
  const skyIndices = skyRaw.length ? skyRaw.map((c) => ensureChar(c)) : [ensureChar('·')];

  // Directional stroke glyphs for flow-field mode (4 orientations x 3 weights)
  const flowIndices = {
    horiz: [ensureChar('-'), ensureChar('─'), ensureChar('=')],
    vert: [ensureChar('|'), ensureChar('│'), ensureChar('┃')],
    diagPos: [ensureChar('/'), ensureChar('╱'), ensureChar('/')],
    diagNeg: [ensureChar('\\'), ensureChar('╲'), ensureChar('\\')],
    dots: [ensureChar(' '), ensureChar('·'), ensureChar('.'), ensureChar(':'), ensureChar('+'), ensureChar('*'), ensureChar('#')],
  };

  const total = charList.length;
  const cellLen = cellW * cellH;
  const alphas = new Uint8Array(total * cellLen);
  const densities = new Float32Array(total);
  const vec6 = new Float32Array(total * 6);
  const patches = new Float32Array(total * 24);

  let maxVecComp = 1e-5;
  let maxPatchVal = 1e-5;

  for (let i = 0; i < total; i++) {
    const a = rasterize(charList[i]);
    alphas.set(a, i * cellLen);
    densities[i] = computeDensity(a);
    const v = computeShapeVector6(a, cellW, cellH);
    for (let k = 0; k < 6; k++) {
      vec6[i * 6 + k] = v[k];
      if (i < mainCount && v[k] > maxVecComp) maxVecComp = v[k];
    }
    const p = computePatch4x6(a, cellW, cellH);
    for (let k = 0; k < 24; k++) {
      patches[i * 24 + k] = p[k];
      if (i < mainCount && p[k] > maxPatchVal) maxPatchVal = p[k];
    }
  }

  // Normalize shape vectors & patches so brightest glyph spans [0..1] (key to Alex Harri's algorithm!)
  for (let i = 0; i < vec6.length; i++) vec6[i] = Math.min(1, vec6[i] / maxVecComp);
  for (let i = 0; i < patches.length; i++) patches[i] = Math.min(1, patches[i] / maxPatchVal);

  // Build ramp order sorted by actual rendered density (only for mainChars)
  const sortedMainIndices = Array.from({ length: mainCount }, (_, i) => i)
    .sort((a, b) => densities[a] - densities[b]);

  return {
    mode: 'standard',
    cellW,
    cellH,
    chars: charList,
    mainCount,
    sortedMainIndices,
    alphas,
    densities,
    vec6,
    patches,
    edgeIndices,
    skyIndices,
    flowIndices,
  };
}
