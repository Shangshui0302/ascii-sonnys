import http from 'node:http';
import { HOST, PORT, WALLPAPER_DIR } from './config.mjs';
import { handleApi, sendJson } from './api.mjs';
import { serveStatic } from './static.mjs';

export function createAppServer() {
  return http.createServer(async (req, res) => {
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
}

const server = createAppServer();
server.listen(PORT, HOST, () => {
  console.log(`ASCII Sonnys running at http://${HOST}:${PORT}`);
  console.log(`Wallpaper library: ${WALLPAPER_DIR}`);
});
