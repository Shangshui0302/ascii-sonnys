import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const WALLPAPER_DIR = process.env.WALLPAPER_DIR || path.join(os.homedir(), 'Pictures', 'Wallpapers');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limitBytes = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function safeFileName(rawName, defaultExt = '.png') {
  const base = path.basename(String(rawName || 'ascii-wallpaper')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(base).toLowerCase();
  if (IMAGE_EXTS.has(ext) || ext === '.mp4' || ext === '.txt' || ext === '.svg') {
    return base;
  }
  return `${base}${defaultExt}`;
}

function decodeDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!match) throw new Error('Invalid base64 data URL');
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

function listWallpapers() {
  if (!fs.existsSync(WALLPAPER_DIR)) return [];
  const entries = fs.readdirSync(WALLPAPER_DIR, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => {
      const full = path.join(WALLPAPER_DIR, e.name);
      const stat = fs.statSync(full);
      return {
        name: e.name,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        url: `/api/wallpaper/${encodeURIComponent(e.name)}`,
      };
    })
    .sort((a, b) => {
      if (a.name === 'sonnyboys_bluesky.jpg') return -1;
      if (b.name === 'sonnyboys_bluesky.jpg') return 1;
      return b.mtimeMs - a.mtimeMs;
    });
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 20000 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
      } else {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      }
    });
  });
}

async function handleApi(req, res, urlObj) {
  const { pathname } = urlObj;

  if (req.method === 'GET' && pathname === '/api/info') {
    return sendJson(res, 200, {
      name: 'ASCII Sonnys',
      wallpaperDir: WALLPAPER_DIR,
      defaultWallpaper: 'sonnyboys_bluesky.jpg',
      nativeResolution: { width: 2560, height: 1600 },
    });
  }

  if (req.method === 'GET' && pathname === '/api/wallpapers') {
    return sendJson(res, 200, {
      dir: WALLPAPER_DIR,
      wallpapers: listWallpapers(),
    });
  }

  if (req.method === 'GET' && pathname.startsWith('/api/wallpaper/')) {
    const raw = decodeURIComponent(pathname.slice('/api/wallpaper/'.length));
    const safe = path.basename(raw);
    const full = path.join(WALLPAPER_DIR, safe);
    if (!full.startsWith(path.resolve(WALLPAPER_DIR) + path.sep) || !fs.existsSync(full)) {
      return sendJson(res, 404, { error: 'Wallpaper not found' });
    }
    const ext = path.extname(safe).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=300',
    });
    fs.createReadStream(full).pipe(res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/save-wallpaper') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw.toString('utf-8'));
      const { buffer } = decodeDataUrl(body.dataUrl);
      const name = safeFileName(body.filename || `sonnyboys-ascii-${Date.now()}.png`, '.png');
      fs.mkdirSync(WALLPAPER_DIR, { recursive: true });
      const target = path.join(WALLPAPER_DIR, name);
      fs.writeFileSync(target, buffer);
      return sendJson(res, 200, {
        ok: true,
        path: target,
        name,
        url: `/api/wallpaper/${encodeURIComponent(name)}`,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/preview-awww') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw.toString('utf-8'));
      const { buffer } = decodeDataUrl(body.dataUrl);
      const tmpPath = path.join(os.tmpdir(), 'ascii-sonnys-preview.png');
      fs.writeFileSync(tmpPath, buffer);
      await runCommand('awww', ['img', tmpPath, '--transition-type', 'fade', '--transition-duration', '0.6']);
      return sendJson(res, 200, { ok: true, path: tmpPath });
    } catch (err) {
      return sendJson(res, 500, { error: `awww 预览失败: ${err.message}` });
    }
  }

  if (req.method === 'POST' && pathname === '/api/export-mp4') {
    try {
      const raw = await readBody(req, 150 * 1024 * 1024);
      const body = JSON.parse(raw.toString('utf-8'));
      const fps = Math.max(5, Math.min(60, Number(body.fps || 24)));
      const frames = Array.isArray(body.frames) ? body.frames : [];
      if (!frames.length) throw new Error('No frames provided');

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascii-sonnys-mp4-'));
      for (let i = 0; i < frames.length; i++) {
        const { buffer } = decodeDataUrl(frames[i]);
        fs.writeFileSync(path.join(tmpDir, `frame_${String(i).padStart(5, '0')}.png`), buffer);
      }
      const outPath = path.join(tmpDir, 'output.mp4');
      await new Promise((resolve, reject) => {
        const ff = spawn('ffmpeg', [
          '-y',
          '-framerate', String(fps),
          '-i', path.join(tmpDir, 'frame_%05d.png'),
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-crf', '16',
          '-preset', 'medium',
          '-movflags', '+faststart',
          outPath,
        ]);
        let stderr = '';
        ff.stderr.on('data', (d) => { stderr += d.toString(); });
        ff.on('error', reject);
        ff.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(stderr.slice(-500) || `ffmpeg exited ${code}`));
        });
      });

      const mp4 = fs.readFileSync(outPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': mp4.length,
        'Content-Disposition': 'attachment; filename="ascii-sonnys-loop.mp4"',
      });
      res.end(mp4);
      return;
    } catch (err) {
      return sendJson(res, 500, { error: `MP4 导出失败: ${err.message}` });
    }
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

function serveStatic(req, res, urlObj) {
  let reqPath = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
  reqPath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(PUBLIC_DIR, reqPath);
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      serveStatic(req, res, urlObj);
    }
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ASCII Sonnys running at http://${HOST}:${PORT}`);
  console.log(`Wallpaper library: ${WALLPAPER_DIR}`);
});
