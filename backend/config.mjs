import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
export const DEFAULT_WALLPAPER_DIR =
  process.env.WALLPAPER_DIR || path.join(os.homedir(), 'Pictures', 'Wallpapers');
export const DEFAULT_PORT = Number(process.env.PORT || 4173);
export const DEFAULT_API_PORT = Number(process.env.API_PORT || 4174);
export const DEFAULT_WEB_PORT = Number(process.env.WEB_PORT || 5173);
export const DEFAULT_HOST = process.env.HOST || '127.0.0.1';
export const DEFAULT_CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
export const DEFAULT_API_ONLY = process.env.API_ONLY === '1' || process.env.API_ONLY === 'true';

export const MIME = {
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

export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
