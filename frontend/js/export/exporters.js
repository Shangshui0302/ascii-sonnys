// ASCII Sonnys — Multi-format Exporters (PNG, WebP, SVG, ANSI TrueColor for Neovim, Plain Text, HTML, JSON)

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

export function exportPlainText(grid, chars) {
  const { cols, rows, charIdx, fgA } = grid;
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    const off = y * cols;
    for (let x = 0; x < cols; x++) {
      const i = off + x;
      line += fgA[i] <= 0.01 ? ' ' : (chars[charIdx[i]] || ' ');
    }
    lines.push(line);
  }
  return lines.join('\n') + '\n';
}

// ANSI 24-bit TrueColor export — ready for `cat` in Neovim snacks.dashboard!
export function exportAnsiTrueColor(grid, chars, includeBg = false) {
  const { cols, rows, charIdx, fgR, fgG, fgB, fgA, bgR, bgG, bgB, bgA } = grid;
  const ESC = '\x1b[';
  const lines = [];

  for (let y = 0; y < rows; y++) {
    let line = '';
    let lastFg = '';
    let lastBg = '';
    const off = y * cols;
    for (let x = 0; x < cols; x++) {
      const i = off + x;
      const ch = fgA[i] <= 0.02 ? ' ' : (chars[charIdx[i]] || ' ');
      const fgKey = `${fgR[i]};${fgG[i]};${fgB[i]}`;
      const bgOn = includeBg && bgA[i] > 10;
      const bgKey = bgOn ? `${bgR[i]};${bgG[i]};${bgB[i]}` : '';

      let seq = '';
      if (bgKey !== lastBg) {
        seq += bgOn ? `${ESC}48;2;${bgKey}m` : `${ESC}49m`;
        lastBg = bgKey;
      }
      if (ch !== ' ' && fgKey !== lastFg) {
        seq += `${ESC}38;2;${fgKey}m`;
        lastFg = fgKey;
      }
      line += seq + ch;
    }
    line += `${ESC}0m`;
    lines.push(line);
  }
  return lines.join('\n') + '\n';
}

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportSvg(grid, chars, outW, outH, cellW, cellH, config) {
  const { cols, rows, charIdx, fgR, fgG, fgB, fgA, bgR, bgG, bgB, bgA } = grid;
  const fontFamily = config.fontId === 'pixel5x7' ? 'monospace' : `${config.fontId}, monospace`;
  const fontSize = Math.round(cellH * (config.fontScale || 1.05));
  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">`
  );
  if (config.bgMode !== 'transparent') {
    parts.push(`<rect width="100%" height="100%" fill="${config.bgColor || '#050b1a'}"/>`);
  }

  // Optional per-cell background rects when bgMode is originalDim or quadrant
  if (config.bgMode === 'originalDim' || config.algorithm === 'quadrant') {
    parts.push('<g shape-rendering="crispEdges">');
    for (let y = 0; y < rows; y++) {
      const off = y * cols;
      const py = y * cellH;
      for (let x = 0; x < cols; x++) {
        const i = off + x;
        if (bgA[i] > 0) {
          parts.push(
            `<rect x="${x * cellW}" y="${py}" width="${cellW}" height="${cellH}" fill="rgb(${bgR[i]},${bgG[i]},${bgB[i]})"/>`
          );
        }
      }
    }
    parts.push('</g>');
  }

  parts.push(
    `<g font-family="${escapeXml(fontFamily)}" font-size="${fontSize}" font-weight="${config.fontWeight || 500}" text-anchor="middle" dominant-baseline="central">`
  );
  for (let y = 0; y < rows; y++) {
    const off = y * cols;
    const cy = (y * cellH + cellH * 0.53).toFixed(1);
    let rowSpans = '';
    for (let x = 0; x < cols; x++) {
      const i = off + x;
      const a = fgA[i];
      if (a <= 0.02) continue;
      const ch = chars[charIdx[i]];
      if (!ch || ch === ' ') continue;
      const cx = (x * cellW + cellW * 0.5).toFixed(1);
      const op = a < 0.99 ? ` fill-opacity="${a.toFixed(2)}"` : '';
      rowSpans += `<text x="${cx}" y="${cy}" fill="rgb(${fgR[i]},${fgG[i]},${fgB[i]})"${op}>${escapeXml(ch)}</text>`;
    }
    if (rowSpans) parts.push(rowSpans);
  }
  parts.push('</g></svg>');
  return parts.join('\n');
}

export function exportStandaloneHtml(grid, chars, config) {
  const { cols, rows, charIdx, fgR, fgG, fgB, fgA, bgR, bgG, bgB, bgA } = grid;
  const fontFamily = config.fontId === 'pixel5x7' ? 'monospace' : `'${config.fontId}', monospace`;
  const lines = [];
  for (let y = 0; y < rows; y++) {
    const off = y * cols;
    let row = '';
    for (let x = 0; x < cols; x++) {
      const i = off + x;
      const a = fgA[i];
      const ch = a <= 0.02 ? ' ' : (chars[charIdx[i]] || ' ');
      const bg = config.bgMode !== 'transparent' && bgA[i] > 0
        ? `background:rgb(${bgR[i]},${bgG[i]},${bgB[i]});`
        : '';
      const fg = `color:rgba(${fgR[i]},${fgG[i]},${fgB[i]},${a.toFixed(2)});`;
      row += `<span style="${fg}${bg}">${escapeXml(ch)}</span>`;
    }
    lines.push(row);
  }
  const pageBg = config.bgMode === 'transparent' ? 'transparent' : (config.bgColor || '#050b1a');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>ASCII Sonnys Export</title>
<style>
  html,body{margin:0;padding:0;background:${pageBg};display:grid;place-items:center;min-height:100vh;overflow:auto;}
  pre{margin:0;font-family:${fontFamily};font-size:10px;line-height:1.0;letter-spacing:0;white-space:pre;}
</style>
</head>
<body><pre>${lines.join('\n')}</pre></body>
</html>`;
}
