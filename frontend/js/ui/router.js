import { UI_THEME_KEY, app, els } from '../state/store.js';
import { scheduleRender } from '../engine/renderer.js';
import { setEyedropper, toggleAnim, updateCanvasTransform } from './viewport.js';
import { loadImageFromUrl } from './library.js';

export function applyTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark';
  app.theme = next;
  document.documentElement.dataset.theme = next;
  localStorage.setItem(UI_THEME_KEY, next);
  if (app.oceanBg) app.oceanBg.setTheme(next);

  const icon = next === 'light' ? '☀' : '☾';
  els.landingThemeToggle.querySelector('.theme-icon').textContent = icon;
  els.studioThemeToggle.querySelector('.theme-icon').textContent = icon;
}

export function setView(viewName, updateHash = true) {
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
