/**
 * Renderizador leve de superfícies 3D z = f(x, y) em HTML5 Canvas
 * para a pré-visualização animada da tela inicial e miniaturas dos cartões de exemplo.
 */

import { validateAndCompile } from '../math/exprEvaluator.js';

const PALETTE_STOPS = [
  [104, 183, 214], // Azul céu
  [123, 153, 214], // Azul lavanda
  [214, 148, 200], // Rosa orquídea
  [248, 154, 123], // Coral
  [247, 201, 155], // Pêssego
];

function lerpColor(t, lightFactor) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (PALETTE_STOPS.length - 1);
  const idx = Math.min(PALETTE_STOPS.length - 2, Math.floor(scaled));
  const frac = scaled - idx;

  const c1 = PALETTE_STOPS[idx];
  const c2 = PALETTE_STOPS[idx + 1];

  const r = Math.round((c1[0] + (c2[0] - c1[0]) * frac) * lightFactor);
  const g = Math.round((c1[1] + (c2[1] - c1[1]) * frac) * lightFactor);
  const b = Math.round((c1[2] + (c2[2] - c1[2]) * frac) * lightFactor);

  return `rgb(${Math.min(255, r)}, ${Math.min(255, g)}, ${Math.min(255, b)})`;
}

/**
 * Amostra a superfície f(x, y) em uma grade uniforme normalizada para [-1, 1]^3.
 */
function sampleSurfaceMesh(preset, gridN) {
  const compiled = validateAndCompile(preset.exprAscii);
  if (!compiled.ok) return null;

  // Janela levemente centrada para realçar detalhes locais nas miniaturas e no hero
  const xMin = preset.previewBounds?.xMin ?? preset.xMin;
  const xMax = preset.previewBounds?.xMax ?? preset.xMax;
  const yMin = preset.previewBounds?.yMin ?? preset.yMin;
  const yMax = preset.previewBounds?.yMax ?? preset.yMax;

  const rawZ = [];
  const zVals = Array.from({ length: gridN }, () => new Array(gridN).fill(NaN));

  for (let j = 0; j < gridN; j++) {
    const y = yMin + ((yMax - yMin) * j) / (gridN - 1);
    for (let i = 0; i < gridN; i++) {
      const x = xMin + ((xMax - xMin) * i) / (gridN - 1);
      const v = compiled.fn(x, y);
      if (Number.isFinite(v)) {
        zVals[j][i] = v;
        rawZ.push(v);
      }
    }
  }

  if (rawZ.length < 4) return null;

  const sorted = [...rawZ].sort((a, b) => a - b);
  const zLow = sorted[Math.floor(sorted.length * 0.03)];
  const zHigh = sorted[Math.floor(sorted.length * 0.97)];
  const zSpan = Math.max(1e-5, zHigh - zLow);

  const vertices = Array.from({ length: gridN }, (_, j) => {
    const ny = (j / (gridN - 1)) * 2 - 1;
    return Array.from({ length: gridN }, (__, i) => {
      const nx = (i / (gridN - 1)) * 2 - 1;
      const raw = zVals[j][i];
      if (!Number.isFinite(raw)) return null;
      const clamped = Math.max(zLow, Math.min(zHigh, raw));
      const t = (clamped - zLow) / zSpan;
      const nz = t * 1.18 - 0.59;
      return { x: nx, y: ny, z: nz, t };
    });
  });

  return { gridN, vertices };
}

/**
 * Desenha a malha 3D projetada no contexto 2D com ordenação por profundidade.
 */
function drawMesh(ctx, width, height, mesh, theta, phi, isDark) {
  ctx.clearRect(0, 0, width, height);
  if (!mesh) return;

  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);

  const scale = Math.min(width, height) * 0.37;
  const cx = width * 0.5;
  const cy = height * 0.53;
  const camDist = 4.2;

  const { gridN, vertices } = mesh;
  const projected = Array.from({ length: gridN }, () => new Array(gridN).fill(null));

  for (let j = 0; j < gridN; j++) {
    for (let i = 0; i < gridN; i++) {
      const v = vertices[j][i];
      if (!v) continue;

      // Rotação em torno do eixo vertical (z) seguida de inclinação (phi)
      const xr = v.x * cosT - v.y * sinT;
      const yr = v.x * sinT + v.y * cosT;
      const yTilt = yr * cosP - v.z * sinP;
      const zTilt = yr * sinP + v.z * cosP;

      const persp = camDist / (camDist - yTilt * 0.65);
      projected[j][i] = {
        sx: cx + xr * scale * persp,
        sy: cy - zTilt * scale * persp,
        depth: yTilt,
        vx: xr,
        vy: yr,
        vz: v.z,
        t: v.t,
      };
    }
  }

  const quads = [];
  for (let j = 0; j < gridN - 1; j++) {
    for (let i = 0; i < gridN - 1; i++) {
      const p00 = projected[j][i];
      const p10 = projected[j][i + 1];
      const p11 = projected[j + 1][i + 1];
      const p01 = projected[j + 1][i];
      if (!p00 || !p10 || !p11 || !p01) continue;

      const depth = (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25;
      const avgT = (p00.t + p10.t + p11.t + p01.t) * 0.25;

      // Produto vetorial simples para iluminação direcional suave
      const ax = p10.vx - p00.vx;
      const ay = p10.vy - p00.vy;
      const az = p10.vz - p00.vz;
      const bx = p01.vx - p00.vx;
      const by = p01.vy - p00.vy;
      const bz = p01.vz - p00.vz;

      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const shade = Math.abs(nz / nLen) * 0.34 + 0.78;

      quads.push({ p00, p10, p11, p01, depth, avgT, shade });
    }
  }

  quads.sort((a, b) => a.depth - b.depth);

  ctx.lineWidth = 0.6;
  const strokeColor = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.36)';

  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.p00.sx, q.p00.sy);
    ctx.lineTo(q.p10.sx, q.p10.sy);
    ctx.lineTo(q.p11.sx, q.p11.sy);
    ctx.lineTo(q.p01.sx, q.p01.sy);
    ctx.closePath();

    ctx.fillStyle = lerpColor(q.avgT, isDark ? q.shade * 0.94 : q.shade);
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  }
}

function syncCanvasResolution(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width || canvas.width || 240));
  const h = Math.max(100, Math.round(rect.height || canvas.height || 140));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: w, height: h };
}

/**
 * Renderiza uma miniatura estática da superfície 3D de um preset.
 */
export function renderSurfaceThumbnail(canvas, preset, isDark = false) {
  if (!canvas || !preset) return;
  const mesh = sampleSurfaceMesh(preset, 19);
  const { ctx, width, height } = syncCanvasResolution(canvas);
  if (!ctx) return;
  drawMesh(ctx, width, height, mesh, 0.68, 0.56, isDark);
}

/**
 * Cria uma pré-visualização 3D animada com rotação lenta e interação por arraste.
 */
export function createRotatingSurfacePreview(canvas, preset, { isDark = false } = {}) {
  const mesh = sampleSurfaceMesh(preset, 26);
  let dark = isDark;
  let theta = 0.62;
  let phi = 0.52;
  let rafId = 0;
  let running = false;
  let lastTs = 0;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function renderFrame() {
    if (!canvas) return;
    const { ctx, width, height } = syncCanvasResolution(canvas);
    if (!ctx) return;
    drawMesh(ctx, width, height, mesh, theta, phi, dark);
  }

  function tick(ts) {
    if (!running) return;
    if (lastTs) {
      const dt = Math.min(0.06, (ts - lastTs) / 1000);
      if (!dragging && !reducedMotion) {
        theta += dt * 0.24;
      }
    }
    lastTs = ts;
    renderFrame();
    rafId = window.requestAnimationFrame(tick);
  }

  canvas?.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas?.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    theta += dx * 0.012;
    phi = Math.max(0.2, Math.min(1.25, phi + dy * 0.01));
    renderFrame();
  });

  const stopDrag = () => {
    dragging = false;
  };
  canvas?.addEventListener('pointerup', stopDrag);
  canvas?.addEventListener('pointercancel', stopDrag);

  return {
    start() {
      if (running) return;
      running = true;
      lastTs = 0;
      renderFrame();
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    },
    stop() {
      running = false;
      window.cancelAnimationFrame(rafId);
    },
    setDark(nextDark) {
      dark = Boolean(nextDark);
      renderFrame();
    },
    resize() {
      renderFrame();
    },
  };
}
