import { clamp } from '../state/store.js';

// Render uploaded .txt / pasted text into a crisp monochrome high-res poster canvas
export function renderTextPosterToDataUrl(rawText, isLight = false) {
  const W = 2560;
  const H = 1600;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isLight ? '#ffffff' : '#000000';
  ctx.fillRect(0, 0, W, H);

  const lines = String(rawText || 'ASCII SONNYS')
    .replace(/\r/g, '')
    .split('\n')
    .map((s) => s.trimEnd())
    .filter((s, i, arr) => s.length > 0 || (i > 0 && i < arr.length - 1));
  const safeLines = lines.length ? lines.slice(0, 14) : ['ASCII SONNYS'];

  const maxLineLen = Math.max(...safeLines.map((l) => l.length), 6);
  const baseFontSize = Math.round(
    clamp(Math.min((W - 360) / (maxLineLen * 0.72), (H - 380) / (safeLines.length * 1.45)), 56, 220)
  );
  const lineH = baseFontSize * 1.32;
  const startY = H * 0.5 - ((safeLines.length - 1) * lineH) * 0.5;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  safeLines.forEach((line, idx) => {
    const isHero = idx === 0;
    const fSize = isHero ? Math.round(baseFontSize * 1.12) : Math.round(baseFontSize * 0.84);
    ctx.font = `${isHero ? 800 : 600} ${fSize}px "Sarasa Mono SC", "CaskaydiaMono NF", monospace`;
    ctx.fillStyle = isLight ? (isHero ? '#000000' : '#3a3a3a') : (isHero ? '#ffffff' : '#a8a8a8');
    ctx.fillText(line, W * 0.5, startY + idx * lineH, W - 320);
  });

  return c.toDataURL('image/png');
}
