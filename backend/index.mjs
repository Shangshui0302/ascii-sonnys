import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_API_ONLY,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_WALLPAPER_DIR,
  DEFAULT_WEB_PORT,
  FRONTEND_DIR,
} from './config.mjs';
import { handleApi, sendJson } from './api.mjs';
import { serveStatic } from './static.mjs';

export function createBackendServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const port = Number(options.port || (options.apiOnly ? DEFAULT_API_PORT : DEFAULT_PORT));
  const apiOnly = options.apiOnly ?? DEFAULT_API_ONLY;
  const wallpaperDir = options.wallpaperDir || DEFAULT_WALLPAPER_DIR;
  const corsOrigin = options.corsOrigin || DEFAULT_CORS_ORIGIN;
  const frontendDir = options.frontendDir || FRONTEND_DIR;

  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
      if (urlObj.pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj, { wallpaperDir, corsOrigin });
      } else if (apiOnly) {
        sendJson(
          res,
          200,
          {
            service: 'ascii-sonnys-api',
            mode: 'api-only',
            endpoints: [
              'GET /api/health',
              'GET /api/info',
              'GET /api/wallpapers',
              'GET /api/wallpaper/:name',
              'POST /api/save-wallpaper',
              'POST /api/preview-awww',
              'POST /api/export-mp4',
            ],
          },
          corsOrigin
        );
      } else {
        serveStatic(req, res, urlObj, { frontendDir });
      }
    } catch (err) {
      sendJson(res, 500, { error: err.message }, corsOrigin);
    }
  });
}

export function createFrontendServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const port = Number(options.port || DEFAULT_WEB_PORT);
  const frontendDir = options.frontendDir || FRONTEND_DIR;
  const apiBase = options.apiBase || `http://${host}:${DEFAULT_API_PORT}`;

  return http.createServer((req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
      serveStatic(req, res, urlObj, { frontendDir, apiBase });
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err.message);
    }
  });
}

export function startBackendServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const apiOnly = options.apiOnly ?? DEFAULT_API_ONLY;
  const port = Number(options.port || (apiOnly ? DEFAULT_API_PORT : DEFAULT_PORT));
  const wallpaperDir = options.wallpaperDir || DEFAULT_WALLPAPER_DIR;

  const server = createBackendServer({ ...options, host, port, apiOnly, wallpaperDir });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => {
      const url = `http://${host}:${port}`;
      if (!options.silent) {
        console.log(
          apiOnly
            ? `ASCII Sonnys API running at ${url} (CORS: ${options.corsOrigin || DEFAULT_CORS_ORIGIN})`
            : `ASCII Sonnys running at ${url}`
        );
        console.log(`Wallpaper library: ${wallpaperDir}`);
      }
      resolve({ server, url, host, port });
    });
  });
}

export function startFrontendServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const port = Number(options.port || DEFAULT_WEB_PORT);
  const apiBase = options.apiBase || `http://${host}:${DEFAULT_API_PORT}`;

  const server = createFrontendServer({ ...options, host, port, apiBase });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => {
      const url = `http://${host}:${port}`;
      if (!options.silent) {
        console.log(`ASCII Sonnys Web running at ${url}`);
        console.log(`Connected API base: ${apiBase}`);
      }
      resolve({ server, url, host, port, apiBase });
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startBackendServer().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
