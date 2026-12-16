<div align="center">

```text
   ≈░▒  A S C I I   S O N N Y S  ▒░≈
```

### 零依赖本地高分 ASCII 艺术壁纸与终端字符画工作台

*面向 2560×1600 1:1 原生像素壁纸与 Neovim `snacks.dashboard` 透明真彩导出，采用前后端分离架构，内置 `sonnys` 命令行工具、WebGL 3D 动态海浪首页与 7 种独立 Module Web Worker 图形学引擎。*

<p>
  <a href="./README.md">English</a> | <strong>简体中文</strong>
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
  <a href="#-产品预览">产品预览</a> •
  <a href="#-安装方式">安装方式</a> •
  <a href="#-命令行用法">命令行</a> •
  <a href="#-7-种渲染引擎">渲染引擎</a> •
  <a href="#-快捷键">快捷键</a> •
  <a href="#-目录结构">目录结构</a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/studio-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/studio-light.png" />
  <img src="docs/assets/studio-dark.png" alt="ASCII Sonnys Workbench Studio" width="100%" />
</picture>

</div>

---

## ✨ 产品预览

支持纯黑 / 纯白双主题无缝切换，首页采用 **2-Pass WebGL 3/4 俯瞰高密 ASCII 动态海浪**与居中毛玻璃文件选择器，拖放图片、`.txt` 文本或 `.json` 配方即可直达工作台。

| 极简动态首页（深色 · 宝蓝白沫） | 极简动态首页（浅色 · 克莱因蓝） |
| :---: | :---: |
| ![Landing Dark](docs/assets/landing-dark.png) | ![Landing Light](docs/assets/landing-light.png) |

| 专业工作台（Dark Mode） | 专业工作台（Light Mode） |
| :---: | :---: |
| ![Studio Dark](docs/assets/studio-dark.png) | ![Studio Light](docs/assets/studio-light.png) |

---

## 🎯 核心特性

- **前后端彻底分离**：`frontend/`（纯浏览器原生 ES Modules + WebGL + Module Web Worker）与 `backend/`（支持 CORS 与纯 API 模式的 Node.js REST 服务）既可**独立跨端口/跨域名部署**，也可**单命令一体启动**。
- **零依赖 · 零构建**：仅依赖 Node.js `>= 18` 原生模块，无需任何 `npm install` 或打包构建。
- **内置命令行（`sonnys`）**：支持一体启动（`serve`）、独立后端（`api`）、独立前端（`web`）、分离双端开发（`dev`）、本地壁纸库查询（`wallpapers`）与环境体检（`doctor`）。
- **7 种图形学渲染引擎**：全部运行于独立 Module Web Worker，支持 2560×1600 原生 1:1 像素渲染与半分辨率极速预览。
- **12 套预设 & 8 轨检查器**：覆盖引擎与字符、画布与网格、色彩与背景、影调预处理、智能分区（平坦区净化 + 色相吸管 + 可拖动 ROI 焦区环）、后期特效、微动态引擎与全格式导出。
- **桌面与终端完整闭环**：支持导出 **1:1 PNG / WebP / SVG / 透明真彩 ANSI `.txt` / 纯文本 / 独立 HTML / 无缝循环 MP4 / JSON 配方**，支持一键存入 `~/Pictures/Wallpapers` 与 `awww` 桌面实时预览。

---

## 📦 安装方式

### 环境要求

- **Node.js `>= 18`**（必需，零依赖）
- **可选工具**：`ffmpeg`（MP4 循环导出）、`awww`（Wayland 桌面实时壁纸预览）

### 方式一：`npx` 免安装即用

```bash
npx github:Shangshui0302/ascii-sonnys --open
```

### 方式二：`npm` 全局安装 CLI

```bash
npm install -g github:Shangshui0302/ascii-sonnys
sonnys --open
```

### 方式三：一键安装脚本（Linux / macOS，无需 root）

```bash
curl -fsSL https://raw.githubusercontent.com/Shangshui0302/ascii-sonnys/main/scripts/install.sh | bash
sonnys --open
```

随时卸载：

```bash
~/.local/share/ascii-sonnys/scripts/install.sh --uninstall
```

### 方式四：源码运行与本地开发

```bash
git clone https://github.com/Shangshui0302/ascii-sonnys.git
cd ascii-sonnys
npm link       # 注册全局 `sonnys` 命令
npm start      # 一体启动，或运行 `npm run dev` 前后端分离启动
```

---

## 💻 命令行用法

```bash
sonnys [command] [options]
```

| 子命令 | 说明 |
| :--- | :--- |
| `sonnys` / `serve` | 一体化启动（前端 + 后端 API，默认 `:4173`） |
| `sonnys api` | 仅启动**独立后端 API**（默认 `:4174`，启用 CORS） |
| `sonnys web` | 仅启动**独立前端静态服务**（默认 `:5173`，通过 `--api` 连接后端） |
| `sonnys dev` | 一键同时启动分离的**前端（`:5173`）+ 后端（`:4174`）** |
| `sonnys wallpapers` (`ls`) | 列出本地壁纸库中的所有图片（支持 `--json`） |
| `sonnys doctor` (`info`) | 检测 Node.js、壁纸目录、`ffmpeg` 与 `awww` 可用性 |

### 常用示例

```bash
# 一键启动并自动在浏览器打开深色工作台
sonnys --open --studio --theme dark

# 前后端完全分离运行
sonnys api -p 4174 --cors http://127.0.0.1:5173
sonnys web -p 5173 --api http://127.0.0.1:4174 --open

# 一条命令同时拉起前后端分离环境
sonnys dev --open

# 检查本机运行环境
sonnys doctor
```

> [!TIP]
> 若使用 Nginx、Caddy 或任意静态服务器单独托管 `frontend/`，只需在访问地址中传入 `?api=http://127.0.0.1:4174` 即可自动连接后端 API。

### 环境变量

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `4173` | 一体化服务端口（`serve`） |
| `API_PORT` | `4174` | 独立后端 API 端口（`api` / `dev`） |
| `WEB_PORT` | `5173` | 独立前端服务端口（`web` / `dev`） |
| `HOST` | `127.0.0.1` | 绑定主机地址 |
| `CORS_ORIGIN` | `*` | 后端 API 响应的 `Access-Control-Allow-Origin` |
| `WALLPAPER_DIR` | `~/Pictures/Wallpapers` | 本地壁纸库读写目录 |

---

## 🧠 7 种渲染引擎

所有算法均在 `frontend/js/engine/worker/` 独立 Module Web Worker 中执行：

| 引擎 ID | 代号 | 算法原理 | 适用场景 |
| :--- | :---: | :--- | :--- |
| `shape6d` | `VEC-6D` | Alex Harri 6D 形状向量 + 10D 外圈方向对比锐化 | 插画、建筑、高细节壁纸（默认推荐） |
| `sobel` | `SOBEL` | Acerola Sobel 梯度直方图边缘方向替换 | 几何线条、工程蓝图、硬边线稿 |
| `luminance` | `DITHER` | 明度阶梯 + Floyd-Steinberg / Atkinson / Bayer 4×4 & 8×8 / IGN 抖动 | 复古印刷、半调网点、CRT 终端 |
| `template` | `PATCH` | 4×6 亚像素字形位图 MSE 模板匹配 | 配合内置 5×7 点阵字实现 1:1 硬边像素风 |
| `braille` | `BRAILLE` | 2×4 Unicode 盲文点阵（每格 8 子像素 + 自适应阈值） | 超高剪影精度、小主体、Neovim 透明终端 |
| `quadrant` | `QUAD` | 2×2 象限块最优双色分区求解 | 低多边形双色像素马赛克 |
| `flow` | `FLOW` | 结构张量切线流场（支持锁定强边缘的微风动画） | 纹理流动感海报、循环动态壁纸 |

---

## ⌨️ 快捷键

| 快捷键 | 功能 | 快捷键 | 功能 |
| :---: | :--- | :---: | :--- |
| `B` | 开关原图 / ASCII 对比卷帘 | `0` / `1` | 适应画布 / 1:1 原生像素检视 |
| `R` | 显示 / 拖动 ROI 焦区保护环 | `Space` | 播放 / 暂停微动态引擎 |
| `I` | 开启画布吸色器（平坦区色相） | `Tab` | 切换专注画布模式（Zen Mode） |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做（最多 50 步历史） | `Esc` | 退出吸色器模式 |

---

## 🔌 后端 REST API

| 方法 | 路径 | 说明 |
| :---: | :--- | :--- |
| `GET` | `/api/health` | 健康检查（`{ ok: true }`） |
| `GET` | `/api/info` | 获取应用信息、壁纸库目录与默认原生分辨率 |
| `GET` | `/api/wallpapers` | 列出 `WALLPAPER_DIR` 中的可用图片 |
| `GET` | `/api/wallpaper/:name` | 读取本地壁纸库中的指定图片 |
| `POST` | `/api/save-wallpaper` | 将渲染结果（Base64 DataURL）保存至 `WALLPAPER_DIR` |
| `POST` | `/api/preview-awww` | 写入临时图并调用 `awww` 实时切换桌面壁纸 |
| `POST` | `/api/export-mp4` | 接收帧序列并调用 `ffmpeg` 封装 `libx264` 循环 MP4 |

---

## 📁 目录结构

```text
.
├── package.json                # 零依赖包配置、CLI bin 注册与脚本
├── README.md                   # 英文主文档
├── README.zh-CN.md             # 简体中文文档
├── bin/
│   └── sonnys.mjs              # 可执行 CLI 入口（`sonnys`）
├── cli/
│   └── index.mjs               # 零依赖命令行解析与子命令实现
├── scripts/
│   └── install.sh              # 一键用户态安装 / 卸载脚本
├── docs/
│   └── assets/                 # README 产品配图（深/浅色首页与工作台）
├── backend/                    # 独立 Node.js ESM 后端（CORS + API-only）
│   ├── index.mjs               # 后端与前端服务工厂
│   ├── config.mjs              # 端口、路径、CORS 与 MIME 配置
│   ├── api.mjs                 # /api/* 路由处理与 CORS 预检
│   ├── static.mjs              # 静态资源服务（支持注入 API Base）
│   └── services/
│       └── media.mjs           # 壁纸读写、DataURL 解析、awww 与 ffmpeg 封装
└── frontend/                   # 独立原生 ES Module 前端（零构建步骤）
    ├── index.html              # 应用页面骨架
    ├── styles/                 # 模块化样式表（tokens、landing、studio）
    └── js/
        ├── app.js              # 前端启动入口
        ├── config/             # api.js、constants.js、presets.js（内置配方）、options.js（可配置项规格）
        ├── state/              # store.js（全局状态与历史栈）、recipes.js（配方读写与快照归一）
        ├── landing/            # ocean-bg.js（WebGL 海浪）与 text-poster.js
        ├── engine/             # glyph-atlas.js、renderer.js 与 worker/（Module Worker）
        ├── ui/                 # router、viewport、controls、styles-panel、library、events
        └── export/             # exporters.js（TXT / ANSI / SVG / HTML 导出器）
```

内置预设与用户配方是同一份数据：一个名字加一份完整配置快照。`npm run check` 会校验这条业务不变式——预设只能由可配置项构成，且每个值都能在检查器里精确输入。
