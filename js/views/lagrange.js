/**
 * View Multiplicadores de Lagrange:
 * resolve ∇f = λ∇g com g(x, y) = k (SymPy como método principal, fallback numérico
 * quando necessário), desenha a restrição sobre as curvas de nível 2D com os
 * vetores ∇f e ∇g nos pontos solução, e projeta a curva da restrição sobre a superfície 3D.
 */

import { isDarkTheme } from '../core/theme.js';
import { formatExactDecimal } from '../math/criticalAnalyzer.js';
import { solveLagrangeHybrid } from '../math/lagrangeSolver.js';
import { asciiToLatex, latexToAscii } from '../math/latexParser.js';
import { isSympyReady } from '../math/pyodideEngine.js';
import { getPlotlyTheme, resolveColorscale } from '../plot/colorscales.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml } from '../ui/katexRender.js';
import { LAGRANGE_PRESETS } from './presets.js';

const ROLE_TAG_CLASS = {
  max: 'tag-max',
  min: 'tag-min',
  stationary: 'tag-neutral',
};

export function createLagrangeView({ onExpandSidebar, onSympyProgress }) {
  const root = document.getElementById('lagrange-view');
  if (!root) {
    return { ensureMounted: () => {}, refreshTheme: () => {}, resizePlots: () => {} };
  }

  const initial = LAGRANGE_PRESETS[0];

  root.innerHTML = `
    <div class="analysis-container">
      <div class="analysis-header-row">
        <div class="analysis-header-left">
          <button id="lag-expand-sidebar" class="btn-icon analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <div>
            <h1 class="analysis-title">Multiplicadores de Lagrange</h1>
            <p class="analysis-subtitle">
              Otimização de f(x, y) sujeita à restrição g(x, y) = k pelo sistema ∇f = λ∇g, com visualização 2D, vetores gradiente e curva sobre a superfície 3D.
            </p>
          </div>
        </div>
      </div>

      <div class="analysis-presets-row" id="lag-presets-row" aria-label="Exemplos de Lagrange"></div>

      <div class="formula-bar-wrap">
        <div id="lag-inputs-row" class="lagrange-inputs-row">
          <div class="lagrange-pill">
            <span class="formula-prefix">f(x, y) =</span>
            <div class="formula-input-slot">
              <math-field id="lag-f-field" virtual-keyboard-mode="manual"></math-field>
              <input id="lag-f-ascii" class="lagrange-ascii-input" type="text" spellcheck="false" autocomplete="off" placeholder="Ex.: x + 2*y" aria-label="Função objetivo f(x, y)" />
            </div>
          </div>

          <div class="lagrange-pill">
            <span class="formula-prefix">g(x, y) =</span>
            <div class="formula-input-slot">
              <math-field id="lag-g-field" virtual-keyboard-mode="manual"></math-field>
              <input id="lag-g-ascii" class="lagrange-ascii-input" type="text" spellcheck="false" autocomplete="off" placeholder="Ex.: x^2 + y^2" aria-label="Função de restrição g(x, y)" />
            </div>
            <div class="lagrange-k-wrap">
              <span class="formula-prefix" style="font-size:1rem;">=</span>
              <input id="lag-k-input" class="lagrange-k-input" type="text" value="${initial.kAscii}" aria-label="Constante k" />
            </div>
          </div>

          <button id="lag-btn-toggle-ascii" class="btn-icon" type="button" data-tooltip="Alternar entrada LaTeX / texto" aria-label="Alternar modo de entrada">
            <i data-lucide="code-2"></i>
          </button>

          <button id="lag-btn-run" class="btn-primary btn-plot" type="button">
            <i data-lucide="play"></i>
            <span>Resolver</span>
          </button>

          <button id="lag-btn-settings" class="btn-secondary btn-settings" type="button" aria-expanded="false">
            <i data-lucide="sliders-horizontal"></i>
            <span>Ajustes</span>
          </button>
        </div>

        <div id="lag-settings-popover" class="popover-panel popover-settings" hidden>
          <div class="settings-block">
            <div class="settings-row-head">
              <span class="popover-title">Domínio</span>
              <div class="math-chips">
                <button class="chip-btn" type="button" data-lag-range="2.5">±2.5</button>
                <button class="chip-btn" type="button" data-lag-range="4">±4</button>
                <button class="chip-btn" type="button" data-lag-range="6">±6</button>
              </div>
            </div>
            <div class="settings-domain-grid">
              <label class="domain-pair">
                <span class="domain-label">x ∈</span>
                <input id="lag-xmin" class="num-input" type="number" step="0.5" value="${initial.xMin}" />
                <span>a</span>
                <input id="lag-xmax" class="num-input" type="number" step="0.5" value="${initial.xMax}" />
              </label>
              <label class="domain-pair">
                <span class="domain-label">y ∈</span>
                <input id="lag-ymin" class="num-input" type="number" step="0.5" value="${initial.yMin}" />
                <span>a</span>
                <input id="lag-ymax" class="num-input" type="number" step="0.5" value="${initial.yMax}" />
              </label>
            </div>
          </div>

          <div class="settings-divider"></div>

          <div class="settings-block">
            <div class="settings-row-head">
              <span class="popover-title">Curvas de nível</span>
              <span id="lag-contours-val" class="range-value">16</span>
            </div>
            <input id="lag-contours" class="settings-slider" type="range" min="6" max="36" step="1" value="16" />
          </div>

          <div class="settings-divider"></div>

          <label class="settings-field">
            <span class="popover-title">Escala de cores</span>
            <select id="lag-colorscale" class="select-input">
              <option value="pastel">Pastel</option>
              <option value="indigoTeal">Índigo-Teal</option>
              <option value="Viridis">Viridis</option>
              <option value="Cividis">Cividis</option>
              <option value="RdBu">Divergente</option>
            </select>
          </label>
        </div>

        <div id="lag-error" class="formula-error" role="alert">
          <i data-lucide="alert-circle" style="width:15px;height:15px;flex-shrink:0;"></i>
          <span id="lag-error-text"></span>
        </div>
      </div>

      <div class="lagrange-plots-split">
        <div class="plot-card">
          <div class="plot-card-header">
            <div class="plot-card-title-wrap">
              <span class="plot-card-title">Restrição g(x, y) = k e Curvas de Nível</span>
            </div>
            <div class="plot-card-actions">
              <button id="lag-toggle-vectors" class="mini-switch active" type="button" aria-pressed="true" data-tooltip="Exibir vetores ∇f e ∇g nos pontos solução">
                <span class="mini-switch-track"><span class="mini-switch-thumb"></span></span>
                <span>Vetores ∇f, ∇g</span>
              </button>
            </div>
          </div>
          <div id="lag-plot-2d" class="plot-canvas"></div>
        </div>

        <div class="plot-card">
          <div class="plot-card-header">
            <div class="plot-card-title-wrap">
              <span class="plot-card-title">Superfície 3D com Curva da Restrição</span>
            </div>
          </div>
          <div id="lag-plot-3d" class="plot-canvas"></div>
        </div>
      </div>

      <div id="lag-results"></div>
    </div>
  `;

  const presetsRow = document.getElementById('lag-presets-row');
  for (const p of LAGRANGE_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = p.title;
    btn.addEventListener('click', () => loadPreset(p));
    presetsRow?.appendChild(btn);
  }

  refreshIcons(root);

  const inputsRow = document.getElementById('lag-inputs-row');
  const fField = document.getElementById('lag-f-field');
  const gField = document.getElementById('lag-g-field');
  const fAsciiEl = document.getElementById('lag-f-ascii');
  const gAsciiEl = document.getElementById('lag-g-ascii');
  const kInputEl = document.getElementById('lag-k-input');
  const btnSettings = document.getElementById('lag-btn-settings');
  const settingsPopover = document.getElementById('lag-settings-popover');
  const errorBox = document.getElementById('lag-error');
  const errorText = document.getElementById('lag-error-text');
  const resultsEl = document.getElementById('lag-results');
  const plot2dEl = document.getElementById('lag-plot-2d');
  const plot3dEl = document.getElementById('lag-plot-3d');
  const btnVectors = document.getElementById('lag-toggle-vectors');

  const xMinEl = document.getElementById('lag-xmin');
  const xMaxEl = document.getElementById('lag-xmax');
  const yMinEl = document.getElementById('lag-ymin');
  const yMaxEl = document.getElementById('lag-ymax');
  const contoursEl = document.getElementById('lag-contours');
  const contoursValEl = document.getElementById('lag-contours-val');
  const colorSelectEl = document.getElementById('lag-colorscale');

  let asciiMode = false;
  let showVectors = true;
  let selectedId = null;
  let lastSolved = null;
  let lastBounds = null;
  let hasMounted = false;
  let runSeq = 0;

  if (fField) fField.value = initial.fLatex;
  if (gField) gField.value = initial.gLatex;
  if (fAsciiEl) fAsciiEl.value = initial.fAscii;
  if (gAsciiEl) gAsciiEl.value = initial.gAscii;

  function showError(msg) {
    if (!errorBox || !errorText) return;
    if (!msg) {
      errorBox.classList.remove('visible');
      errorText.textContent = '';
      return;
    }
    errorText.textContent = msg;
    errorBox.classList.add('visible');
  }

  function readBounds() {
    const xMin = Number(xMinEl?.value ?? -3);
    const xMax = Number(xMaxEl?.value ?? 3);
    const yMin = Number(yMinEl?.value ?? -3);
    const yMax = Number(yMaxEl?.value ?? 3);
    if (![xMin, xMax, yMin, yMax].every(Number.isFinite) || xMin >= xMax || yMin >= yMax) {
      return { ok: false, error: 'Informe um domínio válido (mínimo menor que o máximo).' };
    }
    return { ok: true, xMin, xMax, yMin, yMax };
  }

  function buildVectorTrace(solutions, vecType, bounds, color, label) {
    const span = Math.min(bounds.xMax - bounds.xMin, bounds.yMax - bounds.yMin);
    const arrowLen = span * 0.14;
    const xs = [];
    const ys = [];

    for (const s of solutions) {
      if (s.inBounds === false) continue;
      const vx = vecType === 'f' ? s.fxVal : s.gxVal;
      const vy = vecType === 'f' ? s.fyVal : s.gyVal;
      const norm = Math.hypot(vx, vy);
      if (!Number.isFinite(norm) || norm < 1e-8) continue;

      const ux = vx / norm;
      const uy = vy / norm;
      const x2 = s.x + ux * arrowLen;
      const y2 = s.y + uy * arrowLen;
      const head = arrowLen * 0.25;
      const ang = Math.atan2(uy, ux);

      xs.push(s.x, x2, null, x2, x2 + head * Math.cos(ang + 2.55), null, x2, x2 + head * Math.cos(ang - 2.55), null);
      ys.push(s.y, y2, null, y2, y2 + head * Math.sin(ang + 2.55), null, y2, y2 + head * Math.sin(ang - 2.55), null);
    }

    if (!xs.length) return null;
    return {
      type: 'scatter',
      mode: 'lines',
      name: label,
      x: xs,
      y: ys,
      line: { color, width: 2.5 },
      hoverinfo: 'skip',
    };
  }

  function renderLagrangePlots(res, bounds) {
    if (!window.Plotly || !plot2dEl || !plot3dEl) return;

    const dark = isDarkTheme();
    const theme = getPlotlyTheme(dark);
    const scaleKey = colorSelectEl?.value || 'pastel';
    const scale = resolveColorscale(scaleKey);
    const nContours = Number(contoursEl?.value || 16);

    const n = 50;
    const xs = [];
    const ys = [];
    for (let i = 0; i < n; i++) {
      xs.push(bounds.xMin + ((bounds.xMax - bounds.xMin) * i) / (n - 1));
      ys.push(bounds.yMin + ((bounds.yMax - bounds.yMin) * i) / (n - 1));
    }

    let zMin = Infinity;
    let zMax = -Infinity;
    const zGrid = Array.from({ length: n }, (_, j) =>
      Array.from({ length: n }, (__, i) => {
        const v = res.fAnalysis.fFn(xs[i], ys[j]);
        if (Number.isFinite(v)) {
          if (v < zMin) zMin = v;
          if (v > zMax) zMax = v;
          return v;
        }
        return null;
      })
    );
    if (!Number.isFinite(zMin) || !Number.isFinite(zMax)) {
      zMin = 0;
      zMax = 1;
    }

    // Curva da restrição em 3D (x, y, f(x, y))
    const curveZ = res.curve.segX.map((cx, idx) => {
      const cy = res.curve.segY[idx];
      if (cx === null || cy === null) return null;
      const v = res.fAnalysis.fFn(cx, cy);
      return Number.isFinite(v) ? v : null;
    });

    const traces2D = [
      {
        type: 'contour',
        x: xs,
        y: ys,
        z: zGrid,
        colorscale: scale,
        reversescale: scaleKey === 'RdBu',
        zmin: zMin,
        zmax: zMax,
        showscale: true,
        ncontours: nContours,
        contours: {
          coloring: 'heatmap',
          showlabels: true,
          labelfont: { size: 9.5, color: theme.textColor, family: 'JetBrains Mono, monospace' },
        },
        line: { color: theme.contourLineColor, width: 0.9 },
        colorbar: {
          thickness: 10,
          len: 0.84,
          xpad: 8,
          outlinewidth: 0,
          tickfont: { color: theme.mutedText, size: 10, family: 'JetBrains Mono, monospace' },
        },
        hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<br>f: %{z:.4f}<extra></extra>',
        showlegend: false,
      },
      {
        type: 'scatter',
        mode: 'lines',
        name: 'g(x,y) = k',
        x: res.curve.segX,
        y: res.curve.segY,
        line: { color: dark ? '#F2EFEA' : '#1F2330', width: 2.6 },
        hoverinfo: 'skip',
      },
    ];

    if (showVectors && res.solutions.length) {
      const vf = buildVectorTrace(res.solutions, 'f', bounds, '#F89A7B', '∇f');
      const vg = buildVectorTrace(res.solutions, 'g', bounds, '#68B7D6', '∇g');
      if (vf) traces2D.push(vf);
      if (vg) traces2D.push(vg);
    }

    const traces3D = [
      {
        type: 'surface',
        x: xs,
        y: ys,
        z: zGrid,
        colorscale: scale,
        reversescale: scaleKey === 'RdBu',
        cmin: zMin,
        cmax: zMax,
        showscale: false,
        opacity: 0.84,
        hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<br>f: %{z:.4f}<extra></extra>',
      },
      {
        type: 'scatter3d',
        mode: 'lines',
        name: 'g(x,y) = k',
        x: res.curve.segX,
        y: res.curve.segY,
        z: curveZ,
        line: { color: dark ? '#F2EFEA' : '#1F2330', width: 5 },
        hoverinfo: 'skip',
      },
    ];

    const visibleSols = res.solutions.filter((s) => s.inBounds !== false);
    if (visibleSols.length) {
      const colorForRole = (r) => (r === 'max' ? '#F89A7B' : r === 'min' ? '#68B7D6' : '#D694C8');
      traces2D.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Soluções',
        x: visibleSols.map((s) => s.x),
        y: visibleSols.map((s) => s.y),
        marker: {
          size: visibleSols.map((s) => (s.id === selectedId ? 14 : 10)),
          color: visibleSols.map((s) => colorForRole(s.role)),
          line: { color: theme.markerOutline, width: 2 },
        },
        text: visibleSols.map((s) => `${s.roleLabel}<br>λ = ${s.lam.toFixed(3)}<br>f = ${s.z.toFixed(4)}`),
        hovertemplate: '%{text}<br>(%{x:.3f}, %{y:.3f})<extra></extra>',
      });

      traces3D.push({
        type: 'scatter3d',
        mode: 'markers',
        name: 'Soluções',
        x: visibleSols.map((s) => s.x),
        y: visibleSols.map((s) => s.y),
        z: visibleSols.map((s) => s.z),
        marker: {
          size: visibleSols.map((s) => (s.id === selectedId ? 9 : 6.5)),
          color: visibleSols.map((s) => colorForRole(s.role)),
          line: { color: theme.markerOutline, width: 1.5 },
        },
        text: visibleSols.map((s) => `${s.roleLabel}<br>λ = ${s.lam.toFixed(3)}<br>f = ${s.z.toFixed(4)}`),
        hovertemplate: '%{text}<br>x: %{x:.3f}, y: %{y:.3f}<br>f: %{z:.4f}<extra></extra>',
      });
    }

    const layout2D = {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 44, r: 10, t: 24, b: 36 },
      font: { family: 'Inter, sans-serif', color: theme.textColor, size: 11 },
      legend: { orientation: 'h', x: 0, y: 1.09, bgcolor: 'rgba(0,0,0,0)', font: { size: 10.5 } },
      xaxis: {
        title: { text: 'x', standoff: 6 },
        automargin: true,
        range: [bounds.xMin, bounds.xMax],
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
      yaxis: {
        title: { text: 'y', standoff: 6 },
        automargin: true,
        range: [bounds.yMin, bounds.yMax],
        scaleanchor: 'x',
        scaleratio: 1,
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
    };

    const layout3D = {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 0, r: 0, t: 4, b: 0 },
      font: { family: 'Inter, sans-serif', color: theme.textColor, size: 11 },
      legend: { orientation: 'h', x: 0.02, y: 0.99, bgcolor: 'rgba(0,0,0,0)', font: { size: 10.5 } },
      scene: {
        bgcolor: theme.plotBg,
        xaxis: { title: 'x', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
        yaxis: { title: 'y', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
        zaxis: { title: 'f(x, y)', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      },
    };

    const config = {
      responsive: true,
      displaylogo: false,
      scrollZoom: true,
      modeBarButtonsToRemove: ['lasso2d', 'select2d'],
    };

    window.Plotly.react(plot2dEl, traces2D, layout2D, config);
    window.Plotly.react(plot3dEl, traces3D, layout3D, config);
  }

  function renderLagrangeSteps(res, bounds) {
    if (!resultsEl) return;

    const tex = res.sympyLatex;
    const fTex = tex?.fLatex || res.fAnalysis.exprLatex;
    const gTex = tex?.gLatex || res.gAnalysis.exprLatex;
    const kTex = tex?.kLatex || res.kAscii;
    const fxTex = tex?.fxLatex || res.fAnalysis.fx.latex;
    const fyTex = tex?.fyLatex || res.fAnalysis.fy.latex;
    const gxTex = tex?.gxLatex || res.gAnalysis.fx.latex;
    const gyTex = tex?.gyLatex || res.gAnalysis.fy.latex;

    const methodBadge = res.isApproximate
      ? '<span class="method-badge approx">Resultado aproximado (método numérico)</span>'
      : '<span class="method-badge exact">Solução algébrica exata (SymPy)</span>';

    const warningsHtml = res.warnings.length
      ? `
        <div class="warnings-stack">
          ${res.warnings.map((w) => `
            <div class="notice-banner">
              <i data-lucide="alert-triangle"></i>
              <span>${w}</span>
            </div>
          `).join('')}
        </div>
      `
      : '';

    const sols = res.solutions || [];
    const solsCardsHtml = sols.length
      ? `
        <div class="eval-cards-grid">
          ${sols.map((s, idx) => {
            const xFmt = formatExactDecimal(s.xLatex, s.x);
            const yFmt = formatExactDecimal(s.yLatex, s.y);
            const lFmt = formatExactDecimal(s.lamLatex, s.lam);
            const fFmt = formatExactDecimal(s.zLatex, s.z);
            const selClass = s.id === selectedId ? ' selected' : '';
            const outTag = s.inBounds === false ? '<span class="tag tag-neutral">Fora da janela</span>' : '';
            const approxTag = s.isExact ? '' : '<span class="tag tag-neutral">Aproximado</span>';

            return `
              <button type="button" class="eval-card type-${s.role}${selClass}" data-lag-sol="${s.id}" style="text-align:left;">
                <div class="eval-card-head">
                  <strong>S${idx + 1}: ${katexHtml(`(${xFmt.displayLatex},\\; ${yFmt.displayLatex})`)}</strong>
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <span class="tag ${ROLE_TAG_CLASS[s.role] || 'tag-neutral'}">${s.roleLabel}</span>
                    ${approxTag}${outTag}
                  </div>
                </div>
                <div class="eval-card-body">
                  <div>${katexHtml(`\\lambda = ${lFmt.displayLatex}`)}</div>
                  <div>${katexHtml(`f(x, y) = ${fFmt.displayLatex}`)}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      `
      : '<p class="step-note">Nenhuma solução isolada encontrada para o sistema de Lagrange.</p>';

    const degHtml = res.degeneratePoints?.length
      ? `
        <div class="notice-banner info">
          <i data-lucide="info"></i>
          <span>Pontos sobre g(x, y) = k com ∇g = (0, 0): ${res.degeneratePoints.map((d) => `(${d.x.toFixed(3)}, ${d.y.toFixed(3)})`).join(', ')}.</span>
        </div>
      `
      : '';

    const famHtml = res.parametricFamilies?.length
      ? `<div class="step-math">${res.parametricFamilies.map((f) => katexHtml(f, true)).join('')}</div>`
      : '';

    resultsEl.innerHTML = `
      <div class="method-row">
        ${methodBadge}
        <span style="font-size:12px; color:var(--text-muted);">
          Clique em um cartão de solução para destacá-lo nos gráficos.
        </span>
      </div>

      ${warningsHtml}
      ${degHtml}

      <div class="steps-timeline">
        <div class="step-block">
          <div class="step-num">1</div>
          <div class="step-content">
            <h2 class="step-title">Gradientes de f e da restrição g</h2>
            <div class="step-math-grid">
              <div class="step-math">${katexHtml(`\\nabla f(x,y) = \\left(${fxTex},\\; ${fyTex}\\right)`, true)}</div>
              <div class="step-math">${katexHtml(`\\nabla g(x,y) = \\left(${gxTex},\\; ${gyTex}\\right)`, true)}</div>
            </div>
          </div>
        </div>

        <div class="step-block">
          <div class="step-num">2</div>
          <div class="step-content">
            <h2 class="step-title">Sistema de Multiplicadores de Lagrange (∇f = λ∇g e g = k)</h2>
            <div class="step-math">${katexHtml(`f(x,y) = ${fTex} \\quad \\text{sujeito a} \\quad ${gTex} = ${kTex}`, true)}</div>
            <div class="step-math">${katexHtml(`\\begin{cases} ${fxTex} = \\lambda\\left(${gxTex}\\right) \\\\ ${fyTex} = \\lambda\\left(${gyTex}\\right) \\\\ ${gTex} = ${kTex} \\end{cases}`, true)}</div>
            ${famHtml}
          </div>
        </div>

        <div class="step-block">
          <div class="step-num">3</div>
          <div class="step-content">
            <h2 class="step-title">Soluções e valores de f(x, y)</h2>
            ${solsCardsHtml}
          </div>
        </div>
      </div>
    `;

    refreshIcons(resultsEl);

    resultsEl.querySelectorAll('[data-lag-sol]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-lag-sol');
        selectedId = selectedId === id ? null : id;
        renderLagrangeSteps(res, bounds);
        renderLagrangePlots(res, bounds);
      });
    });
  }

  async function runLagrange(fromInputs = true) {
    const bounds = readBounds();
    if (!bounds.ok) {
      showError(bounds.error);
      return;
    }

    const fRaw = fromInputs
      ? (asciiMode ? fAsciiEl?.value : latexToAscii(fField?.value || ''))
      : (fAsciiEl?.value || initial.fAscii);
    const gRaw = fromInputs
      ? (asciiMode ? gAsciiEl?.value : latexToAscii(gField?.value || ''))
      : (gAsciiEl?.value || initial.gAscii);
    const kRaw = kInputEl?.value ?? initial.kAscii;

    showError('');
    hasMounted = true;
    const seq = ++runSeq;

    if (!isSympyReady() && resultsEl) {
      resultsEl.innerHTML = `
        <div class="method-row">
          <span class="method-badge loading">Carregando SymPy para resolver ∇f = λ∇g…</span>
          <span id="lag-sympy-progress" class="mono" style="font-size:12px; color:var(--text-muted);"></span>
        </div>
      `;
    }

    const res = await solveLagrangeHybrid(fRaw, gRaw, kRaw, bounds, {
      loadSympy: true,
      onProgress: (pct, msg) => {
        onSympyProgress?.(pct, msg);
        const inline = document.getElementById('lag-sympy-progress');
        if (inline) inline.textContent = `${msg} (${pct}%)`;
      },
    });

    if (seq !== runSeq) return;
    if (!res.ok) {
      showError(res.error);
      return;
    }

    lastSolved = res;
    lastBounds = bounds;
    selectedId = null;

    renderLagrangePlots(res, bounds);
    renderLagrangeSteps(res, bounds);
  }

  function loadPreset(p) {
    if (fField) fField.value = p.fLatex;
    if (gField) gField.value = p.gLatex;
    if (fAsciiEl) fAsciiEl.value = p.fAscii;
    if (gAsciiEl) gAsciiEl.value = p.gAscii;
    if (kInputEl) kInputEl.value = p.kAscii;
    if (xMinEl) xMinEl.value = p.xMin;
    if (xMaxEl) xMaxEl.value = p.xMax;
    if (yMinEl) yMinEl.value = p.yMin;
    if (yMaxEl) yMaxEl.value = p.yMax;
    runLagrange(false);
  }

  btnSettings?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = settingsPopover.hidden;
    settingsPopover.hidden = !open;
    btnSettings.classList.toggle('active', open);
    btnSettings.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#lag-settings-popover') && !e.target.closest('#lag-btn-settings')) {
      if (settingsPopover) settingsPopover.hidden = true;
      btnSettings?.classList.remove('active');
      btnSettings?.setAttribute('aria-expanded', 'false');
    }
  });

  document.getElementById('lag-btn-toggle-ascii')?.addEventListener('click', (e) => {
    asciiMode = !asciiMode;
    inputsRow?.classList.toggle('ascii-mode', asciiMode);
    e.currentTarget.classList.toggle('active', asciiMode);
    if (asciiMode) {
      if (fAsciiEl && fField) fAsciiEl.value = latexToAscii(fField.value);
      if (gAsciiEl && gField) gAsciiEl.value = latexToAscii(gField.value);
      fAsciiEl?.focus();
    } else {
      if (fField && fAsciiEl) fField.value = asciiToLatex(latexToAscii(fAsciiEl.value));
      if (gField && gAsciiEl) gField.value = asciiToLatex(latexToAscii(gAsciiEl.value));
      fField?.focus();
    }
  });

  btnVectors?.addEventListener('click', () => {
    showVectors = !showVectors;
    btnVectors.classList.toggle('active', showVectors);
    btnVectors.setAttribute('aria-pressed', String(showVectors));
    if (lastSolved && lastBounds) renderLagrangePlots(lastSolved, lastBounds);
  });

  contoursEl?.addEventListener('input', () => {
    if (contoursValEl) contoursValEl.textContent = contoursEl.value;
  });
  contoursEl?.addEventListener('change', () => {
    if (lastSolved && lastBounds) renderLagrangePlots(lastSolved, lastBounds);
  });
  colorSelectEl?.addEventListener('change', () => {
    if (lastSolved && lastBounds) renderLagrangePlots(lastSolved, lastBounds);
  });

  root.querySelectorAll('[data-lag-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.getAttribute('data-lag-range'));
      if (xMinEl) xMinEl.value = -r;
      if (xMaxEl) xMaxEl.value = r;
      if (yMinEl) yMinEl.value = -r;
      if (yMaxEl) yMaxEl.value = r;
      runLagrange(true);
    });
  });

  document.getElementById('lag-btn-run')?.addEventListener('click', () => runLagrange(true));
  document.getElementById('lag-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  [fField, gField].forEach((mf) => {
    mf?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        runLagrange(true);
      }
    });
  });
  [fAsciiEl, gAsciiEl, kInputEl].forEach((inp) => {
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runLagrange(true);
      }
    });
  });

  function resizePlots() {
    if (!window.Plotly) return;
    if (plot2dEl && plot2dEl.data) window.Plotly.Plots.resize(plot2dEl);
    if (plot3dEl && plot3dEl.data) window.Plotly.Plots.resize(plot3dEl);
  }

  return {
    ensureMounted() {
      window.requestAnimationFrame(() => {
        if (!hasMounted) {
          runLagrange(false);
        } else {
          resizePlots();
        }
      });
    },
    refreshTheme() {
      if (lastSolved && lastBounds) {
        renderLagrangePlots(lastSolved, lastBounds);
      }
    },
    resizePlots,
  };
}
