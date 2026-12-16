import { ALGORITHMS } from '../config/constants.js';
import { BUILTIN_RECIPES, PRESET_CATEGORIES } from '../config/presets.js';
import { deleteUserRecipe, listUserRecipes } from '../state/recipes.js';
import { app, clone, els, pushHistory, toast } from '../state/store.js';
import { scheduleRender } from '../engine/renderer.js';
import { syncUiFromConfig } from './controls.js';
import { toggleAnim } from './viewport.js';

// One apply path for built-in recipes and user recipes: load the snapshot.
export function applyRecipe(recipe, renderNow = true) {
  app.config = clone(recipe.config);
  app.activePresetId = recipe.id;
  if (app.config.animMode !== 'off' && app.view === 'studio') toggleAnim(true, { onConfigChanged: syncUiFromConfig });
  else toggleAnim(false);
  syncUiFromConfig();
  pushHistory();
  if (renderNow) scheduleRender(true);
  toast(`已载入配方：${recipe.name}`, 'ok');
}

function buildRecipeTile(recipe) {
  const config = recipe.config;
  const algo = ALGORITHMS.find((a) => a.id === config.algorithm);
  const btn = document.createElement('button');
  btn.className = `style-tile ${recipe.builtin ? '' : 'recipe-tile'} ${app.activePresetId === recipe.id ? 'active' : ''}`.trim();
  btn.dataset.presetId = recipe.id;
  btn.title = recipe.desc || '载入配方';
  btn.innerHTML = `<pre class="tile-art"></pre>`;

  const art = btn.querySelector('.tile-art');
  art.textContent = recipe.glyph || `★ ${algo ? algo.code : config.algorithm}`;

  const name = document.createElement('div');
  name.className = 'tile-name';
  name.textContent = recipe.name;

  const tags = document.createElement('div');
  tags.className = 'tile-tags';
  tags.textContent = recipe.tags || `${config.cellW}×${config.cellH}px · ${config.colorMode} · ${config.bgMode}`;

  if (recipe.builtin) {
    btn.append(name, tags);
  } else {
    const del = document.createElement('span');
    del.className = 'recipe-del';
    del.title = '删除配方';
    del.textContent = '[×]';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteUserRecipe(recipe.id);
      if (app.activePresetId === recipe.id) app.activePresetId = '';
      renderStylesExplorer();
      toast('已删除配方');
    });
    const head = document.createElement('div');
    head.className = 'recipe-head';
    head.append(name, del);
    btn.append(head, tags);
  }

  btn.addEventListener('click', () => applyRecipe(recipe, true));
  return btn;
}

function buildSection(title, recipes, count = recipes.length) {
  const section = document.createElement('div');
  section.className = 'cat-block';
  section.innerHTML = `<div class="cat-title">${title}<span class="cat-count">${count}</span></div>`;

  if (recipes.length) {
    const grid = document.createElement('div');
    grid.className = 'style-grid';
    for (const recipe of recipes) grid.appendChild(buildRecipeTile(recipe));
    section.appendChild(grid);
  } else {
    const hint = document.createElement('p');
    hint.className = 'field-hint recipe-empty';
    hint.textContent = '暂无配方 · 用上方「保存当前配方」固化当前参数';
    section.appendChild(hint);
  }
  return section;
}

export function renderStylesExplorer() {
  const q = app.styleQuery.trim().toLowerCase();
  els.stylesExplorer.innerHTML = '';

  const matches = (recipe, extra = '') =>
    !q || `${recipe.name} ${recipe.tags || ''} ${recipe.desc || ''} ${recipe.id} ${extra}`.toLowerCase().includes(q);

  const userRecipes = listUserRecipes().filter((recipe) => matches(recipe, recipe.config.algorithm));
  let totalMatched = userRecipes.length;

  if (userRecipes.length || !q) {
    const section = buildSection('/ 我的配方', userRecipes);
    els.stylesExplorer.appendChild(section);
  }

  for (const cat of PRESET_CATEGORIES) {
    const items = BUILTIN_RECIPES.filter((recipe) => recipe.category === cat.id && matches(recipe, ''));
    if (!items.length) continue;
    totalMatched += items.length;
    els.stylesExplorer.appendChild(buildSection(cat.label, items));
  }

  if (totalMatched === 0) {
    els.stylesExplorer.innerHTML = `<pre class="empty-ascii">╭───────────────────╮
│  NO MATCH FOUND   │
╰───────────────────╯</pre>`;
  }
}
