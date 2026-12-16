import { BUILTIN_RECIPES, DEFAULT_CONFIG } from '../config/presets.js';

// Recipe storage. A recipe is the unit of the whole workbench: one name plus a
// complete snapshot of the configurable options. Built-in presets are recipes
// seed-shipped in config/presets.js; everything the user saves lands here in
// the very same shape.
export const USER_RECIPES_KEY = 'ascii-sonnys-user-presets-v3';

export const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG);

// Closed set: a recipe config holds every configurable option and nothing else.
export function normalizeConfig(config = {}) {
  const out = {};
  for (const key of CONFIG_KEYS) {
    out[key] = config[key] === undefined ? DEFAULT_CONFIG[key] : config[key];
  }
  return out;
}

export function createRecipe({ id, name, config, builtin = false, ...meta }) {
  return { ...meta, id, name, builtin, config: normalizeConfig(config) };
}

let cache = null;

export function getUserRecipes() {
  if (cache) return cache;
  try {
    const list = JSON.parse(localStorage.getItem(USER_RECIPES_KEY) || '[]');
    cache = Array.isArray(list) ? list.filter((r) => r && r.name && r.config) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function persistUserRecipes(list) {
  cache = list;
  localStorage.setItem(USER_RECIPES_KEY, JSON.stringify(list));
}

export function saveUserRecipe(name, config) {
  const recipe = createRecipe({ id: `user-${Date.now()}`, name, config });
  persistUserRecipes([recipe, ...getUserRecipes()]);
  return recipe;
}

export function deleteUserRecipe(id) {
  persistUserRecipes(getUserRecipes().filter((recipe) => recipe.id !== id));
}

export function findRecipe(id) {
  return (
    getUserRecipes().find((recipe) => recipe.id === id) ||
    BUILTIN_RECIPES.find((recipe) => recipe.id === id) ||
    null
  );
}

export function listUserRecipes() {
  return getUserRecipes().map((recipe) => createRecipe(recipe));
}

export function configEquals(a, b) {
  for (const key of CONFIG_KEYS) if (a[key] !== b[key]) return false;
  return true;
}

// The active recipe is a property of the config, not a separate pointer: the
// current config must still equal the highlighted recipe, otherwise nothing is
// highlighted. A `preferredId` keeps the tile the user clicked when duplicates
// exist.
export function matchRecipeId(config, preferredId = '') {
  const preferred = preferredId ? findRecipe(preferredId) : null;
  if (preferred && configEquals(preferred.config, config)) return preferred.id;
  const candidates = [...getUserRecipes(), ...BUILTIN_RECIPES];
  const hit = candidates.find((recipe) => configEquals(recipe.config, config));
  return hit ? hit.id : '';
}
