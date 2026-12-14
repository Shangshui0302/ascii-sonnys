import {
  ALGORITHMS,
  CHARSETS,
  EDGE_GLYPH_SETS,
  FONTS,
  PALETTES,
  RESOLUTIONS,
} from '../config/constants.js';
import { DEFAULT_CONFIG } from '../config/presets.js';
import {
  $,
  $$,
  app,
  asciiBar,
  els,
  formatVal,
  pushHistory,
  toast,
} from '../state/store.js';
import { sortCharsByDensity } from '../engine/glyph-atlas.js';
import { scheduleRender } from '../engine/renderer.js';
import {
  selectLeftTab,
  selectRail,
  setEyedropper,
  toggleAnim,
  updateRoiOverlay,
} from './viewport.js';

export function updateHueDisplay() {
  const h = app.config.skyHueTarget ?? 215;
  els.hueSwatch.style.background = `hsl(${h}, 75%, 52%)`;
  els.hueReadout.textContent = `HSL(${h}°, ±${app.config.skyHueRange ?? 40}°)`;
}

export function syncUiFromConfig() {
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

export function hydrateControls({ onStyleSearch }) {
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
        if (app.config.animMode !== 'off' && !app.animPlaying) {
          toggleAnim(true, { onConfigChanged: syncUiFromConfig });
        }
        if (app.config.animMode === 'off' && app.animPlaying) {
          toggleAnim(false);
        }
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
    if (onStyleSearch) onStyleSearch();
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
