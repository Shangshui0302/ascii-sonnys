import { apiUrl } from '../config/api.js';
import { $$, app, els, toast } from '../state/store.js';
import { scheduleRender } from '../engine/renderer.js';

export function loadImageFromUrl(url, name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      app.sourceImage = img;
      app.sourceName = name;
      app.sourceKey = '';
      els.sourceBadge.textContent = `${name} [${img.naturalWidth}×${img.naturalHeight}]`;
      $$('.wall-thumb').forEach((b) => b.classList.toggle('active', b.dataset.name === name));
      scheduleRender(true);
      resolve();
    };
    img.onerror = (e) => {
      toast(`图片加载失败: ${name}`, 'err');
      reject(e);
    };
    img.src = url;
  });
}

export async function loadWallpaperLibrary() {
  try {
    const resp = await fetch(apiUrl('/api/wallpapers'));
    const data = await resp.json();
    app.wallpapers = (data.wallpapers || []).map((w) => ({
      ...w,
      url: apiUrl(w.url),
    }));
    els.wallCount.textContent = String(app.wallpapers.length);
    els.wallpaperGrid.innerHTML = '';

    for (const w of app.wallpapers) {
      const btn = document.createElement('button');
      btn.className = `wall-thumb ${w.name === app.sourceName ? 'active' : ''}`;
      btn.dataset.name = w.name;
      btn.innerHTML = `<img src="${w.url}" loading="lazy" alt="${w.name}" /><span>${w.name}</span>`;
      btn.addEventListener('click', () => loadImageFromUrl(w.url, w.name));
      els.wallpaperGrid.appendChild(btn);
    }

    if (app.view === 'studio' && !app.sourceImage && app.wallpapers.length) {
      const target = app.wallpapers.find((w) => w.name === 'sonnyboys_bluesky.jpg') || app.wallpapers[0];
      await loadImageFromUrl(target.url, target.name);
    }
  } catch (err) {
    toast(`壁纸库加载失败: ${err.message}`, 'err');
  }
}
