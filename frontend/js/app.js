import { DEFAULT_CONFIG, STUDIO_PRESETS } from './config/presets.js';
import { UI_THEME_KEY, app, clone, els, pushHistory } from './state/store.js';
import { AsciiOceanBackground } from './landing/ocean-bg.js';
import { initWorker } from './engine/renderer.js';
import { applyTheme, setView } from './ui/router.js';
import { hydrateControls, syncUiFromConfig } from './ui/controls.js';
import { renderStylesExplorer, renderUserPresets } from './ui/styles-panel.js';
import { bindViewportInteractions, updateCanvasTransform, updateRoiOverlay } from './ui/viewport.js';
import { bindGlobalEvents } from './ui/events.js';
import { loadWallpaperLibrary } from './ui/library.js';

async function boot() {
  app.oceanBg = new AsciiOceanBackground(els.oceanCanvas);
  const urlTheme = new URLSearchParams(location.search).get('theme');
  applyTheme(
    urlTheme === 'light' || urlTheme === 'dark'
      ? urlTheme
      : (localStorage.getItem(UI_THEME_KEY) || 'dark')
  );

  initWorker({
    onFrameRendered: () => {
      updateCanvasTransform();
      updateRoiOverlay();
    },
  });
  hydrateControls({ onStyleSearch: renderStylesExplorer });
  renderStylesExplorer();
  renderUserPresets();
  bindViewportInteractions({ onSyncUi: syncUiFromConfig });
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
