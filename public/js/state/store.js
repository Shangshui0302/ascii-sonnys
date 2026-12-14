import { DEFAULT_CONFIG, STUDIO_PRESETS } from '../config/presets.js';

export const USER_PRESETS_KEY = 'ascii-sonnys-user-presets-v3';
export const UI_THEME_KEY = 'ascii-sonnys-ui-theme-v3';
export const BRAILLE_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export const clone = (o) => JSON.parse(JSON.stringify(o));
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => Array.from(document.querySelectorAll(sel));

export const app = {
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
  rawCanvas: null,
};

export const els = {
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

export function toast(msg, kind = 'info', duration = 2600) {
  const div = document.createElement('div');
  div.className = `toast ${kind}`;
  div.textContent = `[${kind === 'ok' ? 'OK' : kind === 'err' ? 'ERR' : 'SYS'}] ${msg}`;
  els.toastContainer.appendChild(div);
  setTimeout(() => div.remove(), duration);
}

export function setSpinner(on) {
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

export function asciiBar(val, min, max, len = 7) {
  const t = clamp((val - min) / Math.max(1e-6, max - min), 0, 1);
  const filled = Math.round(t * len);
  return '█'.repeat(filled) + '░'.repeat(len - filled);
}

export function formatVal(v, step) {
  const s = String(step || '1');
  const dec = s.includes('.') ? s.split('.')[1].length : 0;
  return Number(v).toFixed(dec);
}

export function rgbToHue(r, g, b) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  if (d < 1e-4) return 0;
  let h = 0;
  if (max === rf) h = ((gf - bf) / d) % 6;
  else if (max === gf) h = (bf - rf) / d + 2;
  else h = (rf - gf) / d + 4;
  h = Math.round(h * 60);
  return h < 0 ? h + 360 : h;
}

export function updateHistoryButtons() {
  $('#btn-undo').disabled = app.historyIdx <= 0;
  $('#btn-redo').disabled = app.historyIdx >= app.history.length - 1;
}

export function pushHistory() {
  const snap = JSON.stringify(app.config);
  if (app.historyIdx >= 0 && app.history[app.historyIdx] === snap) return;
  app.history = app.history.slice(0, app.historyIdx + 1);
  app.history.push(snap);
  if (app.history.length > 50) app.history.shift();
  app.historyIdx = app.history.length - 1;
  updateHistoryButtons();
}
