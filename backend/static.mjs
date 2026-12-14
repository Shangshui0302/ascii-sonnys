import fs from 'node:fs';
import path from 'node:path';
import { FRONTEND_DIR, MIME } from './config.mjs';

export function serveStatic(req, res, urlObj, options = {}) {
  const frontendDir = options.frontendDir || FRONTEND_DIR;
  const apiBase = options.apiBase || '';

  let reqPath = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
  reqPath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(frontendDir, reqPath);
  if (!full.startsWith(frontendDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(full).toLowerCase();
  if (ext === '.html' && apiBase) {
    const html = fs.readFileSync(full, 'utf-8');
    const injected = html.replace(
      '</head>',
      `  <script>window.__ASCII_SONNYS_API__ = ${JSON.stringify(apiBase)};</script>\n</head>`
    );
    res.writeHead(200, {
      'Content-Type': MIME['.html'],
      'Content-Length': Buffer.byteLength(injected),
      'Cache-Control': 'no-store',
    });
    res.end(injected);
    return;
  }

  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(full).pipe(res);
}
