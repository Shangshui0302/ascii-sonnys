import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_HOST,
  DEFAULT_PORT,
  DEFAULT_WALLPAPER_DIR,
  DEFAULT_WEB_PORT,
  ROOT_DIR,
} from '../backend/config.mjs';
import { listWallpapers } from '../backend/services/media.mjs';
import { startBackendServer, startFrontendServer } from '../backend/index.mjs';

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));

function printHelp() {
  console.log(`
≈░▒ ASCII SONNYS v${pkg.version} ▒░≈
Local-first high-DPI ASCII art wallpaper & terminal workbench

Usage:
  sonnys [command] [options]

Commands:
  serve, start       Start unified server (frontend + backend API) [default]
  api                Start standalone backend API server (CORS enabled)
  web                Start standalone frontend server connected to an API
  dev                Start decoupled frontend (:5173) + backend API (:4174)
  wallpapers, ls     List images in local wallpaper directory
  doctor, info       Inspect Node.js, wallpaper library, ffmpeg, and awww

Options:
  -p, --port <port>        Server port (serve: ${DEFAULT_PORT}, api: ${DEFAULT_API_PORT}, web: ${DEFAULT_WEB_PORT})
  -H, --host <host>        Bind host (default: ${DEFAULT_HOST})
  -w, --wallpapers <dir>   Wallpaper library directory (default: ${DEFAULT_WALLPAPER_DIR})
  --api <url>              Backend API base URL for 'web' mode (default: http://${DEFAULT_HOST}:${DEFAULT_API_PORT})
  --api-port <port>        Backend API port for 'dev' mode (default: ${DEFAULT_API_PORT})
  --web-port <port>        Frontend port for 'dev' mode (default: ${DEFAULT_WEB_PORT})
  --cors <origin>          CORS Access-Control-Allow-Origin (default: ${DEFAULT_CORS_ORIGIN})
  --open                   Open workbench in the default browser
  --theme <dark|light>     Initial theme when opening browser
  --studio                 Jump directly to #studio when opening browser
  --json                   Output JSON (for 'wallpapers' and 'doctor')
  -v, --version            Show version
  -h, --help               Show this help

Examples:
  sonnys --open
  sonnys serve -p 8080 -w ~/Pictures/Wallpapers
  sonnys api -p 4174 --cors http://127.0.0.1:5173
  sonnys web -p 5173 --api http://127.0.0.1:4174 --open
  sonnys dev --open
  sonnys doctor
`.trim());
}

function openBrowser(url) {
  const platform = process.platform;
  const cmd = platform === 'darwin' ? 'open' : platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.unref();
  } catch {
    // Non-fatal on headless environments
  }
}

function buildLaunchUrl(baseUrl, values) {
  const u = new URL(baseUrl);
  if (values.theme === 'light' || values.theme === 'dark') {
    u.searchParams.set('theme', values.theme);
  }
  if (values.studio) {
    u.hash = '#studio';
  }
  return u.toString();
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function checkBinary(name, args = ['--version']) {
  try {
    const out = execFileSync(name, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 3000 })
      .toString('utf8')
      .trim()
      .split('\n')[0];
    return { available: true, detail: out || 'found' };
  } catch {
    return { available: false, detail: 'not found on PATH' };
  }
}

function runDoctor(wallpaperDir, asJson) {
  const wallpapers = listWallpapers(wallpaperDir);
  const report = {
    name: pkg.name,
    version: pkg.version,
    node: process.version,
    wallpaperDir,
    wallpaperDirExists: fs.existsSync(wallpaperDir),
    wallpaperCount: wallpapers.length,
    optionalTools: {
      ffmpeg: checkBinary('ffmpeg', ['-version']),
      awww: checkBinary('awww', ['--version']),
    },
  };

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`ASCII Sonnys v${report.version} — Environment Doctor`);
  console.log(`  Node.js       : ${report.node} (requires >=18)`);
  console.log(
    `  Wallpapers    : ${report.wallpaperDir} (${
      report.wallpaperDirExists ? `${report.wallpaperCount} images` : 'directory not found'
    })`
  );
  console.log(
    `  ffmpeg (MP4)  : ${
      report.optionalTools.ffmpeg.available ? `✓ ${report.optionalTools.ffmpeg.detail}` : '✗ optional (not found)'
    }`
  );
  console.log(
    `  awww (Desktop): ${
      report.optionalTools.awww.available ? `✓ ${report.optionalTools.awww.detail}` : '✗ optional (not found)'
    }`
  );
}

function runWallpapers(wallpaperDir, asJson) {
  const list = listWallpapers(wallpaperDir);
  if (asJson) {
    console.log(JSON.stringify({ dir: wallpaperDir, count: list.length, wallpapers: list }, null, 2));
    return;
  }
  console.log(`Wallpaper library: ${wallpaperDir} (${list.length} images)`);
  if (!list.length) {
    console.log('  (empty)');
    return;
  }
  for (const item of list) {
    const date = new Date(item.mtimeMs).toISOString().slice(0, 10);
    console.log(`  ${item.name.padEnd(36)} ${formatBytes(item.size).padStart(10)}  ${date}`);
  }
}

export async function runCli(argv = []) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      port: { type: 'string', short: 'p' },
      host: { type: 'string', short: 'H' },
      wallpapers: { type: 'string', short: 'w' },
      api: { type: 'string' },
      'api-port': { type: 'string' },
      'web-port': { type: 'string' },
      cors: { type: 'string' },
      open: { type: 'boolean', default: false },
      theme: { type: 'string' },
      studio: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.version) {
    console.log(pkg.version);
    return;
  }

  const command = positionals[0] || 'serve';
  if (values.help || command === 'help') {
    printHelp();
    return;
  }

  const host = values.host || DEFAULT_HOST;
  const wallpaperDir = values.wallpapers
    ? path.resolve(values.wallpapers)
    : DEFAULT_WALLPAPER_DIR;

  if (command === 'doctor' || command === 'info') {
    runDoctor(wallpaperDir, values.json);
    return;
  }

  if (command === 'wallpapers' || command === 'ls') {
    runWallpapers(wallpaperDir, values.json);
    return;
  }

  if (command === 'serve' || command === 'start') {
    const port = values.port ? Number(values.port) : DEFAULT_PORT;
    const { url } = await startBackendServer({
      host,
      port,
      wallpaperDir,
      corsOrigin: values.cors || DEFAULT_CORS_ORIGIN,
      apiOnly: false,
    });
    if (values.open) openBrowser(buildLaunchUrl(url, values));
    return;
  }

  if (command === 'api') {
    const port = values.port ? Number(values.port) : DEFAULT_API_PORT;
    await startBackendServer({
      host,
      port,
      wallpaperDir,
      corsOrigin: values.cors || DEFAULT_CORS_ORIGIN,
      apiOnly: true,
    });
    return;
  }

  if (command === 'web') {
    const port = values.port ? Number(values.port) : DEFAULT_WEB_PORT;
    const apiBase = values.api || `http://${host}:${DEFAULT_API_PORT}`;
    const { url } = await startFrontendServer({ host, port, apiBase });
    if (values.open) openBrowser(buildLaunchUrl(url, values));
    return;
  }

  if (command === 'dev') {
    const apiPort = values['api-port'] ? Number(values['api-port']) : DEFAULT_API_PORT;
    const webPort = values['web-port'] ? Number(values['web-port']) : DEFAULT_WEB_PORT;
    const apiUrl = `http://${host}:${apiPort}`;
    const webOrigin = `http://${host}:${webPort}`;
    await startBackendServer({
      host,
      port: apiPort,
      wallpaperDir,
      corsOrigin: values.cors || webOrigin,
      apiOnly: true,
    });
    const { url } = await startFrontendServer({
      host,
      port: webPort,
      apiBase: apiUrl,
    });
    if (values.open) openBrowser(buildLaunchUrl(url, values));
    return;
  }

  console.error(`Unknown command: "${command}"\n`);
  printHelp();
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(`[sonnys] Error: ${err.message}`);
    process.exit(1);
  });
}
