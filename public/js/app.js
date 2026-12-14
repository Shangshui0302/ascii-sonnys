import {
  CHARSETS,
  EDGE_GLYPH_SETS,
  FONTS,
  RESOLUTIONS,
  PALETTES,
  ALGORITHMS,
  DEFAULT_CONFIG,
  PRESET_CATEGORIES,
  STUDIO_PRESETS,
} from './presets.js';
import { buildGlyphAtlas, sortCharsByDensity } from './glyph-atlas.js';
import {
  downloadBlob,
  downloadText,
  exportPlainText,
  exportAnsiTrueColor,
  exportSvg,
  exportStandaloneHtml,
} from './exporters.js';
import { AsciiOceanBackground } from './ocean-bg.js';

const USER_PRESETS_KEY = 'ascii-sonnys-user-presets-v3';
const UI_THEME_KEY = 'ascii-sonnys-ui-theme-v3';
const BRAILLE_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const app = {
  view: 'landing', // landing | studio
  theme: 'dark', // dark | light
  oceanBg: null,

  config: clone(DEFAULT_CONFIG),
  history: [],
  historyIdx: -1,
  activePresetId: STUDIO_PRESETS[0].id,
  activeRail: 'engine',
  styleQuery: '',
  sourceImage: null,
  sourceName: '',
  wallpapers: [],

  // Viewport
  zoomMode: 'fit',
  zoom: 1,
  vpPanX: 0,
  vpPanY: 0,
  splitActive: false,
  splitRatio: 0.5,
  roiOverlayVisible: false,
  eyedropperActive: false,
  draftMode: false,

  // Animation & spinner
  animPlaying: false,
  animTime: 0,
  animLastTs: 0,
  spinnerTimer: null,
  spinnerIdx: 0,

  // Worker & caching
  worker: null,
  sourceKey: '',
  atlasKey: '',
  atlas: null,
  latestJobId: 0,
  busy: false,
  pendingRender: false,
  lastRender: null,
  resolveFullRender: null,
  fullRenderJobId: 0,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const els = {
  viewLanding: $('#view-landing'),
  viewStudio: $('#view-studio'),
  oceanCanvas: $('#ocean-canvas'),
  landingDropCard: $('#landing-drop-card'),
  landingFileInput: $('#landing-file-input'),
  landingThemeToggle: $('#landing-theme-toggle'),
  studioThemeToggle: $('#studio-theme-toggle'),

  workspace: $('#workspace'),
  sourceBadge: $('#source-name-badge'),
  algoBadge: $('#stage-algo-badge'),
  dimBadge: $('#stage-dim-badge'),
  statusTelemetry: $('#status-telemetry'),
  eyedropperHint: $('#eyedropper-hint'),
  stylesExplorer: $('#styles-explorer'),
  styleSearch: $('#style-search'),
  userPresetList: $('#user-preset-list'),
  recipeCount: $('#recipe-count'),
  wallpaperGrid: $('#wallpaper-grid'),
  wallCount: $('#wall-count'),
  dropZone: $('#drop-zone'),
  fileInput: $('#file-input'),
  dockFileInput: $('#dock-file-input'),
  jsonImportInput: $('#json-import-input'),
  stageHost: $('#stage-host'),
  canvasStack: $('#canvas-stack'),
  canvasOriginal: $('#canvas-original'),
  canvasOutput: $('#canvas-output'),
  splitLine: $('#split-line'),
  roiRing: $('#roi-ring'),
  spinner: $('#render-spinner'),
  fitBtn: $('#vp-fit'),
  toastContainer: $('#toast-container'),
  paletteSwatches: $('#palette-swatches'),
  algoDesc: $('#algo-desc'),
  hueSwatch: $('#hue-swatch'),
  hueReadout: $('#hue-readout'),
  codePreview: $('#code-preview'),
};

function toast(msg, kind = 'info', duration = 2600) {
  const div = document.createElement('div');
  div.className = `toast ${kind}`;
  div.textContent = `[${kind === 'ok' ? 'OK' : kind === 'err' ? 'ERR' : 'SYS'}] ${msg}`;
  els.toastContainer.appendChild(div);
  setTimeout(() => div.remove(), duration);
}

// ========================================================================
// THEME SYSTEM (LIGHT / DARK) & VIEW ROUTER (LANDING <-> WORKBENCH)
// ========================================================================
function applyTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark';
  app.theme = next;
  document.documentElement.dataset.theme = next;
  localStorage.setItem(UI_THEME_KEY, next);
  if (app.oceanBg) app.oceanBg.setTheme(next);

  const icon = next === 'light' ? '☀' : '☾';
  els.landingThemeToggle.querySelector('.theme-icon').textContent = icon;
  els.studioThemeToggle.querySelector('.theme-icon').textContent = icon;
}

function setView(viewName, updateHash = true) {
  app.view = viewName === 'studio' ? 'studio' : 'landing';
  const isStudio = app.view === 'studio';

  els.viewLanding.classList.toggle('hidden', isStudio);
  els.viewStudio.classList.toggle('hidden', !isStudio);

  if (updateHash) {
    history.replaceState(null, '', isStudio ? '#studio' : '#home');
  }

  if (isStudio) {
    if (app.oceanBg) app.oceanBg.stop();
    if (!app.sourceImage && app.wallpapers.length) {
      const def = app.wallpapers.find((w) => w.name === 'sonnyboys_bluesky.jpg') || app.wallpapers[0];
      loadImageFromUrl(def.url, def.name);
    } else if (app.sourceImage) {
      scheduleRender(true);
    }
    requestAnimationFrame(() => updateCanvasTransform());
  } else {
    toggleAnim(false);
    setEyedropper(false);
    if (app.oceanBg) app.oceanBg.start();
  }
}

// Render uploaded .txt / pasted text into a crisp monochrome high-res poster canvas
function renderTextPosterToDataUrl(rawText, isLight = false) {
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

async function handleIncomingFile(file, openStudio = true) {
  if (!file) return;
  const name = file.name || 'uploaded-file';
  const lower = name.toLowerCase();

  if (file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = async () => {
      if (openStudio) setView('studio');
      await loadImageFromUrl(reader.result, name);
      toast(`已载入图像：${name}`, 'ok');
    };
    reader.readAsDataURL(file);
    return;
  }

  if (lower.endsWith('.json') || file.type === 'application/json') {
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      app.config = { ...clone(DEFAULT_CONFIG), ...parsed };
      app.activePresetId = '';
      syncUiFromConfig();
      pushHistory();
      if (openStudio) setView('studio');
      scheduleRender(true);
      toast(`已导入配方：${name}`, 'ok');
    } catch {
      toast('JSON 格式无效', 'err');
    }
    return;
  }

  if (file.type.startsWith('text/') || lower.endsWith('.txt') || lower.endsWith('.md')) {
    const txt = await file.text();
    const dataUrl = renderTextPosterToDataUrl(txt, app.theme === 'light');
    if (openStudio) setView('studio');
    await loadImageFromUrl(dataUrl, `${name}`);
    toast(`已载入文本：${name}`, 'ok');
    return;
  }

  toast(`不支持的文件：${name}`, 'err');
}

// ========================================================================
// WORKBENCH CORE & RENDERING
// ========================================================================
function setSpinner(on) {
  if (on && !app.animPlaying) {
    els.spinner.classList.remove('hidden');
    if (!app.spinnerTimer) {
      app.spinnerTimer = setInterval(() => {
        app.spinnerIdx = (app.spinnerIdx + 1) % BRAILLE_FRAMES.length;
        els.spinner.textContent = `${BRAILLE_FRAMES[app.spinnerIdx]} RENDERING`;
      }, 75);
    }
  } else {
    els.spinner.classList.add('hidden');
    if (app.spinnerTimer) {
      clearInterval(app.spinnerTimer);
      app.spinnerTimer = null;
    }
  }
}

function asciiBar(val, min, max, len = 7) {
  const t = clamp((val - min) / Math.max(1e-6, max - min), 0, 1);
  const filled = Math.round(t * len);
  return '█'.repeat(filled) + '░'.repeat(len - filled);
}

function formatVal(v, step) {
  const s = String(step || '1');
  const dec = s.includes('.') ? s.split('.')[1].length : 0;
  return Number(v).toFixed(dec);
}

function rgbToHue(r, g, b) {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf);
  const d = max - min;
  if (d < 1e-4) return 0;
  let h = 0;
  if (max === rf) h = ((gf - bf) / d) % 6;
  else if (max === gf) h = (bf - rf) / d + 2;
  else h = (rf - gf) / d + 4;
  h = Math.round(h * 60);
  return h < 0 ? h + 360 : h;
}

function computeDimensions(cfg, isDraft = false) {
  const resPreset = RESOLUTIONS.find((r) => r.id === cfg.resolutionId);
  let outW = cfg.customWidth || 2560;
  let outH = cfg.customHeight || 1600;
  if (resPreset) {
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

  let cellW, cellH;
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

function pushHistory() {
  const snap = JSON.stringify(app.config);
  if (app.historyIdx >= 0 && app.history[app.historyIdx] === snap) return;
  app.history = app.history.slice(0, app.historyIdx + 1);
  app.history.push(snap);
  if (app.history.length > 50) app.history.shift();
  app.historyIdx = app.history.length - 1;
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('#btn-undo').disabled = app.historyIdx <= 0;
  $('#btn-redo').disabled = app.historyIdx >= app.history.length - 1;
}

function sampleSourceCanvas(img, outW, outH, cfg) {
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = cfg.bgColor || '#000000';
  ctx.fillRect(0, 0, outW, outH);

  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const zoom = cfg.cropZoom || 1.0;

  let dw, dh;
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

function compositeOutput(outBuf, outW, outH, cfg) {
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

function refreshCodePreview() {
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

function initWorker() {
  app.worker = new Worker('/js/engine-worker.js');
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
      updateCanvasTransform();
      updateRoiOverlay();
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

let renderDebounceTimer = null;
function scheduleRender(immediate = false) {
  if (app.view !== 'studio') return;
  if (immediate) {
    clearTimeout(renderDebounceTimer);
    triggerRender();
    return;
  }
  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(() => triggerRender(), 24);
}

function triggerRender(forceFullRes = false) {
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

function ensureFullResolutionRender() {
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

function updateCanvasTransform() {
  const out = els.canvasOutput;
  if (!out.width || !out.height || app.view !== 'studio') return;
  const hostW = els.stageHost.clientWidth - 44;
  const hostH = els.stageHost.clientHeight - 96;
  if (hostW <= 0 || hostH <= 0) return;

  if (app.zoomMode === 'fit') {
    app.zoom = Math.min(hostW / out.width, hostH / out.height, 1.0);
    if (out.width < 900) app.zoom = Math.min(hostW / out.width, hostH / out.height, 2.0);
    app.vpPanX = 0;
    app.vpPanY = 0;
  }

  els.canvasStack.style.width = `${out.width}px`;
  els.canvasStack.style.height = `${out.height}px`;
  els.canvasStack.style.transform = `translate(${app.vpPanX}px, ${app.vpPanY}px) scale(${app.zoom})`;
  els.fitBtn.textContent = app.zoomMode === 'fit' ? `FIT ${Math.round(app.zoom * 100)}%` : `${Math.round(app.zoom * 100)}%`;

  if (app.splitActive) {
    els.canvasOriginal.style.display = 'block';
    els.splitLine.classList.remove('hidden');
    const pct = clamp(app.splitRatio * 100, 0, 100);
    els.canvasOriginal.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    els.splitLine.style.left = `${pct}%`;
  } else {
    els.canvasOriginal.style.display = 'none';
    els.splitLine.classList.add('hidden');
  }
}

function updateRoiOverlay() {
  const show = app.roiOverlayVisible && app.config.roiEnabled;
  els.roiRing.classList.toggle('hidden', !show);
  if (!show || !els.canvasOutput.width) return;
  const w = els.canvasOutput.width;
  const h = els.canvasOutput.height;
  const d = (app.config.roiRadius || 0.16) * 2 * Math.min(w, h);
  els.roiRing.style.left = `${(app.config.roiX ?? 0.5) * 100}%`;
  els.roiRing.style.top = `${(app.config.roiY ?? 0.5) * 100}%`;
  els.roiRing.style.width = `${d}px`;
  els.roiRing.style.height = `${d}px`;
}

function setEyedropper(active) {
  app.eyedropperActive = active;
  els.stageHost.classList.toggle('picking-hue', active);
  $('#vp-eyedropper').classList.toggle('active', active);
  $('#btn-pick-hue').classList.toggle('active', active);
  els.eyedropperHint.textContent = active ? '⊕ 点击画布吸取色相 (ESC 取消)' : '';
}

function selectRail(railId) {
  app.activeRail = railId;
  $$('#tool-rail .rail-item').forEach((b) => b.classList.toggle('active', b.dataset.rail === railId));
  $$('.rail-pane').forEach((p) => p.classList.toggle('active', p.dataset.railPane === railId));
  if (railId === 'export') refreshCodePreview();
}

function selectLeftTab(tabId) {
  els.workspace.classList.remove('left-collapsed');
  $$('#left-subtabs .subtab').forEach((b) => b.classList.toggle('active', b.dataset.leftTab === tabId));
  $$('.left-pane').forEach((p) => p.classList.toggle('active', p.dataset.leftPane === tabId));
  setTimeout(updateCanvasTransform, 170);
}

// ========================================================================
// STYLES EXPLORER & RECIPES
// ========================================================================
function renderStylesExplorer() {
  const q = app.styleQuery.trim().toLowerCase();
  els.stylesExplorer.innerHTML = '';

  let totalMatched = 0;
  for (const cat of PRESET_CATEGORIES) {
    const items = STUDIO_PRESETS.filter((p) => {
      if (p.category !== cat.id) return false;
      if (!q) return true;
      return `${p.name} ${p.tags} ${p.desc} ${p.id}`.toLowerCase().includes(q);
    });
    if (!items.length) continue;
    totalMatched += items.length;

    const section = document.createElement('div');
    section.className = 'cat-block';
    section.innerHTML = `<div class="cat-title">${cat.label}</div><div class="style-grid"></div>`;
    const grid = section.querySelector('.style-grid');

    for (const preset of items) {
      const btn = document.createElement('button');
      btn.className = `style-tile ${app.activePresetId === preset.id ? 'active' : ''}`;
      btn.dataset.presetId = preset.id;
      btn.title = preset.desc;
      btn.innerHTML = `
        <pre class="tile-art">${preset.glyph}</pre>
        <div class="tile-name">${preset.name}</div>
        <div class="tile-tags">${preset.tags}</div>
      `;
      btn.addEventListener('click', () => applyPreset(preset, true));
      grid.appendChild(btn);
    }
    els.stylesExplorer.appendChild(section);
  }

  if (totalMatched === 0) {
    els.stylesExplorer.innerHTML = `<pre class="empty-ascii">╭───────────────────╮
│  NO MATCH FOUND   │
╰───────────────────╯</pre>`;
  }
}

function getUserPresets() {
  try {
    return JSON.parse(localStorage.getItem(USER_PRESETS_KEY) || '[]');
  } catch {
    return [];
  }
}

function renderUserPresets() {
  const list = getUserPresets();
  els.recipeCount.textContent = String(list.length);
  els.userPresetList.innerHTML = '';

  if (!list.length) {
    els.userPresetList.innerHTML = `<pre class="empty-ascii">╭─────────────────────╮
│   RECIPES: EMPTY    │
╰─────────────────────╯</pre>`;
    return;
  }

  list.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.className = 'recipe-card';
    btn.innerHTML = `
      <div class="recipe-head">
        <strong>★ ${p.name}</strong>
        <span class="recipe-del" data-del="${idx}" title="删除配方">[×]</span>
      </div>
      <span class="tile-tags">${p.config.algorithm} · ${p.config.cellW}×${p.config.cellH}px · ${p.config.colorMode}</span>
    `;
    btn.addEventListener('click', (e) => {
      if (e.target.dataset.del !== undefined) {
        e.stopPropagation();
        const cur = getUserPresets();
        cur.splice(idx, 1);
        localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(cur));
        renderUserPresets();
        toast('已删除配方');
        return;
      }
      app.config = { ...clone(DEFAULT_CONFIG), ...clone(p.config) };
      app.activePresetId = p.id;
      syncUiFromConfig();
      pushHistory();
      scheduleRender(true);
      toast(`已载入配方「${p.name}」`, 'ok');
    });
    els.userPresetList.appendChild(btn);
  });
}

function applyPreset(preset, renderNow = true) {
  app.config = { ...clone(DEFAULT_CONFIG), ...clone(preset.patch) };
  app.activePresetId = preset.id;
  if (app.config.animMode !== 'off' && app.view === 'studio') toggleAnim(true);
  else toggleAnim(false);
  syncUiFromConfig();
  pushHistory();
  if (renderNow) scheduleRender(true);
  toast(`已切换风格：${preset.name}`, 'ok');
}

// ========================================================================
// HYDRATE CONTROLS & SYNC UI
// ========================================================================
function hydrateControls() {
  const fillSelect = (id, entries) => {
    const sel = $(id);
    sel.innerHTML = '';
    for (const [val, label] of entries) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      sel.appendChild(opt);
    }
  };

  fillSelect('#ctrl-algorithm', ALGORITHMS.map((a) => [a.id, `${a.name} (${a.code})`]));
  fillSelect('#ctrl-charsetId', Object.entries(CHARSETS).map(([k, v]) => [k, v.label]));
  fillSelect('#ctrl-edgeGlyphSetId', Object.entries(EDGE_GLYPH_SETS).map(([k, v]) => [k, v.label]));
  fillSelect('#ctrl-fontId', FONTS.map((f) => [f.id, f.label]));
  fillSelect('#ctrl-resolutionId', RESOLUTIONS.map((r) => [r.id, r.label]));
  fillSelect('#ctrl-paletteId', Object.entries(PALETTES).map(([k, v]) => [k, v.label]));

  $$('.control[data-bind]').forEach((el) => {
    const key = el.dataset.bind;
    const label = el.dataset.label;
    const min = Number(el.dataset.min);
    const max = Number(el.dataset.max);
    const step = el.dataset.step;
    el.innerHTML = `
      <div class="ctrl-top">
        <span class="ctrl-label">${label}</span>
        <span class="ctrl-right">
          <span class="ctrl-meter" data-meter-for="${key}"></span>
          <span class="ctrl-val" title="双击重置默认" data-val-for="${key}"></span>
        </span>
      </div>
      <input type="range" min="${min}" max="${max}" step="${step}" data-range-for="${key}" />
    `;
    const input = el.querySelector('input');
    const valEl = el.querySelector('.ctrl-val');
    const meterEl = el.querySelector('.ctrl-meter');

    input.addEventListener('input', () => {
      const v = Number(input.value);
      app.config[key] = v;
      valEl.textContent = formatVal(v, step);
      meterEl.textContent = asciiBar(v, min, max);
      if (key === 'skyHueTarget') updateHueDisplay();
      updateRoiOverlay();
      scheduleRender();
    });
    input.addEventListener('change', () => pushHistory());
    valEl.addEventListener('dblclick', () => {
      app.config[key] = DEFAULT_CONFIG[key];
      syncUiFromConfig();
      pushHistory();
      scheduleRender(true);
    });
  });

  const bindInput = (selector, key, parser = (v) => v, eventName = 'change') => {
    const el = $(selector);
    if (!el) return;
    el.addEventListener(eventName, () => {
      app.config[key] = el.type === 'checkbox' ? el.checked : parser(el.value);
      if (key === 'charsetId' && CHARSETS[app.config.charsetId]) {
        app.config.customCharset = CHARSETS[app.config.charsetId].chars;
      }
      if (key === 'resolutionId') {
        const preset = RESOLUTIONS.find((r) => r.id === app.config.resolutionId);
        if (preset && preset.width > 0) {
          app.config.customWidth = preset.width;
          app.config.customHeight = preset.height;
        }
      }
      if (key === 'animMode') {
        if (app.config.animMode !== 'off' && !app.animPlaying) toggleAnim(true);
        if (app.config.animMode === 'off' && app.animPlaying) toggleAnim(false);
      }
      if (key === 'roiEnabled' && app.config.roiEnabled) {
        app.roiOverlayVisible = true;
        $('#vp-roi-vis').classList.add('active');
      }
      syncUiFromConfig();
      pushHistory();
      scheduleRender();
    });
  };

  bindInput('#ctrl-algorithm', 'algorithm');
  bindInput('#ctrl-charsetId', 'charsetId');
  bindInput('#ctrl-customCharset', 'customCharset', (v) => v, 'input');
  bindInput('#ctrl-fontId', 'fontId');
  bindInput('#ctrl-invert', 'invert');
  bindInput('#ctrl-edgeGlyphSetId', 'edgeGlyphSetId');
  bindInput('#ctrl-ditherMode', 'ditherMode');
  bindInput('#ctrl-brailleAdaptive', 'brailleAdaptive');
  bindInput('#ctrl-resolutionId', 'resolutionId');
  bindInput('#ctrl-customWidth', 'customWidth', Number);
  bindInput('#ctrl-customHeight', 'customHeight', Number);
  bindInput('#ctrl-fitMode', 'fitMode');
  bindInput('#ctrl-colorMode', 'colorMode');
  bindInput('#ctrl-monoColor', 'monoColor', (v) => v, 'input');
  bindInput('#ctrl-duotoneDark', 'duotoneDark', (v) => v, 'input');
  bindInput('#ctrl-duotoneMid', 'duotoneMid', (v) => v, 'input');
  bindInput('#ctrl-duotoneLight', 'duotoneLight', (v) => v, 'input');
  bindInput('#ctrl-paletteId', 'paletteId');
  bindInput('#ctrl-bgMode', 'bgMode');
  bindInput('#ctrl-bgColor', 'bgColor', (v) => v, 'input');
  bindInput('#ctrl-bgGradTop', 'bgGradTop', (v) => v, 'input');
  bindInput('#ctrl-bgGradBottom', 'bgGradBottom', (v) => v, 'input');
  bindInput('#ctrl-skyMode', 'skyMode');
  bindInput('#ctrl-skyUseHueMask', 'skyUseHueMask');
  bindInput('#ctrl-skyGlyphs', 'skyGlyphs', (v) => v, 'input');
  bindInput('#ctrl-roiEnabled', 'roiEnabled');
  bindInput('#ctrl-lumaMode', 'lumaMode');
  bindInput('#ctrl-animMode', 'animMode');
  bindInput('#ctrl-animLockEdges', 'animLockEdges');

  $$('#seg-gridMode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.config.gridMode = btn.dataset.val;
      syncUiFromConfig();
      pushHistory();
      scheduleRender(true);
    });
  });

  $$('#left-subtabs .subtab').forEach((btn) => {
    btn.addEventListener('click', () => selectLeftTab(btn.dataset.leftTab));
  });
  els.styleSearch.addEventListener('input', () => {
    app.styleQuery = els.styleSearch.value;
    renderStylesExplorer();
  });

  $$('#tool-rail .rail-item').forEach((btn) => {
    btn.addEventListener('click', () => selectRail(btn.dataset.rail));
  });

  $('#btn-sort-charset').addEventListener('click', () => {
    app.config.customCharset = sortCharsByDensity(
      app.config.customCharset,
      app.config.fontId,
      app.config.fontWeight
    );
    syncUiFromConfig();
    pushHistory();
    scheduleRender(true);
    toast('已按墨量排序', 'ok');
  });

  $('#btn-reset-tone').addEventListener('click', () => {
    const keys = ['lumaMode', 'exposure', 'brightness', 'contrast', 'gamma', 'shadows', 'highlights', 'saturation', 'hueShift', 'sharpen', 'denoise', 'posterize'];
    keys.forEach((k) => { app.config[k] = DEFAULT_CONFIG[k]; });
    syncUiFromConfig();
    pushHistory();
    scheduleRender(true);
    toast('已重置影调', 'ok');
  });

  $('#btn-reset-fx').addEventListener('click', () => {
    Object.assign(app.config, { bloomStrength: 0, rgbSplit: 0, scanlineStrength: 0, gridLines: 0, vignette: 0, grain: 0 });
    syncUiFromConfig();
    pushHistory();
    scheduleRender(true);
    toast('已清空特效', 'ok');
  });

  $('#btn-center-roi').addEventListener('click', () => {
    app.config.roiEnabled = true;
    app.config.roiX = 0.5;
    app.config.roiY = 0.5;
    app.roiOverlayVisible = true;
    $('#vp-roi-vis').classList.add('active');
    syncUiFromConfig();
    pushHistory();
    scheduleRender(true);
  });

  $('#btn-pick-hue').addEventListener('click', () => {
    setEyedropper(!app.eyedropperActive);
    if (app.eyedropperActive) toast('点击画布吸取目标色相');
  });
}

function updateHueDisplay() {
  const h = app.config.skyHueTarget ?? 215;
  els.hueSwatch.style.background = `hsl(${h}, 75%, 52%)`;
  els.hueReadout.textContent = `HSL(${h}°, ±${app.config.skyHueRange ?? 40}°)`;
}

function syncUiFromConfig() {
  const c = app.config;
  $$('.control[data-bind]').forEach((el) => {
    const key = el.dataset.bind;
    const min = Number(el.dataset.min);
    const max = Number(el.dataset.max);
    const input = el.querySelector('input');
    const valEl = el.querySelector('.ctrl-val');
    const meterEl = el.querySelector('.ctrl-meter');
    if (c[key] !== undefined) {
      input.value = c[key];
      valEl.textContent = formatVal(c[key], el.dataset.step);
      meterEl.textContent = asciiBar(c[key], min, max);
    }
  });

  const setVal = (id, v) => {
    const el = $(id);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v ?? '';
  };

  setVal('#ctrl-algorithm', c.algorithm);
  setVal('#ctrl-charsetId', c.charsetId);
  setVal('#ctrl-customCharset', c.customCharset);
  setVal('#ctrl-fontId', c.fontId);
  setVal('#ctrl-invert', c.invert);
  setVal('#ctrl-edgeGlyphSetId', c.edgeGlyphSetId);
  setVal('#ctrl-ditherMode', c.ditherMode);
  setVal('#ctrl-brailleAdaptive', c.brailleAdaptive);
  setVal('#ctrl-resolutionId', c.resolutionId);
  setVal('#ctrl-customWidth', c.customWidth);
  setVal('#ctrl-customHeight', c.customHeight);
  setVal('#ctrl-fitMode', c.fitMode);
  setVal('#ctrl-colorMode', c.colorMode);
  setVal('#ctrl-monoColor', c.monoColor);
  setVal('#ctrl-duotoneDark', c.duotoneDark);
  setVal('#ctrl-duotoneMid', c.duotoneMid);
  setVal('#ctrl-duotoneLight', c.duotoneLight);
  setVal('#ctrl-paletteId', c.paletteId);
  setVal('#ctrl-bgMode', c.bgMode);
  setVal('#ctrl-bgColor', c.bgColor);
  setVal('#ctrl-bgGradTop', c.bgGradTop);
  setVal('#ctrl-bgGradBottom', c.bgGradBottom);
  setVal('#ctrl-skyMode', c.skyMode);
  setVal('#ctrl-skyUseHueMask', c.skyUseHueMask);
  setVal('#ctrl-skyGlyphs', c.skyGlyphs);
  setVal('#ctrl-roiEnabled', c.roiEnabled);
  setVal('#ctrl-lumaMode', c.lumaMode);
  setVal('#ctrl-animMode', c.animMode);
  setVal('#ctrl-animLockEdges', c.animLockEdges);

  const algoMeta = ALGORITHMS.find((a) => a.id === c.algorithm);
  els.algoDesc.textContent = algoMeta ? algoMeta.desc : '';

  $$('.algo-params, .algo-sub').forEach((p) => {
    const list = (p.dataset.forAlgo || '').split(' ');
    p.classList.toggle('hidden', !list.includes(c.algorithm));
  });

  const usesCharset = !['braille', 'quadrant'].includes(c.algorithm);
  $('#charset-block').classList.toggle('hidden', !usesCharset);
  $('#font-field').classList.toggle('hidden', c.algorithm === 'quadrant');

  $$('#seg-gridMode button').forEach((b) => b.classList.toggle('active', b.dataset.val === c.gridMode));
  $('#grid-cell-controls').classList.toggle('hidden', c.gridMode !== 'cell');
  $('#grid-cols-controls').classList.toggle('hidden', c.gridMode !== 'cols');

  $$('.color-sub').forEach((p) => p.classList.toggle('hidden', p.dataset.forColor !== c.colorMode));
  $$('.bg-sub').forEach((p) => {
    const list = (p.dataset.forBg || '').split(' ');
    p.classList.toggle('hidden', !list.includes(c.bgMode));
  });

  $('#sky-sub-controls').classList.toggle('hidden', c.skyMode === 'normal');
  $('#sky-hue-controls').classList.toggle('hidden', !c.skyUseHueMask);
  $('#roi-sub-controls').classList.toggle('hidden', !c.roiEnabled);
  updateHueDisplay();

  const pal = PALETTES[c.paletteId];
  els.paletteSwatches.innerHTML = pal
    ? pal.colors.map((hex) => `<span style="background:${hex}" title="${hex}"></span>`).join('')
    : '';

  $$('.style-tile').forEach((card) => {
    card.classList.toggle('active', card.dataset.presetId === app.activePresetId);
  });

  updateRoiOverlay();
}

// ========================================================================
// WALLPAPER LIBRARY
// ========================================================================
async function loadWallpaperLibrary() {
  try {
    const resp = await fetch('/api/wallpapers');
    const data = await resp.json();
    app.wallpapers = data.wallpapers || [];
    els.wallCount.textContent = String(app.wallpapers.length);
    els.wallpaperGrid.innerHTML = '';

    for (const w of app.wallpapers) {
      const btn = document.createElement('button');
      btn.className = `wall-thumb ${w.name === app.sourceName ? 'active' : ''}`;
      btn.dataset.name = w.name;
      btn.innerHTML = `<img src="${w.url}" loading="lazy" alt="${w.name}" /><span>${w.name}</span>`;
      btn.addEventListener('click', () => loadImageFromUrl(w.url, w.name));
      els.wallpaperGrid.appendChild(btn);
    }

    if (app.view === 'studio' && !app.sourceImage && app.wallpapers.length) {
      const target = app.wallpapers.find((w) => w.name === 'sonnyboys_bluesky.jpg') || app.wallpapers[0];
      await loadImageFromUrl(target.url, target.name);
    }
  } catch (err) {
    toast(`壁纸库加载失败: ${err.message}`, 'err');
  }
}

function loadImageFromUrl(url, name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      app.sourceImage = img;
      app.sourceName = name;
      app.sourceKey = '';
      els.sourceBadge.textContent = `${name} [${img.naturalWidth}×${img.naturalHeight}]`;
      $$('.wall-thumb').forEach((b) => b.classList.toggle('active', b.dataset.name === name));
      scheduleRender(true);
      resolve();
    };
    img.onerror = (e) => {
      toast(`图片加载失败: ${name}`, 'err');
      reject(e);
    };
    img.src = url;
  });
}

// ========================================================================
// ANIMATION, VIEWPORT & EXPORTERS
// ========================================================================
function toggleAnim(force) {
  const next = force !== undefined ? force : !app.animPlaying;
  app.animPlaying = next;
  if (next && app.config.animMode === 'off') {
    app.config.animMode = 'cloudShimmer';
    syncUiFromConfig();
  }
  const btn = $('#vp-anim-toggle');
  btn.classList.toggle('active', next);
  btn.textContent = next ? '⏸ 暂停' : '▶ 播放';
  if (next) {
    app.animLastTs = performance.now();
    requestAnimationFrame(animTick);
  }
}

function animTick(ts) {
  if (!app.animPlaying || app.view !== 'studio') return;
  const dt = Math.min(0.1, (ts - app.animLastTs) / 1000);
  app.animLastTs = ts;
  app.animTime += dt;
  if (!app.busy) triggerRender();
  requestAnimationFrame(animTick);
}

function bindViewportInteractions() {
  let panning = false;
  let panStart = { x: 0, y: 0, ox: 0, oy: 0 };
  let draggingSplit = false;
  let draggingRoi = false;

  els.stageHost.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    app.zoomMode = 'custom';
    app.zoom = clamp(app.zoom * factor, 0.12, 8.0);
    updateCanvasTransform();
  }, { passive: false });

  els.stageHost.addEventListener('mousedown', (e) => {
    if (app.eyedropperActive) {
      const rect = els.canvasStack.getBoundingClientRect();
      const nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 0.999);
      const ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 0.999);
      const orig = els.canvasOriginal;
      if (orig.width && orig.height) {
        const px = Math.floor(nx * orig.width);
        const py = Math.floor(ny * orig.height);
        const d = orig.getContext('2d', { willReadFrequently: true }).getImageData(px, py, 1, 1).data;
        const hue = rgbToHue(d[0], d[1], d[2]);
        if (app.config.skyMode === 'normal') app.config.skyMode = 'sparse';
        app.config.skyUseHueMask = true;
        app.config.skyHueTarget = hue;
        setEyedropper(false);
        selectRail('regions');
        syncUiFromConfig();
        pushHistory();
        scheduleRender(true);
        toast(`已吸取色相 ${hue}°`, 'ok');
      }
      return;
    }

    if (e.target.closest('.split-line')) { draggingSplit = true; return; }
    if (e.target.closest('.roi-ring')) { draggingRoi = true; return; }
    panning = true;
    els.stageHost.classList.add('panning');
    panStart = { x: e.clientX, y: e.clientY, ox: app.vpPanX, oy: app.vpPanY };
  });

  window.addEventListener('mousemove', (e) => {
    if (draggingSplit) {
      const rect = els.canvasStack.getBoundingClientRect();
      app.splitRatio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      updateCanvasTransform();
      return;
    }
    if (draggingRoi) {
      const rect = els.canvasStack.getBoundingClientRect();
      app.config.roiX = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      app.config.roiY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      syncUiFromConfig();
      scheduleRender();
      return;
    }
    if (panning) {
      app.zoomMode = 'custom';
      app.vpPanX = panStart.ox + (e.clientX - panStart.x);
      app.vpPanY = panStart.oy + (e.clientY - panStart.y);
      updateCanvasTransform();
    }
  });

  window.addEventListener('mouseup', () => {
    if (draggingRoi) pushHistory();
    panning = false;
    draggingSplit = false;
    draggingRoi = false;
    els.stageHost.classList.remove('panning');
  });

  window.addEventListener('resize', updateCanvasTransform);

  $('#vp-zoom-in').addEventListener('click', () => { app.zoomMode = 'custom'; app.zoom = clamp(app.zoom * 1.25, 0.12, 8.0); updateCanvasTransform(); });
  $('#vp-zoom-out').addEventListener('click', () => { app.zoomMode = 'custom'; app.zoom = clamp(app.zoom / 1.25, 0.12, 8.0); updateCanvasTransform(); });
  $('#vp-fit').addEventListener('click', () => { app.zoomMode = 'fit'; updateCanvasTransform(); });
  $('#vp-100').addEventListener('click', () => { app.zoomMode = 'custom'; app.zoom = 1.0; app.vpPanX = 0; app.vpPanY = 0; updateCanvasTransform(); });
  $('#vp-split').addEventListener('click', () => { app.splitActive = !app.splitActive; $('#vp-split').classList.toggle('active', app.splitActive); updateCanvasTransform(); });
  $('#vp-roi-vis').addEventListener('click', () => {
    app.roiOverlayVisible = !app.roiOverlayVisible;
    if (app.roiOverlayVisible && !app.config.roiEnabled) {
      app.config.roiEnabled = true;
      syncUiFromConfig();
      scheduleRender();
    }
    $('#vp-roi-vis').classList.toggle('active', app.roiOverlayVisible);
    updateRoiOverlay();
  });
  $('#vp-eyedropper').addEventListener('click', () => setEyedropper(!app.eyedropperActive));
  $('#vp-zen').addEventListener('click', () => {
    const active = els.workspace.classList.toggle('zen-mode');
    $('#vp-zen').classList.toggle('active', active);
    setTimeout(updateCanvasTransform, 170);
  });
  $('#vp-draft').addEventListener('click', () => {
    app.draftMode = !app.draftMode;
    $('#vp-draft').classList.toggle('active', app.draftMode);
    app.sourceKey = '';
    app.atlasKey = '';
    scheduleRender(true);
    toast(app.draftMode ? '已开启极速预览' : '已恢复 1:1 渲染');
  });
  $('#vp-anim-toggle').addEventListener('click', () => toggleAnim());
  $('#dock-library').addEventListener('click', () => selectLeftTab('library'));
  $('#dock-as-code').addEventListener('click', () => selectRail('export'));
}

async function handleExport(kind) {
  const baseName = (app.sourceName || 'ascii').replace(/\.[^.]+$/, '');
  const stamp = `${baseName}-${app.config.algorithm}`;

  if (kind === 'json') {
    downloadText(JSON.stringify(app.config, null, 2), `${stamp}-recipe.json`, 'application/json');
    toast('已导出 JSON', 'ok');
    return;
  }

  toast('正在导出 1:1 原生分辨率...', 'info', 1600);
  const res = await ensureFullResolutionRender();
  const chars = app.atlas.chars;

  if (kind === 'png') {
    els.canvasOutput.toBlob((blob) => { downloadBlob(blob, `${stamp}-${res.outW}x${res.outH}.png`); toast(`已导出 ${res.outW}×${res.outH} PNG`, 'ok'); }, 'image/png');
  } else if (kind === 'webp') {
    els.canvasOutput.toBlob((blob) => { downloadBlob(blob, `${stamp}-${res.outW}x${res.outH}.webp`); toast(`已导出 WebP`, 'ok'); }, 'image/webp', 0.96);
  } else if (kind === 'svg') {
    downloadText(exportSvg(res.grid, chars, res.outW, res.outH, res.cellW, res.cellH, app.config), `${stamp}.svg`, 'image/svg+xml;charset=utf-8');
    toast('已导出 SVG', 'ok');
  } else if (kind === 'ansi-transparent' || kind === 'ansi-bg') {
    downloadText(exportAnsiTrueColor(res.grid, chars, kind === 'ansi-bg'), `${stamp}-${res.cols}x${res.rows}-ansi.txt`);
    toast(`已导出 ${res.cols}×${res.rows} ANSI`, 'ok', 3200);
  } else if (kind === 'txt') {
    downloadText(exportPlainText(res.grid, chars), `${stamp}-${res.cols}x${res.rows}.txt`);
    toast('已导出 TXT', 'ok');
  } else if (kind === 'html') {
    downloadText(exportStandaloneHtml(res.grid, chars, app.config), `${stamp}.html`, 'text/html;charset=utf-8');
    toast('已导出 HTML', 'ok');
  } else if (kind === 'mp4') {
    await exportLoopMp4(stamp);
  }
}

async function exportLoopMp4(stamp) {
  if (app.config.animMode === 'off') { app.config.animMode = 'cloudShimmer'; syncUiFromConfig(); }
  const wasPlaying = app.animPlaying;
  toggleAnim(false);
  const fps = 20;
  const totalFrames = 60;
  const frames = [];
  toast(`正在渲染 ${totalFrames} 帧并封装 MP4...`, 'info', 6000);

  const prevDraft = app.draftMode;
  app.draftMode = false;
  for (let i = 0; i < totalFrames; i++) {
    const speed = app.config.animSpeed || 0.6;
    app.animTime = (i / totalFrames) * (Math.PI / speed);
    await new Promise((resolve) => {
      app.resolveFullRender = resolve;
      app.fullRenderJobId = triggerRender(true);
    });
    frames.push(els.canvasOutput.toDataURL('image/png'));
  }
  app.draftMode = prevDraft;

  try {
    const resp = await fetch('/api/export-mp4', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fps, frames }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    downloadBlob(await resp.blob(), `${stamp}-loop.mp4`);
    toast('MP4 导出完成', 'ok');
  } catch (err) {
    toast(`MP4 导出失败: ${err.message}`, 'err', 5000);
  } finally {
    if (wasPlaying) toggleAnim(true);
  }
}

async function saveToWallpapers() {
  toast('正在保存 1:1 壁纸...', 'info', 2000);
  const res = await ensureFullResolutionRender();
  const base = (app.sourceName || 'wallpaper').replace(/\.[^.]+$/, '');
  const filename = prompt('保存到 ~/Pictures/Wallpapers 的文件名：', `${base}-ascii-${app.config.algorithm}-${res.outW}x${res.outH}.png`);
  if (!filename) return;
  try {
    const resp = await fetch('/api/save-wallpaper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, dataUrl: els.canvasOutput.toDataURL('image/png') }),
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error);
    toast(`已保存到 ${json.path}`, 'ok', 4200);
    loadWallpaperLibrary();
  } catch (err) {
    toast(`保存失败: ${err.message}`, 'err', 4200);
  }
}

async function previewViaAwww() {
  toast('正在通过 awww 应用桌面预览...', 'info', 2000);
  await ensureFullResolutionRender();
  try {
    const resp = await fetch('/api/preview-awww', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: els.canvasOutput.toDataURL('image/png') }),
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error);
    toast('已通过 awww 应用到桌面', 'ok', 3500);
  } catch (err) {
    toast(err.message, 'err', 4200);
  }
}

function bindGlobalEvents() {
  const toggleTheme = () => applyTheme(app.theme === 'dark' ? 'light' : 'dark');
  els.landingThemeToggle.addEventListener('click', toggleTheme);
  els.studioThemeToggle.addEventListener('click', toggleTheme);

  $('#btn-enter-studio-hero').addEventListener('click', () => setView('studio'));
  $('#btn-back-home').addEventListener('click', () => setView('landing'));
  window.addEventListener('hashchange', () => {
    setView(location.hash === '#studio' ? 'studio' : 'landing', false);
  });

  const onFilePick = (e) => {
    const file = e.target.files?.[0];
    if (file) handleIncomingFile(file, true);
    e.target.value = '';
  };
  els.landingFileInput.addEventListener('change', onFilePick);
  els.fileInput.addEventListener('change', onFilePick);
  els.dockFileInput.addEventListener('change', onFilePick);

  const pickerActionEl = $('.picker-action');
  ['dragenter', 'dragover'].forEach((ev) => {
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      els.landingDropCard.classList.add('dragover');
      els.dropZone.classList.add('dragover');
      if (pickerActionEl) pickerActionEl.textContent = '↓';
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      els.landingDropCard.classList.remove('dragover');
      els.dropZone.classList.remove('dragover');
      if (pickerActionEl) pickerActionEl.textContent = '+';
    });
  });
  window.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleIncomingFile(file, true);
  });
  window.addEventListener('paste', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
    if (item) {
      handleIncomingFile(item.getAsFile(), true);
      return;
    }
    const text = e.clipboardData?.getData('text/plain');
    if (text && app.view === 'landing') {
      const dataUrl = renderTextPosterToDataUrl(text, app.theme === 'light');
      setView('studio');
      loadImageFromUrl(dataUrl, 'pasted-text.png');
    }
  });

  const toggleLeft = () => {
    els.workspace.classList.toggle('left-collapsed');
    setTimeout(updateCanvasTransform, 170);
  };
  $('#btn-toggle-styles').addEventListener('click', toggleLeft);
  $('#btn-collapse-left').addEventListener('click', toggleLeft);

  $('#btn-undo').addEventListener('click', () => {
    if (app.historyIdx > 0) {
      app.historyIdx -= 1;
      app.config = JSON.parse(app.history[app.historyIdx]);
      syncUiFromConfig();
      updateHistoryButtons();
      scheduleRender(true);
    }
  });
  $('#btn-redo').addEventListener('click', () => {
    if (app.historyIdx < app.history.length - 1) {
      app.historyIdx += 1;
      app.config = JSON.parse(app.history[app.historyIdx]);
      syncUiFromConfig();
      updateHistoryButtons();
      scheduleRender(true);
    }
  });
  $('#btn-reset').addEventListener('click', () => applyPreset(STUDIO_PRESETS[0], true));
  $('#btn-randomize').addEventListener('click', () => {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    app.config.algorithm = pick(['shape6d', 'sobel', 'luminance', 'template', 'braille', 'flow']);
    const ck = pick(Object.keys(CHARSETS));
    app.config.charsetId = ck;
    app.config.customCharset = CHARSETS[ck].chars;
    app.config.cellW = pick([5, 6, 7, 8, 10]);
    app.config.cellH = Math.round(app.config.cellW * 1.65);
    app.config.bgMode = pick(['originalDim', 'solid', 'originalDim']);
    app.config.bgDim = Number((0.42 + Math.random() * 0.35).toFixed(2));
    app.config.bloomStrength = Number((Math.random() * 0.3).toFixed(2));
    app.activePresetId = '';
    syncUiFromConfig();
    pushHistory();
    scheduleRender(true);
    toast(`随机变体：${app.config.algorithm}`, 'ok');
  });

  $('#btn-quick-export').addEventListener('click', () => handleExport('png'));
  $('#btn-save-wallpaper').addEventListener('click', saveToWallpapers);
  $('#btn-export-save-wall').addEventListener('click', saveToWallpapers);
  $('#btn-preview-awww').addEventListener('click', previewViaAwww);
  $('#btn-export-awww').addEventListener('click', previewViaAwww);
  $('#btn-export-mp4-panel').addEventListener('click', () => handleExport('mp4'));
  $('#btn-export-json-left').addEventListener('click', () => handleExport('json'));
  $$('[data-export]').forEach((btn) => btn.addEventListener('click', () => handleExport(btn.dataset.export)));

  $('#btn-copy-ascii').addEventListener('click', async () => {
    if (!app.lastRender || !app.atlas) return;
    await navigator.clipboard.writeText(exportPlainText(app.lastRender.grid, app.atlas.chars));
    toast(`已复制 ${app.lastRender.cols}×${app.lastRender.rows} 文本`, 'ok');
  });

  $('#btn-save-user-preset').addEventListener('click', () => {
    const name = prompt('配方名称：', `Recipe #${getUserPresets().length + 1}`);
    if (!name) return;
    const list = getUserPresets();
    const id = `user-${Date.now()}`;
    list.unshift({ id, name, config: clone(app.config) });
    localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(list));
    app.activePresetId = id;
    renderUserPresets();
    toast(`已保存配方「${name}」`, 'ok');
  });

  $('#btn-import-json').addEventListener('click', () => els.jsonImportInput.click());
  els.jsonImportInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleIncomingFile(file, true);
    e.target.value = '';
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.eyedropperActive) { setEyedropper(false); return; }
    if (app.view !== 'studio') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); $('#btn-undo').click(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); $('#btn-redo').click(); }
    else if (k === 'b') $('#vp-split').click();
    else if (k === 'r') $('#vp-roi-vis').click();
    else if (k === 'i') $('#vp-eyedropper').click();
    else if (e.key === ' ') { e.preventDefault(); toggleAnim(); }
    else if (k === '0') $('#vp-fit').click();
    else if (k === '1') $('#vp-100').click();
    else if (e.key === 'Tab') { e.preventDefault(); $('#vp-zen').click(); }
  });
}

async function boot() {
  app.oceanBg = new AsciiOceanBackground(els.oceanCanvas);
  const urlTheme = new URLSearchParams(location.search).get('theme');
  applyTheme(urlTheme === 'light' || urlTheme === 'dark' ? urlTheme : (localStorage.getItem(UI_THEME_KEY) || 'dark'));

  initWorker();
  hydrateControls();
  renderStylesExplorer();
  renderUserPresets();
  bindViewportInteractions();
  bindGlobalEvents();

  app.config = { ...clone(DEFAULT_CONFIG), ...clone(STUDIO_PRESETS[0].patch) };
  app.activePresetId = STUDIO_PRESETS[0].id;
  syncUiFromConfig();
  pushHistory();

  const initialView = location.hash === '#studio' ? 'studio' : 'landing';
  setView(initialView, false);

  await loadWallpaperLibrary();
}

boot();
