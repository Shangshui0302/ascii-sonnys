import { $, $$, app, clamp, els, pushHistory, rgbToHue, toast } from '../state/store.js';
import { refreshCodePreview, scheduleRender, triggerRender } from '../engine/renderer.js';

export function updateCanvasTransform() {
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

export function updateRoiOverlay() {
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

export function setEyedropper(active) {
  app.eyedropperActive = active;
  els.stageHost.classList.toggle('picking-hue', active);
  $('#vp-eyedropper').classList.toggle('active', active);
  $('#btn-pick-hue').classList.toggle('active', active);
  els.eyedropperHint.textContent = active ? '⊕ 点击画布吸取色相 (ESC 取消)' : '';
}

export function selectRail(railId) {
  app.activeRail = railId;
  $$('#tool-rail .rail-item').forEach((b) => b.classList.toggle('active', b.dataset.rail === railId));
  $$('.rail-pane').forEach((p) => p.classList.toggle('active', p.dataset.railPane === railId));
  if (railId === 'export') refreshCodePreview();
}

export function selectLeftTab(tabId) {
  els.workspace.classList.remove('left-collapsed');
  $$('#left-subtabs .subtab').forEach((b) => b.classList.toggle('active', b.dataset.leftTab === tabId));
  $$('.left-pane').forEach((p) => p.classList.toggle('active', p.dataset.leftPane === tabId));
  setTimeout(updateCanvasTransform, 170);
}

function animTick(ts) {
  if (!app.animPlaying || app.view !== 'studio') return;
  const dt = Math.min(0.1, (ts - app.animLastTs) / 1000);
  app.animLastTs = ts;
  app.animTime += dt;
  if (!app.busy) triggerRender();
  requestAnimationFrame(animTick);
}

export function toggleAnim(force, { onConfigChanged } = {}) {
  const next = force !== undefined ? force : !app.animPlaying;
  app.animPlaying = next;
  if (next && app.config.animMode === 'off') {
    app.config.animMode = 'cloudShimmer';
    if (onConfigChanged) onConfigChanged();
  }
  const btn = $('#vp-anim-toggle');
  btn.classList.toggle('active', next);
  btn.textContent = next ? '⏸ 暂停' : '▶ 播放';
  if (next) {
    app.animLastTs = performance.now();
    requestAnimationFrame(animTick);
  }
}

export function bindViewportInteractions({ onSyncUi }) {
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
        onSyncUi();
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
      onSyncUi();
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
      onSyncUi();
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
  $('#vp-anim-toggle').addEventListener('click', () => toggleAnim(undefined, { onConfigChanged: onSyncUi }));
  $('#dock-library').addEventListener('click', () => selectLeftTab('library'));
  $('#dock-as-code').addEventListener('click', () => selectRail('export'));
}
