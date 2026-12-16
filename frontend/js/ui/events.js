import { apiUrl } from '../config/api.js';
import { CHARSETS } from '../config/constants.js';
import { BUILTIN_RECIPES } from '../config/presets.js';
import {
  $,
  $$,
  app,
  clone,
  els,
  pushHistory,
  toast,
  updateHistoryButtons,
} from '../state/store.js';
import { createRecipe, findRecipe, listUserRecipes, saveUserRecipe } from '../state/recipes.js';
import { renderTextPosterToDataUrl } from '../landing/text-poster.js';
import {
  ensureFullResolutionRender,
  scheduleRender,
  triggerRender,
} from '../engine/renderer.js';
import {
  downloadBlob,
  downloadText,
  exportAnsiTrueColor,
  exportPlainText,
  exportStandaloneHtml,
  exportSvg,
} from '../export/exporters.js';
import { applyTheme, setView } from './router.js';
import { syncUiFromConfig } from './controls.js';
import { applyRecipe, renderStylesExplorer } from './styles-panel.js';
import { loadImageFromUrl, loadWallpaperLibrary } from './library.js';
import { setEyedropper, toggleAnim, updateCanvasTransform } from './viewport.js';

export async function handleIncomingFile(file, openStudio = true) {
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
      const recipe = createRecipe({ id: '', name, config: parsed.config || parsed });
      app.config = clone(recipe.config);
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

async function exportLoopMp4(stamp) {
  if (app.config.animMode === 'off') {
    app.config.animMode = 'cloudShimmer';
    syncUiFromConfig();
  }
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
    const resp = await fetch(apiUrl('/api/export-mp4'), {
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
    if (wasPlaying) toggleAnim(true, { onConfigChanged: syncUiFromConfig });
  }
}

async function handleExport(kind) {
  const baseName = (app.sourceName || 'ascii').replace(/\.[^.]+$/, '');
  const stamp = `${baseName}-${app.config.algorithm}`;

  if (kind === 'json') {
    const active = findRecipe(app.activePresetId);
    const recipe = createRecipe({
      id: app.activePresetId || '',
      name: active ? active.name : 'untitled recipe',
      config: app.config,
    });
    downloadText(JSON.stringify(recipe, null, 2), `${stamp}-recipe.json`, 'application/json');
    toast('已导出配方 JSON', 'ok');
    return;
  }

  toast('正在导出 1:1 原生分辨率...', 'info', 1600);
  const res = await ensureFullResolutionRender();
  const chars = app.atlas.chars;

  if (kind === 'png') {
    els.canvasOutput.toBlob((blob) => {
      downloadBlob(blob, `${stamp}-${res.outW}x${res.outH}.png`);
      toast(`已导出 ${res.outW}×${res.outH} PNG`, 'ok');
    }, 'image/png');
  } else if (kind === 'webp') {
    els.canvasOutput.toBlob((blob) => {
      downloadBlob(blob, `${stamp}-${res.outW}x${res.outH}.webp`);
      toast('已导出 WebP', 'ok');
    }, 'image/webp', 0.96);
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

async function saveToWallpapers() {
  toast('正在保存 1:1 壁纸...', 'info', 2000);
  const res = await ensureFullResolutionRender();
  const base = (app.sourceName || 'wallpaper').replace(/\.[^.]+$/, '');
  const filename = prompt('保存到 ~/Pictures/Wallpapers 的文件名：', `${base}-ascii-${app.config.algorithm}-${res.outW}x${res.outH}.png`);
  if (!filename) return;
  try {
    const resp = await fetch(apiUrl('/api/save-wallpaper'), {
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
    const resp = await fetch(apiUrl('/api/preview-awww'), {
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

export function bindGlobalEvents() {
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
  $('#btn-reset').addEventListener('click', () => applyRecipe(BUILTIN_RECIPES[0], true));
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

  const savePresetBtn = $('#btn-save-user-preset');
  const savePresetForm = $('#save-recipe-form');
  const savePresetInput = $('#save-recipe-name');

  const openSavePresetForm = () => {
    savePresetBtn.classList.add('hidden');
    savePresetForm.classList.remove('hidden');
    savePresetInput.value = `配方 ${listUserRecipes().length + 1}`;
    savePresetInput.focus();
    savePresetInput.select();
  };

  const closeSavePresetForm = () => {
    savePresetForm.classList.add('hidden');
    savePresetBtn.classList.remove('hidden');
  };

  savePresetBtn.addEventListener('click', openSavePresetForm);
  $('#btn-cancel-save-recipe').addEventListener('click', closeSavePresetForm);
  savePresetInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSavePresetForm();
  });

  savePresetForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = savePresetInput.value.trim() || `配方 ${listUserRecipes().length + 1}`;
    const recipe = saveUserRecipe(name, app.config);
    app.activePresetId = recipe.id;
    closeSavePresetForm();
    renderStylesExplorer();
    els.stylesExplorer.scrollTop = 0;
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
    else if (e.key === ' ') { e.preventDefault(); toggleAnim(undefined, { onConfigChanged: syncUiFromConfig }); }
    else if (k === '0') $('#vp-fit').click();
    else if (k === '1') $('#vp-100').click();
    else if (e.key === 'Tab') { e.preventDefault(); $('#vp-zen').click(); }
  });
}
