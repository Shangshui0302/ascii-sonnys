import { ALGORITHMS, PALETTES, RESOLUTIONS } from '../config/constants.js';
import { app, clamp, els, setSpinner } from '../state/store.js';
import { buildGlyphAtlas } from './glyph-atlas.js';
import { exportPlainText } from '../export/exporters.js';

let renderDebounceTimer = null;

export function computeDimensions(cfg, isDraft = false) {
  const resPreset = RESOLUTIONS.find((r) => r.id === cfg.resolutionId);
  let outW = cfg.customWidth || 2560;
  let outH = cfg.customHeight || 1600;
  // 'custom' keeps the W/H fields; every other entry wins over them.
  if (resPreset && !resPreset.isCustom) {
    if (resPreset.id === 'source' && app.sourceImage) {
      outW = app.sourceImage.naturalWidth || 2560;
      outH = app.sourceImage.naturalHeight || 1600;
    } else if (resPreset.width > 0) {
      outW = resPreset.width;
      outH = resPreset.height;
    }
  }

  const scale = isDraft && !resPreset?.isNvim && outW > 1400 ? 0.5 : 1.0;
  const effW = Math.max(160, Math.round(outW * scale));
  const effH = Math.max(120, Math.round(outH * scale));

  let cellW;
  let cellH;
  if (resPreset?.isNvim) {
    cellW = Math.max(4, Math.floor(effW / resPreset.cols));
    cellH = Math.max(6, Math.floor(effH / resPreset.rows));
  } else if (cfg.gridMode === 'cols') {
    const cols = Math.max(16, cfg.targetCols || 240);
    cellW = Math.max(4, Math.round(effW / cols));
    cellH = Math.max(6, Math.round(cellW / clamp(cfg.aspectComp || 0.55, 0.3, 1.0)));
  } else {
    cellW = Math.max(4, Math.round((cfg.cellW || 6) * scale));
    cellH = Math.max(6, Math.round((cfg.cellH || 10) * scale));
  }

  return { outW: effW, outH: effH, fullW: outW, fullH: outH, cellW, cellH, scale };
}

export function sampleSourceCanvas(img, outW, outH, cfg) {
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = cfg.bgColor || '#000000';
  ctx.fillRect(0, 0, outW, outH);

  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const zoom = cfg.cropZoom || 1.0;

  let dw;
  let dh;
  if (cfg.fitMode === 'stretch') {
    dw = outW * zoom;
    dh = outH * zoom;
  } else if (cfg.fitMode === 'contain') {
    const s = Math.min(outW / sw, outH / sh) * zoom;
    dw = sw * s;
    dh = sh * s;
  } else {
    const s = Math.max(outW / sw, outH / sh) * zoom;
    dw = sw * s;
    dh = sh * s;
  }

  const maxOffX = Math.abs(dw - outW) * 0.5 + outW * 0.2;
  const maxOffY = Math.abs(dh - outH) * 0.5 + outH * 0.2;
  const dx = (outW - dw) * 0.5 + (cfg.panX || 0) * maxOffX;
  const dy = (outH - dh) * 0.5 + (cfg.panY || 0) * maxOffY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, dw, dh);
  return c;
}

export function compositeOutput(outBuf, outW, outH, cfg) {
  const canvas = els.canvasOutput;
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }
  const ctx = canvas.getContext('2d');
  const imgData = new ImageData(new Uint8ClampedArray(outBuf), outW, outH);

  if (!app.rawCanvas) app.rawCanvas = document.createElement('canvas');
  app.rawCanvas.width = outW;
  app.rawCanvas.height = outH;
  app.rawCanvas.getContext('2d').putImageData(imgData, 0, 0);

  ctx.clearRect(0, 0, outW, outH);
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.drawImage(app.rawCanvas, 0, 0);

  const bloom = cfg.bloomStrength || 0;
  if (bloom > 0.005 && cfg.bgMode !== 'transparent') {
    const rad = Math.max(2, Math.round((cfg.bloomRadius || 9) * (outW / 2560)));
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp(bloom, 0, 0.9);
    ctx.filter = `blur(${rad}px) brightness(1.15)`;
    ctx.drawImage(app.rawCanvas, 0, 0);
    ctx.restore();
  }
}

export function refreshCodePreview() {
  if (app.activeRail !== 'export' || !app.lastRender || !app.atlas) return;
  const txt = exportPlainText(app.lastRender.grid, app.atlas.chars);
  const lines = txt.split('\n');
  const maxLines = 48;
  const preview = lines
    .slice(0, maxLines)
    .map((l) => (l.length > 140 ? l.slice(0, 140) + '…' : l))
    .join('\n');
  els.codePreview.textContent =
    preview + (lines.length > maxLines ? `\n... (${lines.length - maxLines} more rows)` : '');
}

export function initWorker({ onFrameRendered } = {}) {
  app.worker = new Worker('/js/engine/worker/index.js', { type: 'module' });
  app.worker.onmessage = (ev) => {
    const msg = ev.data;
    if (msg.type === 'RENDER_DONE') {
      if (msg.jobId !== app.latestJobId && !app.resolveFullRender) {
        app.busy = false;
        if (app.pendingRender) triggerRender();
        return;
      }
      compositeOutput(msg.outBuf, msg.outW, msg.outH, app.config);
      app.lastRender = {
        outW: msg.outW,
        outH: msg.outH,
        cols: msg.cols,
        rows: msg.rows,
        cellW: app.atlas.cellW,
        cellH: app.atlas.cellH,
        grid: msg.grid,
        elapsedMs: msg.elapsedMs,
      };

      const algoMeta = ALGORITHMS.find((a) => a.id === app.config.algorithm);
      const code = algoMeta ? algoMeta.code : app.config.algorithm.toUpperCase();
      els.algoBadge.textContent = code;
      els.dimBadge.textContent = `${msg.outW}×${msg.outH} · ${msg.cols}×${msg.rows}c · ${msg.elapsedMs}ms${app.draftMode ? ' [DRAFT]' : ''}`;
      els.statusTelemetry.textContent = `│ ENGINE: ${code} │ GRID: ${msg.cols}×${msg.rows} (${app.atlas.cellW}×${app.atlas.cellH}px) │ RES: ${msg.outW}×${msg.outH} │ ${msg.elapsedMs}ms │`;

      setSpinner(false);
      if (onFrameRendered) onFrameRendered();
      refreshCodePreview();
      app.busy = false;

      if (app.resolveFullRender && msg.jobId === app.fullRenderJobId) {
        const done = app.resolveFullRender;
        app.resolveFullRender = null;
        done(app.lastRender);
      }

      if (app.pendingRender) {
        app.pendingRender = false;
        triggerRender();
      }
    } else if (msg.type === 'RENDER_EMPTY') {
      app.busy = false;
      setSpinner(false);
    }
  };
}

export function scheduleRender(immediate = false) {
  if (app.view !== 'studio') return;
  if (immediate) {
    clearTimeout(renderDebounceTimer);
    triggerRender();
    return;
  }
  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(() => triggerRender(), 24);
}

export function triggerRender(forceFullRes = false) {
  if (!app.sourceImage || !app.worker) return;
  if (app.busy && !forceFullRes) {
    app.pendingRender = true;
    return;
  }

  const useDraft = forceFullRes ? false : app.draftMode;
  const dims = computeDimensions(app.config, useDraft);
  const { outW, outH, cellW, cellH } = dims;

  const sKey = [
    app.sourceName,
    app.sourceImage.naturalWidth,
    app.sourceImage.naturalHeight,
    outW,
    outH,
    app.config.fitMode,
    app.config.cropZoom,
    app.config.panX,
    app.config.panY,
    app.config.bgColor,
  ].join('|');

  if (sKey !== app.sourceKey) {
    const srcCanvas = sampleSourceCanvas(app.sourceImage, outW, outH, app.config);
    els.canvasOriginal.width = outW;
    els.canvasOriginal.height = outH;
    els.canvasOriginal.getContext('2d').drawImage(srcCanvas, 0, 0);

    const imgData = srcCanvas.getContext('2d').getImageData(0, 0, outW, outH);
    const copy = new Uint8ClampedArray(imgData.data);
    app.worker.postMessage(
      { type: 'SET_SOURCE', buffer: copy.buffer, outW, outH, version: sKey },
      [copy.buffer]
    );
    app.sourceKey = sKey;
  }

  const aKey = [
    app.config.algorithm,
    app.config.customCharset,
    app.config.edgeGlyphSetId,
    app.config.skyGlyphs,
    app.config.fontId,
    app.config.fontWeight,
    app.config.fontScale,
    cellW,
    cellH,
  ].join('|');

  if (aKey !== app.atlasKey) {
    app.atlas = buildGlyphAtlas(app.config, cellW, cellH);
    app.worker.postMessage({ type: 'SET_ATLAS', atlas: app.atlas, version: aKey });
    app.atlasKey = aKey;
  }

  app.busy = true;
  app.latestJobId += 1;
  setSpinner(true);

  const pal = PALETTES[app.config.paletteId]?.colors || PALETTES.cobaltCyan.colors;
  app.worker.postMessage({
    type: 'RENDER',
    jobId: app.latestJobId,
    config: app.config,
    animTime: app.animTime,
    paletteHexes: pal,
  });
  return app.latestJobId;
}

export function ensureFullResolutionRender() {
  return new Promise((resolve) => {
    if (!app.draftMode && !app.busy && app.lastRender) {
      resolve(app.lastRender);
      return;
    }
    const prevDraft = app.draftMode;
    app.draftMode = false;
    app.resolveFullRender = (res) => {
      app.draftMode = prevDraft;
      if (prevDraft) scheduleRender();
      resolve(res);
    };
    app.fullRenderJobId = triggerRender(true);
  });
}
