# ASCII SONNYS

零依赖本地 ASCII 艺术壁纸与终端字符画工作台，面向高分原生像素壁纸（如 2560×1600 1:1 对齐）与 Neovim `snacks.dashboard` 透明真彩导出。

## 启动方式

```bash
cd ~/Projects/ascii-sonnys
node server.mjs
# 或 npm start
# 浏览器打开 http://127.0.0.1:4173/
```

可选环境变量：
- `PORT=4173`（默认端口）
- `HOST=127.0.0.1`
- `WALLPAPER_DIR=~/Pictures/Wallpapers`（本地壁纸库目录）

## 主要特性

- **极简动态首页**：纯黑/纯白底上的 2-Pass WebGL 3/4 俯瞰高密 ASCII 动态海浪（深色宝蓝/白沫发光，浅色克莱因蓝 + 反相暗墨晕影）与居中动态毛玻璃文件选择器，支持拖拽/点击/粘贴图片、`.txt` 文本与 `.json` 配方。
- **7 种图形学渲染引擎**（独立 Web Worker 执行）：
  1. `shape6d` — Alex Harri 6D 形状向量 + 10D 外圈边缘对比锐化
  2. `sobel` — Acerola Sobel 梯度直方图边缘方向替换
  3. `luminance` — 亮度阶梯 + Floyd-Steinberg / Atkinson / Bayer 4×4 / Bayer 8×8 / IGN 抖动
  4. `template` — 4×6 亚像素字形模板匹配
  5. `braille` — 2×4 Unicode 盲文子像素矩阵
  6. `quadrant` — 2×2 双色象限最优马赛克
  7. `flow` — 结构张量流场（支持锁定强边缘的微风动画）
- **通用 12 套预设 & 8 轨管线检查器**：引擎与字符、画布与网格、色彩与背景、影调预处理、智能分区（平坦区净化 + 画布色相吸管 + 可拖动 ROI 焦区保护）、后期特效（Bloom / RGB 色散 / 扫描线 / 蓝图网格 / 暗角 / 颗粒）、微动态引擎、全格式导出与代码预览。
- **桌面与终端闭环**：支持 1:1 PNG / WebP / SVG / 透明真彩 ANSI `.txt` / 纯文本 / 独立 HTML / `ffmpeg` 无缝循环 MP4 / JSON 配方，并支持一键存入 `~/Pictures/Wallpapers` 与 `awww` 桌面临时预览。
