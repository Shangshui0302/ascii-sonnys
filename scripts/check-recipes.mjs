// Recipe consistency check — the business invariant behind the workbench:
// a preset is nothing but a built-in recipe, a recipe is a complete snapshot of
// the configurable options, and every option value is typeable in the inspector.
//
// Usage: npm run check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALGORITHMS,
  CHARSETS,
  EDGE_GLYPH_SETS,
  FONTS,
  PALETTES,
  RESOLUTIONS,
} from '../frontend/js/config/constants.js';
import { NUMERIC_OPTIONS } from '../frontend/js/config/options.js';
import { BUILTIN_RECIPES, DEFAULT_CONFIG } from '../frontend/js/config/presets.js';
import { CONFIG_KEYS, createRecipe, normalizeConfig } from '../frontend/js/state/recipes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'frontend/index.html'), 'utf8');
const problems = [];
const fail = (msg) => problems.push(msg);

const unique = (list) => [...new Set(list)];
const bindKeys = unique([...html.matchAll(/data-bind="([^"]+)"/g)].map((m) => m[1]));
const ctrlIds = unique([...html.matchAll(/id="ctrl-([A-Za-z0-9]+)"/g)].map((m) => m[1]));
const segmentedKeys = /id="seg-gridMode"/.test(html) ? ['gridMode'] : [];
const sliderKeys = unique([...html.matchAll(/<div class="control" data-bind="([^"]+)"/g)].map((m) => m[1]));

// Static <select> options; the ones filled from constants.js are checked below.
const selectOptions = {};
for (const m of html.matchAll(/<select id="ctrl-([A-Za-z0-9]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
  selectOptions[m[1]] = [...m[2].matchAll(/value="([^"]*)"/g)].map((o) => o[1]);
}

const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 1. Option space is closed and fully wired.
for (const key of CONFIG_KEYS) {
  if (!bindKeys.includes(key) && !ctrlIds.includes(key) && !segmentedKeys.includes(key)) {
    fail(`配置项没有控件：${key}`);
  }
}
for (const key of [...bindKeys, ...ctrlIds, ...segmentedKeys]) {
  if (!CONFIG_KEYS.includes(key)) fail(`控件绑定了不存在的配置项：${key}`);
}
for (const key of bindKeys) {
  if (!sliderKeys.includes(key)) fail(`data-bind 不在带了规格的滑块容器上：${key}`);
}
for (const key of sliderKeys) {
  if (!NUMERIC_OPTIONS[key]) fail(`滑块缺少数值规格：${key}`);
}
for (const key of Object.keys(NUMERIC_OPTIONS)) {
  const spec = NUMERIC_OPTIONS[key];
  if (!CONFIG_KEYS.includes(key)) fail(`数值规格指向不存在的配置项：${key}`);
  if (!sliderKeys.includes(key)) fail(`数值规格没有对应的滑块：${key}`);
  if (!(spec.min < spec.max)) fail(`数值规格范围非法：${key}`);
  if (!(spec.step > 0)) fail(`数值规格步长非法：${key}`);
}

// 2. Every built-in preset is a recipe with a complete snapshot.
const ids = new Set();
for (const recipe of BUILTIN_RECIPES) {
  if (!recipe.id || !recipe.name) fail(`内置配方缺少 id / name：${JSON.stringify(recipe).slice(0, 60)}`);
  if (ids.has(recipe.id)) fail(`配方 id 重复：${recipe.id}`);
  ids.add(recipe.id);
  if (!recipe.builtin) fail(`内置配方未标记 builtin：${recipe.id}`);
  if ('patch' in recipe) fail(`配方仍以 patch 形式暴露：${recipe.id}`);

  const keys = Object.keys(recipe.config).sort();
  if (!deepEqual(keys, [...CONFIG_KEYS].sort())) {
    const missing = CONFIG_KEYS.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !CONFIG_KEYS.includes(k));
    fail(`配方 ${recipe.id} 不是完整快照，缺 ${missing.join(',') || '-'} 多 ${extra.join(',') || '-'}`);
  }

  for (const [key, value] of Object.entries(recipe.config)) {
    const spec = NUMERIC_OPTIONS[key];
    if (spec) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        fail(`配方 ${recipe.id} 的 ${key} 不是数字：${value}`);
      } else if (value < spec.min || value > spec.max) {
        fail(`配方 ${recipe.id} 的 ${key}=${value} 超出可输入范围 [${spec.min}, ${spec.max}]`);
      }
    }
  }

  const enumChecks = {
    algorithm: ALGORITHMS.map((a) => a.id),
    charsetId: Object.keys(CHARSETS),
    fontId: FONTS.map((f) => f.id),
    paletteId: Object.keys(PALETTES),
    resolutionId: RESOLUTIONS.map((r) => r.id),
    edgeGlyphSetId: Object.keys(EDGE_GLYPH_SETS),
  };
  for (const [key, values] of Object.entries(enumChecks)) {
    if (!values.includes(recipe.config[key])) {
      fail(`配方 ${recipe.id} 的 ${key}=${recipe.config[key]} 不在可选值内`);
    }
  }
  for (const [key, values] of Object.entries(selectOptions)) {
    if (values.length && !values.includes(recipe.config[key])) {
      fail(`配方 ${recipe.id} 的 ${key}=${recipe.config[key]} 不在下拉选项内`);
    }
  }

  // 3. Round-trip: saving this config back produces the same recipe.
  const again = createRecipe({ id: recipe.id, name: recipe.name, config: JSON.parse(JSON.stringify(recipe.config)) });
  if (!deepEqual(again.config, recipe.config)) fail(`配方 ${recipe.id} 无法稳定往返（保存后再载入会变）`);
  if (!deepEqual(normalizeConfig(recipe.config), recipe.config)) fail(`配方 ${recipe.id} 未被 normalizeConfig 识别为完整快照`);
}

const status = problems.length ? 'FAIL' : 'PASS';
console.log(`\n[${status}] 配置项 ${CONFIG_KEYS.length} · 滑块 ${sliderKeys.length} · 内置配方 ${BUILTIN_RECIPES.length}`);
if (problems.length) {
  console.log('业务逻辑不成立的地方：');
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('内置预设与用户配方同构：完整配置快照，且每个值都能在检查器里精确输入。\n');
