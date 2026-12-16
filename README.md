<div align="center">

```text
   ≈░▒  A S C I I   S O N N Y S  ▒░≈
```

### Zero-Dependency Local High-DPI ASCII Art Wallpaper & Terminal Workbench

*Built for native 2560×1600 1:1 pixel wallpapers and transparent true-color Neovim `snacks.dashboard` exports, with a decoupled frontend/backend architecture, a built-in CLI, a 2-pass WebGL 3D ASCII ocean landing page, and 7 graphics engines running in a dedicated Module Web Worker.*

<p>
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-111111?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/Dependencies-0%20Zero-0047AB?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Architecture-Decoupled%20Web%20%2B%20API-111111?style=flat-square" alt="Decoupled Web + API" />
  <img src="https://img.shields.io/badge/CLI-sonnys-0047AB?style=flat-square" alt="CLI sonnys" />
  <img src="https://img.shields.io/badge/Engines-7%20Algorithms-111111?style=flat-square" alt="7 Algorithms" />
  <img src="https://img.shields.io/badge/Export-PNG%20%7C%20WebP%20%7C%20SVG%20%7C%20ANSI%20%7C%20MP4-0047AB?style=flat-square" alt="Export Formats" />
</p>

<p>
  <a href="#-preview">Preview</a> •
  <a href="#-installation">Installation</a> •
  <a href="#-cli-usage">CLI Usage</a> •
  <a href="#-rendering-engines">Engines</a> •
  <a href="#-keyboard-shortcuts">Shortcuts</a> •
  <a href="#-project-structure">Structure</a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/studio-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/studio-light.png" />
  <img src="docs/assets/studio-dark.png" alt="ASCII Sonnys Workbench Studio" width="100%" />
</picture>

</div>

---

## ✨ Preview

Seamlessly switches between pure-black dark mode and pure-white light mode. The landing view renders a **2-pass WebGL 3/4 overhead high-density ASCII ocean** with a centered glassmorphic file picker — drop any image, `.txt` / `.md` file, or `.json` recipe to jump straight into the studio.

| Minimalist Landing (Dark · Cobalt & Foam) | Minimalist Landing (Light · Klein Blue) |
| :---: | :---: |
| ![Landing Dark](docs/assets/landing-dark.png) | ![Landing Light](docs/assets/landing-light.png) |

| Workbench Studio (Dark Mode) | Workbench Studio (Light Mode) |
| :---: | :---: |
| ![Studio Dark](docs/assets/studio-dark.png) | ![Studio Light](docs/assets/studio-light.png) |

---

## 🎯 Highlights

- **Decoupled Frontend & Backend**: `frontend/` (pure browser ES Modules + WebGL + Module Web Worker) and `backend/` (pure Node.js REST API with CORS support) can run either **separately** across different origins/ports or **unified** in a single command.
- **Zero Dependencies & Zero Build Step**: Powered strictly by Node.js built-ins (`>= 18`) and native browser ES Modules.
- **Built-in CLI (`sonnys`)**: Start unified mode (`serve`), standalone API (`api`), standalone Web (`web`), decoupled dual-server mode (`dev`), inspect local wallpapers (`wallpapers`), or verify your environment (`doctor`).
- **7 Graphics Rendering Engines**: Offloaded to a dedicated Module Web Worker for smooth interaction, supporting native 1:1 2560×1600 pixel rendering and half-resolution fast draft previews.
- **12 Studio Presets & 8-Rail Inspector Pipeline**: Full control over Engine & Characters, Canvas & Grid, Color & Background, Tone Preprocessing, Smart Regions (flat-region cleanup + hue eyedropper + draggable ROI ring), Post-FX, Motion Engine, and Multi-Format Export.
- **End-to-End Desktop & Terminal Workflow**: Export **1:1 PNG / WebP / SVG / Transparent True-Color ANSI `.txt` / Plain Text / Standalone HTML / Seamless Loop MP4 / JSON Recipe**, save directly to `~/Pictures/Wallpapers`, or preview live via `awww`.

---

## 📦 Installation

### Requirements

- **Node.js `>= 18`** (required, zero npm dependencies)
- **Optional CLI tools**: `ffmpeg` (for MP4 loop export) and `awww` (for live Wayland desktop preview)

### Option 1 — Run Immediately with `npx` (No Install)

```bash
npx github:Shangshui0302/ascii-sonnys --open
```

### Option 2 — Global CLI Install via `npm`

```bash
npm install -g github:Shangshui0302/ascii-sonnys
sonnys --open
```

### Option 3 — One-Line Shell Installer (Linux / macOS, No Root)

```bash
curl -fsSL https://raw.githubusercontent.com/Shangshui0302/ascii-sonnys/main/scripts/install.sh | bash
sonnys --open
```

Uninstall anytime with:

```bash
~/.local/share/ascii-sonnys/scripts/install.sh --uninstall
```

### Option 4 — From Source

```bash
git clone https://github.com/Shangshui0302/ascii-sonnys.git
cd ascii-sonnys
npm link       # registers global `sonnys` CLI
npm start      # or `npm run dev` for decoupled frontend + backend
```

---

## 💻 CLI Usage

```bash
sonnys [command] [options]
```

| Command | Description |
| :--- | :--- |
| `sonnys` / `serve` | Start unified server (frontend + backend API on `:4173`) |
| `sonnys api` | Start **standalone backend API** server (`:4174`, CORS enabled) |
| `sonnys web` | Start **standalone frontend** server (`:5173`) connected to `--api` |
| `sonnys dev` | Start decoupled **frontend (`:5173`) + backend (`:4174`)** together |
| `sonnys wallpapers` (`ls`) | List local wallpapers in `WALLPAPER_DIR` (supports `--json`) |
| `sonnys doctor` (`info`) | Check Node.js version, wallpaper directory, `ffmpeg`, and `awww` |

### Common Examples

```bash
# Launch unified workbench and open directly in studio dark mode
sonnys --open --studio --theme dark

# Run backend API and frontend completely decoupled
sonnys api -p 4174 --cors http://127.0.0.1:5173
sonnys web -p 5173 --api http://127.0.0.1:4174 --open

# Or start both decoupled servers in one command
sonnys dev --open

# Check environment & optional tools
sonnys doctor
```

> [!TIP]
> The frontend also accepts `?api=http://127.0.0.1:4174` in the URL query string if you host `frontend/` on any static server (Nginx, Caddy, Vite, `python -m http.server`, etc.).

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4173` | Unified server port (`serve`) |
| `API_PORT` | `4174` | Standalone backend API port (`api` / `dev`) |
| `WEB_PORT` | `5173` | Standalone frontend port (`web` / `dev`) |
| `HOST` | `127.0.0.1` | Bind address |
| `CORS_ORIGIN` | `*` | `Access-Control-Allow-Origin` header for API responses |
| `WALLPAPER_DIR` | `~/Pictures/Wallpapers` | Local wallpaper library directory |

---

## 🧠 Rendering Engines

All 7 engines execute inside `frontend/js/engine/worker/` as native ES modules:

| Engine ID | Code | Algorithm | Best For |
| :--- | :---: | :--- | :--- |
| `shape6d` | `VEC-6D` | Alex Harri 6D shape vectors + 10D directional external contrast sharpening | Illustrations, architecture, high-DPI wallpapers (default) |
| `sobel` | `SOBEL` | Acerola Sobel gradient orientation histogram edge glyph replacement | Geometric silhouettes, blueprints, crisp line art |
| `luminance` | `DITHER` | Luminance ramp + Floyd-Steinberg / Atkinson / Bayer 4×4 & 8×8 / IGN dithering | Retro prints, halftone posters, CRT monitors |
| `template` | `PATCH` | 4×6 sub-pixel glyph bitmap MSE template matching | Crisp 1:1 hard-edge pixel typography (with built-in 5×7 bitmap font) |
| `braille` | `BRAILLE` | 2×4 Unicode Braille matrix (8 sub-pixels per cell + adaptive thresholding) | Fine silhouettes, small subjects, transparent Neovim dashboards |
| `quadrant` | `QUAD` | 2×2 optimal dual-color quadrant partition solver | Clean low-poly dual-color pixel mosaics |
| `flow` | `FLOW` | Structure-tensor tangent flow field with edge-locked motion breeze | Living textured posters and looping ambient wallpapers |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action | Shortcut | Action |
| :---: | :--- | :---: | :--- |
| `B` | Toggle Original / ASCII split curtain | `0` / `1` | Fit to canvas / 1:1 native pixel view |
| `R` | Show / drag ROI focal protection ring | `Space` | Play / pause motion engine |
| `I` | Toggle canvas hue eyedropper | `Tab` | Toggle Zen Mode (distraction-free canvas) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo (up to 50 steps) | `Esc` | Exit eyedropper mode |

---

## 🔌 Backend REST API

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/api/health` | Health check (`{ ok: true }`) |
| `GET` | `/api/info` | App metadata, wallpaper directory, and native resolution |
| `GET` | `/api/wallpapers` | Lists image files available in `WALLPAPER_DIR` |
| `GET` | `/api/wallpaper/:name` | Streams a wallpaper image from `WALLPAPER_DIR` |
| `POST` | `/api/save-wallpaper` | Saves a rendered Base64 DataURL image into `WALLPAPER_DIR` |
| `POST` | `/api/preview-awww` | Writes a temporary PNG and previews it via `awww` |
| `POST` | `/api/export-mp4` | Encodes submitted PNG frames into a looping `libx264` MP4 via `ffmpeg` |

---

## 📁 Project Structure

```text
.
├── package.json                # Zero-dependency package metadata, bin & scripts
├── README.md                   # English documentation
├── README.zh-CN.md             # Simplified Chinese documentation
├── bin/
│   └── sonnys.mjs              # Executable CLI entry point (`sonnys`)
├── cli/
│   └── index.mjs               # Zero-dependency CLI commands & option parser
├── scripts/
│   └── install.sh              # One-line user-space installer / uninstaller
├── docs/
│   └── assets/                 # Product screenshots (dark & light landing/studio)
├── backend/                    # Standalone Node.js ESM backend (CORS + API-only)
│   ├── index.mjs               # Backend & frontend server factories
│   ├── config.mjs              # Ports, paths, CORS & MIME configuration
│   ├── api.mjs                 # /api/* REST handlers & CORS preflight
│   ├── static.mjs              # Static file server with API base injection
│   └── services/
│       └── media.mjs           # Wallpaper I/O, DataURL decoding, awww & ffmpeg
└── frontend/                   # Standalone native ES Module frontend (zero build)
    ├── index.html              # Application shell
    ├── styles/                 # Modular stylesheets (tokens, landing, studio)
    └── js/
        ├── app.js              # Frontend entry point
        ├── config/             # api.js, constants.js, presets.js (built-in recipes), options.js (option specs)
        ├── state/              # store.js (global state & history), recipes.js (recipe store & snapshot normalization)
        ├── landing/            # ocean-bg.js (WebGL ocean) & text-poster.js
        ├── engine/             # glyph-atlas.js, renderer.js & worker/ (Module Worker)
        ├── ui/                 # router, viewport, controls, styles-panel, library, events
        └── export/             # exporters.js (TXT / ANSI / SVG / HTML exporters)
```

Built-in presets and user recipes are the same data: a name plus one complete config snapshot. `npm run check` enforces that invariant — a preset may only consist of configurable options, and every value is typeable in the inspector.
