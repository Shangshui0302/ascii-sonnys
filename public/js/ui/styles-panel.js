import { DEFAULT_CONFIG, PRESET_CATEGORIES, STUDIO_PRESETS } from '../config/presets.js';
import { USER_PRESETS_KEY, app, clone, els, pushHistory, toast } from '../state/store.js';
import { scheduleRender } from '../engine/renderer.js';
import { syncUiFromConfig } from './controls.js';
import { toggleAnim } from './viewport.js';

export function getUserPresets() {
  try {
    return JSON.parse(localStorage.getItem(USER_PRESETS_KEY) || '[]');
  } catch {
    return [];
  }
}

export function applyPreset(preset, renderNow = true) {
  app.config = { ...clone(DEFAULT_CONFIG), ...clone(preset.patch) };
  app.activePresetId = preset.id;
  if (app.config.animMode !== 'off' && app.view === 'studio') toggleAnim(true, { onConfigChanged: syncUiFromConfig });
  else toggleAnim(false);
  syncUiFromConfig();
  pushHistory();
  if (renderNow) scheduleRender(true);
  toast(`已切换风格：${preset.name}`, 'ok');
}

export function renderStylesExplorer() {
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

export function renderUserPresets() {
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
