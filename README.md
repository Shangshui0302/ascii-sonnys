<div align="center">

```text
   ≈░▒  A S C I I   S O N N Y S  ▒░≈
```

### Zero-Dependency Local High-DPI ASCII Art Wallpaper & Terminal Workbench

*Built for native 2560×1600 1:1 pixel wallpapers and transparent true-color Neovim `snacks.dashboard` exports, featuring a 2-pass WebGL 3D ASCII ocean landing page and 7 graphics engines running in a dedicated Module Web Worker.*

<p>
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-111111?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 18" />
  <img src="https://img.shields.io/badge/Dependencies-0%20Zero-0047AB?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Frontend-Native%20ESM%20%2B%20WebGL-111111?style=flat-square&logo=webgl&logoColor=white" alt="Native ESM + WebGL" />
  <img src="https://img.shields.io/badge/Compute-Module%20Web%20Worker-0047AB?style=flat-square" alt="Module Web Worker" />
  <img src="https://img.shields.io/badge/Engines-7%20Algorithms-111111?style=flat-square" alt="7 Algorithms" />
  <img src="https://img.shields.io/badge/Export-PNG%20%7C%20WebP%20%7C%20SVG%20%7C%20ANSI%20%7C%20MP4-0047AB?style=flat-square" alt="Export Formats" />
</p>

<p>
  <a href="#-preview">Preview</a> •
  <a href="#-highlights">Highlights</a> •
  <a href="#-quick-start">Quick Start</a> •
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

- **Zero Dependencies & Zero Build Step**: Powered strictly by Node.js built-in modules (`http`, `fs`, `child_process`) on the server and native browser ES Modules + Module Web Worker on the client. Clone and run instantly.
- **7 Graphics Rendering Engines**: Offloaded to a dedicated Module Web Worker for smooth interaction, supporting native 1:1 2560×1600 pixel rendering and half-resolution fast draft previews.
- **12 Studio Presets & 8-Rail Inspector Pipeline**: Full control over **Engine & Characters, Canvas & Grid, Color & Background, Tone Preprocessing, Smart Regions (flat-region cleanup + canvas hue eyedropper + draggable ROI focal protection), Post-FX (Bloom / RGB Split / Scanlines / Blueprint Grid / Vignette / Grain), Motion Engine, and Multi-Format Export**.
- **End-to-End Desktop & Terminal Workflow**:
  - Export **1:1 PNG / WebP / SVG / Transparent True-Color ANSI `.txt` / Plain Text / Standalone HTML / Seamless Loop MP4 / JSON Recipe**.
  - One-click save to your local wallpaper library (default `~/Pictures/Wallpapers`) and instant live desktop preview via `awww`.
  - Built-in `64×23` transparent true-color Braille preset ready for Neovim `snacks.dashboard`.

---

## 🚀 Quick Start

### Requirements

- **Node.js `>= 18`** (required, no `npm install` needed)
- **Optional CLI tools**:
  - `ffmpeg`: encodes animated ASCII frames into seamless looping `.mp4` videos
  - `awww`: applies live wallpaper previews on Wayland desktops

### Run Locally

```bash
git clone https://github.com/Shangshui0302/ascii-sonnys.git ascii-sonnys
cd ascii-sonnys
npm start
# or directly:
node server/index.mjs
```

Open **`http://127.0.0.1:4173/`** in your browser.

> [!TIP]
> Direct URL parameters are supported:
> - `http://127.0.0.1:4173/?theme=light` — Light-mode landing page
> - `http://127.0.0.1:4173/#studio` — Jump directly into the workbench

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4173` | HTTP server listening port |
| `HOST` | `127.0.0.1` | HTTP server bind address |
| `WALLPAPER_DIR` | `~/Pictures/Wallpapers` | Local wallpaper library directory |

---

## 🧠 Rendering Engines

All 7 engines execute inside `public/js/engine/worker/` as native ES modules so the UI remains responsive:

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

Available inside the Workbench view (`#studio`):

| Shortcut | Action | Shortcut | Action |
| :---: | :--- | :---: | :--- |
| `B` | Toggle Original / ASCII split curtain | `0` / `1` | Fit to canvas / 1:1 native pixel view |
| `R` | Show / drag ROI focal protection ring | `Space` | Play / pause motion engine |
| `I` | Toggle canvas hue eyedropper | `Tab` | Toggle Zen Mode (distraction-free canvas) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo (up to 50 steps) | `Esc` | Exit eyedropper mode |

---

## 🔌 Local API Reference

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/api/info` | Returns app metadata, wallpaper directory, and native resolution |
| `GET` | `/api/wallpapers` | Lists image files available in `WALLPAPER_DIR` |
| `GET` | `/api/wallpaper/:name` | Streams a wallpaper image from `WALLPAPER_DIR` |
| `POST` | `/api/save-wallpaper` | Saves a rendered Base64 DataURL image into `WALLPAPER_DIR` |
| `POST` | `/api/preview-awww` | Writes a temporary PNG and previews it via `awww` |
| `POST` | `/api/export-mp4` | Encodes submitted PNG frames into a looping `libx264` MP4 via `ffmpeg` |

---

## 📁 Project Structure

```text
.
├── package.json                # Project metadata & scripts (zero dependencies)
├── README.md                   # English documentation
├── README.zh-CN.md             # Simplified Chinese documentation
├── docs/
│   └── assets/                 # Product screenshots (dark & light landing/studio)
├── server/                     # Zero-dependency Node.js ESM server
│   ├── index.mjs               # HTTP server bootstrap & route dispatch
│   ├── config.mjs              # Port, paths, MIME types & image extensions
│   ├── api.mjs                 # /api/* route handlers
│   ├── static.mjs              # Static file server for public/
│   └── services/
│       └── media.mjs           # Wallpaper I/O, DataURL decoding, awww & ffmpeg wrappers
└── public/                     # Native ES Module frontend (zero build step)
    ├── index.html              # Application shell
    ├── styles/                 # Modular stylesheets
    │   ├── tokens.css          # Theme tokens, resets & glassmorphic primitives
    │   ├── landing.css         # Minimalist landing view styles
    │   └── studio.css          # Workbench layout, inspector & overlays
    └── js/
        ├── app.js              # Frontend entry point
        ├── config/             # constants.js (charsets/palettes/5x7 font) & presets.js
        ├── state/              # store.js (global state, DOM registry & undo history)
        ├── landing/            # ocean-bg.js (WebGL ocean) & text-poster.js
        ├── engine/             # glyph-atlas.js, renderer.js & worker/ (Module Worker)
        ├── ui/                 # router, viewport, controls, styles-panel, library, events
        └── export/             # exporters.js (TXT / ANSI / SVG / HTML exporters)
```
