// ASCII Sonnys — Ultra-Fast 2-Pass WebGL Oblique Aerial ASCII Ocean Shader
// Pass 1 renders ocean physics ONCE per ASCII cell into a tiny FBO texture (~200x fewer pixels!).
// Pass 2 rasterizes crisp high-density ASCII glyphs + hardware-filtered moderate bloom at native res.
// Zero mouse interactivity, oblique 3/4 aerial camera angle, tuned for both Dark (#000) & Light (#fff).

const ATLAS_GLYPHS = ' .·,:;-~≈=+*#%@▓';

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// PASS 1: Runs ONLY at cell-grid resolution (e.g., 320x140 = ~45k pixels!)
// Outputs RGB = ocean color, A = perceptual glyph density/luminance
const OCEAN_PASS_FRAG = `
precision highp float;

varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uLightMode;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

// Single Gerstner-inspired trochoidal swell (returns height + horizontal crest pinch)
float swell(vec2 p, vec2 dir, float freq, float speed, float steep, float t) {
  float ph = dot(p, dir) * freq - t * speed;
  float s = 0.5 + 0.5 * sin(ph);
  return pow(s, steep);
}

// Oblique aerial 3D ocean surface elevation with organic curved swell fronts
float oceanHeight(vec2 p, float t) {
  // Gentle curving wave fronts like real coastal / open-sea swells
  vec2 bend = vec2(
    sin(p.y * 0.17 + t * 0.18) * 0.85,
    cos(p.x * 0.14 - t * 0.15) * 0.65
  );
  vec2 q = p + bend;

  float h = 0.0;
  // Sweeping diagonal primary swells rolling from upper-right toward lower-left
  h += swell(q, normalize(vec2(-0.56, -0.83)), 0.52, 0.95, 2.35, t) * 0.48;
  h += swell(q, normalize(vec2(-0.78, -0.62)), 0.82, 1.25, 2.15, t) * 0.28;
  h += swell(q, normalize(vec2(-0.26, -0.96)), 1.18, 1.55, 2.00, t) * 0.18;
  h += swell(q, normalize(vec2(-0.88, -0.47)), 1.85, 1.95, 1.80, t) * 0.10;
  h += swell(q, normalize(vec2( 0.24, -0.97)), 2.65, 2.25, 1.65, t) * 0.055;

  // Fine wind-driven surface ripples
  h += (fbm(q * 0.92 + vec2(-t * 0.32, -t * 0.58)) - 0.5) * 0.16;
  return h;
}

void main() {
  float aspect = uRes.x / max(1.0, uRes.y);

  // Elevated 3/4 oblique aerial perspective (looking diagonally down across rolling swells)
  // Smooth subtle perspective depth across the entire frame without harsh empty cutoff
  float depth = mix(1.0, 2.65, pow(vUv.y, 1.15));
  vec2 centered = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.5);

  // Rotate camera view ~28 degrees for dramatic sweeping diagonal ocean lines
  float ca = 0.88, sa = 0.47;
  vec2 rotPos = mat2(ca, -sa, sa, ca) * centered;
  vec2 wp = rotPos * (7.2 * depth) + vec2(0.0, depth * 3.4);

  // Single-pass analytical elevation + finite-difference 3D normal
  float eps = 0.09 * depth;
  float hC = oceanHeight(wp, uTime);
  float hX = oceanHeight(wp + vec2(eps, 0.0), uTime);
  float hY = oceanHeight(wp + vec2(0.0, eps), uTime);

  // Slight parallax crest shift to evoke physical 3D wave volume cheaply
  wp += vec2(0.14, 0.22) * hC;
  hC = oceanHeight(wp, uTime);

  vec3 N = normalize(vec3((hC - hX) / eps * 1.45, (hC - hY) / eps * 1.45, 1.0));
  vec3 V = normalize(vec3(-centered.x * 0.45, -centered.y * 0.55 - 0.35, 1.0));
  vec3 L = normalize(vec3(0.42, 0.52, 0.74)); // Oblique high-angle sunlight/moonlight

  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - NdotV, 2.4);
  vec3 H = normalize(L + V);
  float specBroad = pow(max(dot(N, H), 0.0), 14.0);
  float specSharp = pow(max(dot(N, H), 0.0), 72.0);

  // Subsurface scattering inside elevated wave crests
  float crest = smoothstep(0.28, 0.96, hC);
  float sss = pow(crest, 1.6) * (0.4 + 0.6 * NdotL);

  // Organic breaking seafoam caps + lacy wind-blown foam streaks along ridges
  float slope = length(N.xy);
  float foamNoise = fbm(wp * 0.95 + vec2(-uTime * 0.22, -uTime * 0.42));
  float foamCap = smoothstep(0.62, 0.98, hC + slope * 0.26 + (foamNoise - 0.5) * 0.30);
  float foamLace = smoothstep(0.58, 0.85, foamNoise) * smoothstep(0.40, 0.82, hC) * 0.52;
  float foam = clamp(foamCap + foamLace, 0.0, 1.0);

  // Graceful atmospheric fade-out at top horizon & all four outer edges
  float topFade = smoothstep(0.99, 0.64, vUv.y);
  float botFade = smoothstep(0.0, 0.14, vUv.y);
  float edgeX = 1.0 - pow(abs(vUv.x - 0.5) * 2.0, 3.0) * 0.48;
  float atten = clamp(topFade * botFade * edgeX, 0.0, 1.0);

  if (uLightMode < 0.5) {
    // DARK MODE: Pure Midnight Ultramarine -> Klein Blue -> Sapphire -> Pure Ice White (zero green/teal cast!)
    vec3 abyss = vec3(0.01, 0.07, 0.42);
    vec3 mid   = vec3(0.05, 0.26, 0.88);
    vec3 royal = vec3(0.32, 0.58, 1.00);
    vec3 white = vec3(0.97, 0.98, 1.00);

    vec3 c = mix(abyss, mid, clamp(fresnel * 0.7 + crest * 0.65 + NdotL * 0.3, 0.0, 1.0));
    c = mix(c, royal, clamp(sss * 0.78 + specBroad * 0.42, 0.0, 1.0));
    c += white * (specSharp * 0.75 + specBroad * 0.15);
    c = mix(c, white, foam * 0.92);

    float rawL = clamp(
      crest * 0.46 +
      sss * 0.36 +
      fresnel * 0.24 +
      specBroad * 0.34 +
      specSharp * 0.62 +
      foam * 0.70,
      0.0,
      1.0
    );
    float lum = smoothstep(0.14, 0.96, rawL) * atten;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), lum);
  } else {
    // LIGHT MODE: Deep Ultramarine & International Klein Blue (#002FA7) pigment waves on pure #ffffff
    vec3 abyssIKB  = vec3(0.00, 0.11, 0.46); // deep ultramarine shadow
    vec3 kleinBlue = vec3(0.00, 0.185, 0.655); // authentic International Klein Blue (#002FA7)
    vec3 brightIKB = vec3(0.04, 0.28, 0.86); // electric Klein cobalt
    vec3 foamMist  = vec3(0.46, 0.68, 0.98); // crisp azure-white breaking crest

    vec3 c = mix(abyssIKB, kleinBlue, clamp(crest * 0.72 + NdotL * 0.35, 0.0, 1.0));
    c = mix(c, brightIKB, clamp(sss * 0.68 + specBroad * 0.45, 0.0, 1.0));
    c = mix(c, foamMist, clamp(foam * 0.48 + specSharp * 0.40, 0.0, 0.62));

    float ridgeContrast = clamp(
      crest * 0.56 +
      slope * 0.42 +
      sss * 0.32 +
      foam * 0.70 +
      specBroad * 0.28,
      0.0,
      1.0
    );
    float lum = smoothstep(0.09, 0.90, ridgeContrast) * atten;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), lum);
  }
}
`;

// PASS 2: Ultra-lightweight full-res ASCII glyph lookup + hardware-filtered bloom
const COMPOSITE_PASS_FRAG = `
precision highp float;

varying vec2 vUv;
uniform vec2 uRes;
uniform vec2 uGrid;
uniform vec2 uCellSize;
uniform float uLightMode;
uniform sampler2D uOceanTex;
uniform sampler2D uAtlas;
uniform float uGlyphCount;

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 cellIdx = floor(frag / uCellSize);
  vec2 cellUv = fract(frag / uCellSize);
  cellUv.y = 1.0 - cellUv.y;

  // Center of this ASCII cell in normalized [0..1] grid texture space
  vec2 gridUv = (cellIdx + 0.5) / uGrid;
  vec4 cell = texture2D(uOceanTex, gridUv);
  vec3 col = cell.rgb;
  float lum = cell.a;

  // High-density ASCII glyph alpha
  float gIdx = floor(clamp(lum, 0.0, 0.999) * uGlyphCount);
  float atlasU = (gIdx + clamp(cellUv.x, 0.02, 0.98)) / uGlyphCount;
  float glyphAlpha = texture2D(uAtlas, vec2(atlasU, clamp(cellUv.y, 0.02, 0.98))).a;

  // Cheap hardware-interpolated multi-radius bloom from the tiny FBO texture!
  vec2 px = 1.0 / uGrid;
  vec4 b1 = texture2D(uOceanTex, gridUv + vec2( px.x * 1.8,  px.y * 1.2));
  vec4 b2 = texture2D(uOceanTex, gridUv + vec2(-px.x * 1.8, -px.y * 1.2));
  vec4 b3 = texture2D(uOceanTex, gridUv + vec2(-px.x * 1.8,  px.y * 1.2));
  vec4 b4 = texture2D(uOceanTex, gridUv + vec2( px.x * 1.8, -px.y * 1.2));
  vec4 b5 = texture2D(uOceanTex, gridUv + vec2( px.x * 3.6,  0.0));
  vec4 b6 = texture2D(uOceanTex, gridUv + vec2(-px.x * 3.6,  0.0));

  float w0 = pow(lum, 1.85) * 1.6;
  float w1 = pow(b1.a, 1.9) + pow(b2.a, 1.9) + pow(b3.a, 1.9) + pow(b4.a, 1.9);
  float w2 = (pow(b5.a, 1.9) + pow(b6.a, 1.9)) * 0.7;
  float wNorm = (w0 + w1 + w2) / 7.0;

  vec3 cSum = col * w0 + (b1.rgb * b1.a + b2.rgb * b2.a + b3.rgb * b3.a + b4.rgb * b4.a)
            + (b5.rgb * b5.a + b6.rgb * b6.a) * 0.7 + vec3(0.0005);
  float aSum = w0 + b1.a + b2.a + b3.a + b4.a + (b5.a + b6.a) * 0.7 + 0.0005;
  vec3 bloomCol = (cSum / aSum) * wNorm;

  if (uLightMode < 0.5) {
    // Pure #000000 void + crisp glowing blue/white ASCII waves + moderate velvet bloom
    vec3 glyphLight = col * glyphAlpha * (0.26 + 0.92 * lum);
    vec3 finalCol = clamp(glyphLight + bloomCol * 0.42, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, 1.0);
  } else {
    // Pure #ffffff void + inverted dark/black-ink glow (deep smoky obsidian-IKB aura) + deep Klein Blue strokes
    vec3 darkAuraCol = mix(vec3(0.02, 0.03, 0.08), vec3(0.00, 0.06, 0.24), 0.35);
    float darkGlow = clamp(wNorm * 0.72, 0.0, 0.48);
    vec3 halo = mix(vec3(1.0), darkAuraCol, darkGlow);
    float inkA = clamp(glyphAlpha * (0.26 + 0.88 * lum), 0.0, 0.99);
    vec3 finalCol = mix(halo, col, inkA);
    gl_FragColor = vec4(finalCol, 1.0);
  }
}
`;

function createGlyphAtlasCanvas(glyphs, cellW, cellH) {
  const c = document.createElement('canvas');
  c.width = glyphs.length * cellW;
  c.height = cellH;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffffff';
  const fontSize = Math.round(cellH * 0.94);
  ctx.font = `600 ${fontSize}px "CaskaydiaMono NF", "FiraCode Nerd Font", "Sarasa Mono SC", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < glyphs.length; i++) {
    ctx.fillText(glyphs[i], i * cellW + cellW * 0.5, cellH * 0.54);
  }
  return c;
}

function createProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Shader error: ${log}`);
    }
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

export class AsciiOceanBackground {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });
    this.running = false;
    this.rafId = 0;
    this.t = 9.5;
    this.lastTs = 0;
    this.lastDrawTs = 0;
    this.frameIntervalMs = 1000 / 36; // Smooth 36fps cap for minimal laptop GPU/battery use
    this.theme = 'dark';
    this.dpr = 1;
    this.cellW = 6;
    this.cellH = 9;
    this.gridW = 1;
    this.gridH = 1;

    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);

    if (this.gl) {
      this._initGl();
    }

    window.addEventListener('resize', this._onResize);
    this._onResize();
  }

  _initGl() {
    const gl = this.gl;

    // Shared fullscreen quad
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    // Pass 1 program (ocean physics at cell-grid resolution)
    this.oceanProg = createProgram(gl, VERT_SRC, OCEAN_PASS_FRAG);
    this.uOcean = {
      res: gl.getUniformLocation(this.oceanProg, 'uRes'),
      time: gl.getUniformLocation(this.oceanProg, 'uTime'),
      lightMode: gl.getUniformLocation(this.oceanProg, 'uLightMode'),
    };
    this.aOceanPos = gl.getAttribLocation(this.oceanProg, 'aPos');

    // Pass 2 program (ASCII composite + hardware bloom)
    this.compProg = createProgram(gl, VERT_SRC, COMPOSITE_PASS_FRAG);
    this.uComp = {
      res: gl.getUniformLocation(this.compProg, 'uRes'),
      grid: gl.getUniformLocation(this.compProg, 'uGrid'),
      cellSize: gl.getUniformLocation(this.compProg, 'uCellSize'),
      lightMode: gl.getUniformLocation(this.compProg, 'uLightMode'),
      oceanTex: gl.getUniformLocation(this.compProg, 'uOceanTex'),
      atlas: gl.getUniformLocation(this.compProg, 'uAtlas'),
      glyphCount: gl.getUniformLocation(this.compProg, 'uGlyphCount'),
    };
    this.aCompPos = gl.getAttribLocation(this.compProg, 'aPos');

    // Glyph Atlas texture on unit 1
    const glyphs = Array.from(ATLAS_GLYPHS);
    this.glyphCount = glyphs.length;
    const atlasCanvas = createGlyphAtlasCanvas(glyphs, 20, 30);
    this.atlasTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);

    // Offscreen FBO + texture on unit 0 (resized dynamically to gridW x gridH)
    this.oceanTex = gl.createTexture();
    this.oceanFbo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.oceanTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.useProgram(this.compProg);
    gl.uniform1i(this.uComp.oceanTex, 0);
    gl.uniform1i(this.uComp.atlas, 1);
    gl.uniform1f(this.uComp.glyphCount, this.glyphCount);
  }

  _resizeFbo(gridW, gridH) {
    const gl = this.gl;
    if (!gl) return;
    this.gridW = Math.max(16, gridW);
    this.gridH = Math.max(16, gridH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.oceanTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, this.gridW, this.gridH, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, null
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.oceanFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.oceanTex, 0
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    if (this.running) this._draw();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    this.lastDrawTs = 0;
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  _onResize() {
    // Cap DPR at 1.5 for crisp glyphs with ~45% less GPU fillrate
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // High-density crisp grid (~320x140 cells)
    const baseW = w > 1280 ? 5.5 : 5.0;
    const baseH = w > 1280 ? 8.5 : 7.5;
    this.cellW = baseW * this.dpr;
    this.cellH = baseH * this.dpr;

    const gw = Math.ceil(this.canvas.width / this.cellW);
    const gh = Math.ceil(this.canvas.height / this.cellH);
    this._resizeFbo(gw, gh);
    if (this.running) this._draw();
  }

  _tick(ts) {
    if (!this.running) return;
    if (ts - this.lastDrawTs >= this.frameIntervalMs) {
      const dt = Math.min(0.06, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.lastDrawTs = ts;
      this.t += dt;
      this._draw();
    }
    this.rafId = requestAnimationFrame(this._tick);
  }

  _draw() {
    const gl = this.gl;
    if (!gl || !this.oceanProg || !this.compProg) return;
    const lightFlag = this.theme === 'light' ? 1.0 : 0.0;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);

    // PASS 1: Compute ocean physics ONCE per ASCII cell (tiny gridW x gridH FBO!)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.oceanFbo);
    gl.viewport(0, 0, this.gridW, this.gridH);
    gl.useProgram(this.oceanProg);
    gl.enableVertexAttribArray(this.aOceanPos);
    gl.vertexAttribPointer(this.aOceanPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(this.uOcean.res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uOcean.time, this.t);
    gl.uniform1f(this.uOcean.lightMode, lightFlag);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // PASS 2: Rasterize crisp ASCII glyphs + hardware-filtered bloom to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.compProg);
    gl.enableVertexAttribArray(this.aCompPos);
    gl.vertexAttribPointer(this.aCompPos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.oceanTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform2f(this.uComp.res, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.uComp.grid, this.gridW, this.gridH);
    gl.uniform2f(this.uComp.cellSize, this.cellW, this.cellH);
    gl.uniform1f(this.uComp.lightMode, lightFlag);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
