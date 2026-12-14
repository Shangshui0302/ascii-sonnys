import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { DEFAULT_WALLPAPER_DIR, IMAGE_EXTS } from '../config.mjs';

export function readBody(req, limitBytes = 80 * 1024 * 1024) {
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

export function safeFileName(rawName, defaultExt = '.png') {
  const base = path.basename(String(rawName || 'ascii-wallpaper')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(base).toLowerCase();
  if (IMAGE_EXTS.has(ext) || ext === '.mp4' || ext === '.txt' || ext === '.svg') {
    return base;
  }
  return `${base}${defaultExt}`;
}

export function decodeDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!match) throw new Error('Invalid base64 data URL');
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

export function listWallpapers(wallpaperDir = DEFAULT_WALLPAPER_DIR) {
  if (!fs.existsSync(wallpaperDir)) return [];
  const entries = fs.readdirSync(wallpaperDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => {
      const full = path.join(wallpaperDir, e.name);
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

export function resolveWallpaperPath(rawName, wallpaperDir = DEFAULT_WALLPAPER_DIR) {
  const safe = path.basename(decodeURIComponent(rawName));
  const full = path.join(wallpaperDir, safe);
  if (!full.startsWith(path.resolve(wallpaperDir) + path.sep) || !fs.existsSync(full)) {
    return null;
  }
  return { safe, full };
}

export function saveWallpaperFile(filename, dataUrl, wallpaperDir = DEFAULT_WALLPAPER_DIR) {
  const { buffer } = decodeDataUrl(dataUrl);
  const name = safeFileName(filename || `sonnyboys-ascii-${Date.now()}.png`, '.png');
  fs.mkdirSync(wallpaperDir, { recursive: true });
  const target = path.join(wallpaperDir, name);
  fs.writeFileSync(target, buffer);
  return {
    ok: true,
    path: target,
    name,
    url: `/api/wallpaper/${encodeURIComponent(name)}`,
  };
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

export async function previewWallpaperViaAwww(dataUrl) {
  const { buffer } = decodeDataUrl(dataUrl);
  const tmpPath = path.join(os.tmpdir(), 'ascii-sonnys-preview.png');
  fs.writeFileSync(tmpPath, buffer);
  await runCommand('awww', ['img', tmpPath, '--transition-type', 'fade', '--transition-duration', '0.6']);
  return { ok: true, path: tmpPath };
}

export async function encodeLoopMp4(frames, rawFps = 24) {
  const fps = Math.max(5, Math.min(60, Number(rawFps || 24)));
  if (!Array.isArray(frames) || !frames.length) {
    throw new Error('No frames provided');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascii-sonnys-mp4-'));
  try {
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

    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
