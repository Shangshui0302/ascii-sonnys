import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CORS_ORIGIN, DEFAULT_WALLPAPER_DIR, MIME } from './config.mjs';
import {
  encodeLoopMp4,
  listWallpapers,
  previewWallpaperViaAwww,
  readBody,
  resolveWallpaperPath,
  saveWallpaperFile,
} from './services/media.mjs';

export function buildCorsHeaders(corsOrigin = DEFAULT_CORS_ORIGIN) {
  return {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

export function sendJson(res, status, data, corsOrigin = DEFAULT_CORS_ORIGIN) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...buildCorsHeaders(corsOrigin),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export async function handleApi(req, res, urlObj, options = {}) {
  const wallpaperDir = options.wallpaperDir || DEFAULT_WALLPAPER_DIR;
  const corsOrigin = options.corsOrigin || DEFAULT_CORS_ORIGIN;
  const { pathname } = urlObj;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, buildCorsHeaders(corsOrigin));
    res.end();
    return;
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'ascii-sonnys-api' }, corsOrigin);
  }

  if (req.method === 'GET' && pathname === '/api/info') {
    return sendJson(
      res,
      200,
      {
        name: 'ASCII Sonnys',
        wallpaperDir,
        defaultWallpaper: 'sonnyboys_bluesky.jpg',
        nativeResolution: { width: 2560, height: 1600 },
      },
      corsOrigin
    );
  }

  if (req.method === 'GET' && pathname === '/api/wallpapers') {
    return sendJson(
      res,
      200,
      {
        dir: wallpaperDir,
        wallpapers: listWallpapers(wallpaperDir),
      },
      corsOrigin
    );
  }

  if (req.method === 'GET' && pathname.startsWith('/api/wallpaper/')) {
    const resolved = resolveWallpaperPath(pathname.slice('/api/wallpaper/'.length), wallpaperDir);
    if (!resolved) {
      return sendJson(res, 404, { error: 'Wallpaper not found' }, corsOrigin);
    }
    const ext = path.extname(resolved.safe).toLowerCase();
    res.writeHead(200, {
      ...buildCorsHeaders(corsOrigin),
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=300',
    });
    fs.createReadStream(resolved.full).pipe(res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/save-wallpaper') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw.toString('utf-8'));
      const saved = saveWallpaperFile(body.filename, body.dataUrl, wallpaperDir);
      return sendJson(res, 200, saved, corsOrigin);
    } catch (err) {
      return sendJson(res, 400, { error: err.message }, corsOrigin);
    }
  }

  if (req.method === 'POST' && pathname === '/api/preview-awww') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw.toString('utf-8'));
      const result = await previewWallpaperViaAwww(body.dataUrl);
      return sendJson(res, 200, result, corsOrigin);
    } catch (err) {
      return sendJson(res, 500, { error: `awww 预览失败: ${err.message}` }, corsOrigin);
    }
  }

  if (req.method === 'POST' && pathname === '/api/export-mp4') {
    try {
      const raw = await readBody(req, 150 * 1024 * 1024);
      const body = JSON.parse(raw.toString('utf-8'));
      const mp4 = await encodeLoopMp4(body.frames, body.fps);
      res.writeHead(200, {
        ...buildCorsHeaders(corsOrigin),
        'Content-Type': 'video/mp4',
        'Content-Length': mp4.length,
        'Content-Disposition': 'attachment; filename="ascii-sonnys-loop.mp4"',
      });
      res.end(mp4);
      return;
    } catch (err) {
      return sendJson(res, 500, { error: `MP4 导出失败: ${err.message}` }, corsOrigin);
    }
  }

  return sendJson(res, 404, { error: 'API route not found' }, corsOrigin);
}
