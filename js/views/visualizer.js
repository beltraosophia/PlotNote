/**
 * Controlador principal do Visualizador: sincronização MathLive/ASCII,
 * validação de domínio, geração de malhas 2D/3D, renderização Plotly
 * (superfície 3D, curvas de nível 2D, campo de gradientes ∇f e pontos críticos).
 */

import { createItem, listFolders } from '../core/db.js';
import { exportPlotImage } from '../core/exporter.js';
import { analyzeCriticalPointsHybrid } from '../math/criticalAnalyzer.js';
import { findCriticalPoints } from '../math/criticalFinder.js';
import { asciiToLatex, latexToAscii } from '../math/latexParser.js';
import { analyzeFunction } from '../math/nerdamerEngine.js';
import { isSympyReady } from '../math/pyodideEngine.js';
import { getActiveTab, getActiveView, subscribeState, updateActiveTab } from '../core/state.js';
import { isDarkTheme } from '../core/theme.js';
import { getCriticalColor, getPlotlyTheme, resolveColorscale } from '../plot/colorscales.js';
import { renderInfoPanel } from '../ui/infoPanel.js';
import { showToast } from '../ui/toast.js';

const DEFAULT_CAMERA = { eye: { x: 1.48, y: -1.52, z: 1.05 } };

export function createVisualizer({ onSympyProgress, onOpenStepByStep }) {
  const formulaCard = document.getElementById('formula-card');
  const mathField = document.getElementById('formula-field');
  const asciiInput = document.getElementById('ascii-formula-input');
  const asciiBadge = document.getElementById('ascii-preview-badge');
  const errorBox = document.getElementById('formula-error');
  const errorText = document.getElementById('formula-error-text');

  const btnMathPopover = document.getElementById('btn-toggle-math-popover');
  const mathPopover = document.getElementById('math-keyboard-popover');
  const btnSettingsPopover = document.getElementById('btn-toggle-settings');
  const settingsPopover = document.getElementById('plot-settings-popover');

  const xMinInput = document.getElementById('input-xmin');
  const xMaxInput = document.getElementById('input-xmax');
  const yMinInput = document.getElementById('input-ymin');
  const yMaxInput = document.getElementById('input-ymax');
  const contoursInput = document.getElementById('input-contours');
  const contoursVal = document.getElementById('contours-val');
  const colorSelect = document.getElementById('select-colorscale');
  const resSelect = document.getElementById('select-resolution');

  const criticalSwitches = document.querySelectorAll('[data-toggle-critical]');
  const btnGradient = document.getElementById('toggle-gradient');
  const btnProj3d = document.getElementById('toggle-proj3d');
  const plotsSplit = document.getElementById('plots-split');
  const plot3dEl = document.getElementById('plot-3d');
  const plot2dEl = document.getElementById('plot-2d');
  const plot3dBadge = document.getElementById('plot-3d-badge');

  let syncingInputs = false;
  let asciiMode = false;
  let virtualKeyboardVisible = false;
  let cameraRevision = 1;
  let lastPlotted3DTabId = null;
  let solveSeq = 0;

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

  function syncSwitchesUI(tab) {
    criticalSwitches.forEach((sw) => {
      sw.classList.toggle('active', tab.showCritical);
      sw.setAttribute('aria-pressed', String(tab.showCritical));
    });
    if (btnGradient) {
      btnGradient.classList.toggle('active', tab.showGradient);
      btnGradient.setAttribute('aria-pressed', String(tab.showGradient));
    }
    if (btnProj3d) {
      btnProj3d.classList.toggle('active', tab.showProjection3D);
      btnProj3d.setAttribute('aria-pressed', String(tab.showProjection3D));
    }
  }

  function syncControlsFromTab(tab) {
    if (!tab) return;
    syncingInputs = true;

    if (mathField) {
      const targetLatex = tab.exprLatex || asciiToLatex(tab.exprAscii);
      if (mathField.value !== targetLatex) mathField.value = targetLatex;
    }
    if (asciiInput) asciiInput.value = tab.exprAscii;
    if (asciiBadge) asciiBadge.textContent = tab.exprAscii;

    if (xMinInput) xMinInput.value = tab.xMin;
    if (xMaxInput) xMaxInput.value = tab.xMax;
    if (yMinInput) yMinInput.value = tab.yMin;
    if (yMaxInput) yMaxInput.value = tab.yMax;
    if (contoursInput) contoursInput.value = tab.contourCount;
    if (contoursVal) contoursVal.textContent = String(tab.contourCount);
    if (colorSelect) colorSelect.value = tab.colorscale;
    if (resSelect) resSelect.value = String(tab.resolution);

    syncSwitchesUI(tab);
    setViewModeUI(tab.viewMode);
    syncingInputs = false;
  }

  function setViewModeUI(mode) {
    if (plotsSplit) plotsSplit.setAttribute('data-mode', mode);
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view-mode') === mode);
    });
  }

  function readAndValidateBounds(tab) {
    const xMin = Number(xMinInput?.value ?? tab.xMin);
    const xMax = Number(xMaxInput?.value ?? tab.xMax);
    const yMin = Number(yMinInput?.value ?? tab.yMin);
    const yMax = Number(yMaxInput?.value ?? tab.yMax);

    if (![xMin, xMax, yMin, yMax].every(Number.isFinite)) {
      return { ok: false, error: 'Os limites do domínio devem ser números válidos.' };
    }
    if (xMin >= xMax || yMin >= yMax) {
      return { ok: false, error: 'O limite mínimo deve ser estritamente menor que o máximo em x e y.' };
    }
    if (xMax - xMin > 100 || yMax - yMin > 100) {
      return { ok: false, error: 'Use um intervalo de domínio de até 100 unidades por eixo.' };
    }
    return { ok: true, xMin, xMax, yMin, yMax };
  }

  function buildGrid(fFn, bounds, n) {
    const xs = [];
    const ys = [];
    for (let i = 0; i < n; i++) {
      xs.push(bounds.xMin + ((bounds.xMax - bounds.xMin) * i) / (n - 1));
      ys.push(bounds.yMin + ((bounds.yMax - bounds.yMin) * i) / (n - 1));
    }

    const rawValues = [];
    const zGrid = [];
    for (let j = 0; j < n; j++) {
      const row = [];
      for (let i = 0; i < n; i++) {
        const val = fFn(xs[i], ys[j]);
        if (Number.isFinite(val)) {
          row.push(val);
          rawValues.push(val);
        } else {
          row.push(null);
        }
      }
      zGrid.push(row);
    }

    if (rawValues.length === 0) {
      return { validCount: 0, xs, ys, zGrid, z3D: zGrid, clamped: false };
    }

    // Recorte suave de assíntotas extremas apenas para a malha 3D
    const sorted = [...rawValues].sort((a, b) => a - b);
    const q02 = sorted[Math.floor(sorted.length * 0.015)];
    const q98 = sorted[Math.floor(sorted.length * 0.985)];
    const absMax = Math.max(Math.abs(sorted[0]), Math.abs(sorted[sorted.length - 1]));
    const iqrSpan = Math.max(1e-6, q98 - q02);

    let clamped = false;
    let z3D = zGrid;

    if (absMax > 500 && absMax > iqrSpan * 15) {
      const lowCap = q02 - iqrSpan * 0.6;
      const highCap = q98 + iqrSpan * 0.6;
      z3D = zGrid.map((row) =>
        row.map((v) => {
          if (v === null) return null;
          if (v < lowCap || v > highCap) {
            clamped = true;
            return null;
          }
          return v;
        })
      );
    }

    return { validCount: rawValues.length, xs, ys, zGrid, z3D, clamped };
  }

  function buildGradientTraces(tab, theme) {
    if (!tab.showGradient || !tab.analysis?.ok) return [];
    const fx = tab.analysis.fx.fn;
    const fy = tab.analysis.fy.fn;
    const n = 11;
    const dxStep = (tab.xMax - tab.xMin) / (n - 1);
    const dyStep = (tab.yMax - tab.yMin) / (n - 1);
    const baseLen = Math.min(dxStep, dyStep) * 0.42;

    const lineX = [];
    const lineY = [];

    for (let i = 0; i < n; i++) {
      const x = tab.xMin + dxStep * (i + 0.05) * 0.9;
      for (let j = 0; j < n; j++) {
        const y = tab.yMin + dyStep * (j + 0.05) * 0.9;
        const z = tab.analysis.fFn(x, y);
        if (!Number.isFinite(z)) continue;
        const gx = fx(x, y);
        const gy = fy(x, y);
        if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
        const norm = Math.hypot(gx, gy);
        if (norm < 1e-6) continue;

        const len = baseLen * Math.min(1, Math.log1p(norm) / Math.log1p(8) + 0.22);
        const ux = gx / norm;
        const uy = gy / norm;
        const x2 = x + ux * len;
        const y2 = y + uy * len;

        // Haste da seta
        lineX.push(x, x2, null);
        lineY.push(y, y2, null);

        // Pontas da seta
        const head = len * 0.28;
        const angle = Math.atan2(uy, ux);
        const a1 = angle + Math.PI * 0.8;
        const a2 = angle - Math.PI * 0.8;
        lineX.push(x2, x2 + head * Math.cos(a1), null, x2, x2 + head * Math.cos(a2), null);
        lineY.push(y2, y2 + head * Math.sin(a1), null, y2, y2 + head * Math.sin(a2), null);
      }
    }

    const traces = [
      {
        type: 'scatter',
        mode: 'lines',
        name: 'Campo ∇f',
        x: lineX,
        y: lineY,
        line: { color: theme.gradientColor, width: 1.3 },
        hoverinfo: 'skip',
        showlegend: false,
      },
    ];

    // Seta destacada para o ponto inspecionado pelo usuário
    if (tab.inspectedPoint && tab.inspectedPoint.norm > 1e-7) {
      const p = tab.inspectedPoint;
      const len = Math.min(tab.xMax - tab.xMin, tab.yMax - tab.yMin) * 0.14;
      const ux = p.gx / p.norm;
      const uy = p.gy / p.norm;
      const x2 = p.x + ux * len;
      const y2 = p.y + uy * len;
      const head = len * 0.25;
      const ang = Math.atan2(uy, ux);

      const inspColor = theme.inspectedColor || '#F89A7B';
      traces.push({
        type: 'scatter',
        mode: 'lines+markers',
        name: '∇f inspecionado',
        x: [p.x, x2, null, x2, x2 + head * Math.cos(ang + 2.55), null, x2, x2 + head * Math.cos(ang - 2.55)],
        y: [p.y, y2, null, y2, y2 + head * Math.sin(ang + 2.55), null, y2, y2 + head * Math.sin(ang - 2.55)],
        line: { color: inspColor, width: 2.6 },
        marker: { size: [7, 0, 0, 0, 0, 0, 0, 0], color: inspColor },
        hovertemplate: `∇f(${p.x.toFixed(2)}, ${p.y.toFixed(2)}) = (${p.gx.toFixed(3)}, ${p.gy.toFixed(3)})<extra></extra>`,
        showlegend: false,
      });
    }

    return traces;
  }

  function computeZRange(matrix) {
    let min = Infinity;
    let max = -Infinity;
    for (const row of matrix) {
      for (const v of row) {
        if (v !== null && Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
    if (Math.abs(max - min) < 1e-9) return [min - 0.5, max + 0.5];
    return [min, max];
  }

  function renderPlots(tab, grid, resetCamera = false) {
    if (!window.Plotly || !plot3dEl || !plot2dEl) return;

    const dark = isDarkTheme();
    const theme = getPlotlyTheme(dark);
    const scale = resolveColorscale(tab.colorscale);
    const [zMinShared, zMaxShared] = computeZRange(grid.z3D);
    const show3DScale = tab.viewMode === '3d';
    const show2DScale = tab.viewMode !== '3d';

    if (plot3dBadge) {
      plot3dBadge.style.display = grid.clamped ? 'inline-flex' : 'none';
      plot3dBadge.textContent = grid.clamped ? 'Assíntota recortada' : '';
    }

    // --- Traços 3D ---
    const surfaceTrace = {
      type: 'surface',
      x: grid.xs,
      y: grid.ys,
      z: grid.z3D,
      colorscale: scale,
      reversescale: tab.colorscale === 'RdBu',
      cmin: zMinShared,
      cmax: zMaxShared,
      showscale: show3DScale,
      colorbar: {
        thickness: 10,
        len: 0.72,
        xpad: 6,
        outlinewidth: 0,
        tickfont: { color: theme.mutedText, size: 10, family: 'JetBrains Mono, monospace' },
      },
      contours: tab.showProjection3D
        ? {
            z: {
              show: true,
              usecolormap: true,
              highlightcolor: '#ffffff',
              project: { z: true },
            },
          }
        : undefined,
      hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<br>f(x,y): %{z:.4f}<extra></extra>',
    };

    const traces3D = [surfaceTrace];
    const traces2D = [
      {
        type: 'contour',
        x: grid.xs,
        y: grid.ys,
        z: grid.zGrid,
        colorscale: scale,
        reversescale: tab.colorscale === 'RdBu',
        zmin: zMinShared,
        zmax: zMaxShared,
        showscale: show2DScale,
        ncontours: tab.contourCount,
        contours: {
          coloring: 'heatmap',
          showlabels: true,
          labelfont: { size: 10, color: theme.textColor, family: 'JetBrains Mono, monospace' },
        },
        line: { color: theme.contourLineColor, width: 1 },
        colorbar: {
          thickness: 10,
          len: 0.84,
          xpad: 8,
          outlinewidth: 0,
          tickfont: { color: theme.mutedText, size: 10, family: 'JetBrains Mono, monospace' },
        },
        hovertemplate: 'x: %{x:.3f}<br>y: %{y:.3f}<br>f(x,y): %{z:.4f}<extra></extra>',
      },
      ...buildGradientTraces(tab, theme),
    ];

    // Marcadores dos pontos críticos em 3D e 2D (apenas pontos dentro da janela visível)
    const visibleCritical = (tab.criticalPoints || []).filter((p) => p.inBounds !== false);
    if (tab.showCritical && visibleCritical.length) {
      const groups = ['max', 'min', 'saddle', 'inconclusive'];
      const symbols3D = { max: 'circle', min: 'diamond', saddle: 'cross', inconclusive: 'square' };
      const symbols2D = { max: 'circle', min: 'diamond', saddle: 'x', inconclusive: 'square' };
      const labels = {
        max: 'Máximo local',
        min: 'Mínimo local',
        saddle: 'Ponto de sela',
        inconclusive: 'Inconclusivo',
      };

      for (const type of groups) {
        const pts = visibleCritical.filter((p) => p.type === type);
        if (!pts.length) continue;
        const color = getCriticalColor(type, dark);

        traces3D.push({
          type: 'scatter3d',
          mode: 'markers',
          name: labels[type],
          x: pts.map((p) => p.x),
          y: pts.map((p) => p.y),
          z: pts.map((p) => p.z),
          marker: {
            size: pts.map((p) => (p.id === tab.selectedPointId ? 9 : 6)),
            color,
            symbol: symbols3D[type],
            line: { color: theme.markerOutline, width: 1.5 },
          },
          text: pts.map((p) => `${labels[type]}<br>D = ${p.D.toFixed(4)}`),
          hovertemplate: '%{text}<br>x: %{x:.3f}, y: %{y:.3f}<br>f: %{z:.4f}<extra></extra>',
        });

        traces2D.push({
          type: 'scatter',
          mode: 'markers',
          name: labels[type],
          x: pts.map((p) => p.x),
          y: pts.map((p) => p.y),
          marker: {
            size: pts.map((p) => (p.id === tab.selectedPointId ? 13 : 9.5)),
            color,
            symbol: symbols2D[type],
            line: { color: theme.markerOutline, width: 1.8 },
          },
          text: pts.map((p) => `${labels[type]} · f=${p.z.toFixed(3)} · D=${p.D.toFixed(3)}`),
          hovertemplate: '%{text}<br>(%{x:.3f}, %{y:.3f})<extra></extra>',
        });
      }
    }

    if (resetCamera || lastPlotted3DTabId !== tab.id) {
      cameraRevision++;
      lastPlotted3DTabId = tab.id;
    }

    const layout3D = {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 0, r: 0, t: 4, b: 0 },
      uirevision: `cam-${tab.id}-${cameraRevision}`,
      font: { family: 'Inter, sans-serif', color: theme.textColor, size: 11 },
      legend: {
        orientation: 'h',
        x: 0.02,
        y: 0.99,
        bgcolor: 'rgba(0,0,0,0)',
        font: { size: 10.5 },
      },
      scene: {
        bgcolor: theme.plotBg,
        camera: resetCamera ? DEFAULT_CAMERA : undefined,
        xaxis: { title: 'x', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
        yaxis: { title: 'y', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
        zaxis: { title: 'f(x, y)', gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      },
    };

    const layout2D = {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 44, r: 10, t: 24, b: 36 },
      font: { family: 'Inter, sans-serif', color: theme.textColor, size: 11 },
      legend: {
        orientation: 'h',
        x: 0,
        y: 1.07,
        bgcolor: 'rgba(0,0,0,0)',
        font: { size: 10.5 },
      },
      xaxis: {
        title: { text: 'x', standoff: 6 },
        automargin: true,
        range: [tab.xMin, tab.xMax],
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
      yaxis: {
        title: { text: 'y', standoff: 6 },
        automargin: true,
        range: [tab.yMin, tab.yMax],
        scaleanchor: 'x',
        scaleratio: 1,
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
    };

    const config = {
      responsive: true,
      displaylogo: false,
      scrollZoom: true,
      modeBarButtonsToRemove: ['lasso2d', 'select2d'],
    };

    window.Plotly.react(plot3dEl, traces3D, layout3D, config);
    window.Plotly.react(plot2dEl, traces2D, layout2D, config);

    // Clique no gráfico 2D inspeciona o vetor gradiente no ponto escolhido
    if (!plot2dEl.dataset.boundClick) {
      plot2dEl.dataset.boundClick = 'true';
      plot2dEl.on('plotly_click', (evt) => {
        const pt = evt?.points?.[0];
        const currentTab = getActiveTab();
        if (!pt || !currentTab?.analysis?.ok) return;
        const x = Number(pt.x);
        const y = Number(pt.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        const z = currentTab.analysis.fFn(x, y);
        const gx = currentTab.analysis.fx.fn(x, y);
        const gy = currentTab.analysis.fy.fn(x, y);
        if (!Number.isFinite(z) || !Number.isFinite(gx) || !Number.isFinite(gy)) return;

        currentTab.inspectedPoint = { x, y, z, gx, gy, norm: Math.hypot(gx, gy) };
        if (currentTab.lastGrid) {
          renderPlots(currentTab, currentTab.lastGrid, false);
        }
        renderInfoPanel({
          onSelectCriticalPoint: selectCriticalPoint,
          onOpenStepByStep,
        });
      });
    }
  }

  function selectCriticalPoint(id) {
    const tab = getActiveTab();
    if (!tab) return;
    tab.selectedPointId = tab.selectedPointId === id ? null : id;
    if (tab.lastGrid) {
      renderPlots(tab, tab.lastGrid, false);
    }
    renderInfoPanel({
      onSelectCriticalPoint: selectCriticalPoint,
      onOpenStepByStep,
    });
  }

  async function runSympyForTab(tabId, rawAscii, bounds) {
    const seq = ++solveSeq;
    const result = await analyzeCriticalPointsHybrid(rawAscii, bounds, {
      loadSympy: true,
      onProgress: onSympyProgress,
    });

    if (seq !== solveSeq || !result.ok) return;

    const current = getActiveTab();
    const targetTab = current && current.id === tabId ? current : null;
    if (!targetTab || targetTab.exprAscii !== rawAscii) return;

    targetTab.sympyData = result.sympyLatex;
    targetTab.criticalPoints = result.points;
    targetTab.criticalMeta = {
      method: result.method,
      isApproximate: result.isApproximate,
      mayBeIncomplete: result.mayBeIncomplete,
      warnings: result.warnings,
      parametricFamilies: result.parametricFamilies,
      outsideBoundsCount: result.outsideBoundsCount,
      solvingSympy: false,
    };

    if (targetTab.lastGrid && getActiveView() === 'visualizer') {
      renderPlots(targetTab, targetTab.lastGrid, false);
      renderInfoPanel({
        onSelectCriticalPoint: selectCriticalPoint,
        onOpenStepByStep,
      });
    }
  }

  function plotActiveTab(options = {}) {
    const tab = getActiveTab();
    if (!tab) return;

    let rawAscii = tab.exprAscii;
    let rawLatex = tab.exprLatex;

    if (options.fromInputs !== false) {
      if (asciiMode && asciiInput) {
        rawAscii = latexToAscii(asciiInput.value);
        rawLatex = asciiToLatex(rawAscii);
      } else if (mathField) {
        rawLatex = mathField.value;
        rawAscii = latexToAscii(rawLatex);
      }
    }

    const boundsRes = readAndValidateBounds(tab);
    if (!boundsRes.ok) {
      showError(boundsRes.error);
      return;
    }

    const analysis = analyzeFunction(rawAscii);
    if (!analysis.ok) {
      showError(analysis.error);
      return;
    }

    const bounds = {
      xMin: boundsRes.xMin,
      xMax: boundsRes.xMax,
      yMin: boundsRes.yMin,
      yMax: boundsRes.yMax,
    };

    const resolution = Number(resSelect?.value || tab.resolution) || 55;
    const grid = buildGrid(analysis.fFn, bounds, resolution);

    if (grid.validCount === 0) {
      showError('A função não assume valores reais no domínio escolhido. Amplie ou desloque a janela (x, y).');
      return;
    }

    showError('');

    const contourCount = Number(contoursInput?.value || tab.contourCount) || 18;
    const colorscale = colorSelect?.value || tab.colorscale;
    const exprChanged = tab.exprAscii !== rawAscii;
    const customTitle = rawAscii.length > 22 ? `${rawAscii.slice(0, 20)}…` : rawAscii;
    const titlePatch = options.fromInputs !== false && exprChanged
      ? { title: customTitle || 'f(x, y)', presetId: null }
      : {};

    const previewPoints = findCriticalPoints(analysis, bounds).map((p) => ({
      ...p,
      isExact: false,
      inBounds: true,
      source: 'numerical',
    }));

    updateActiveTab({
      ...titlePatch,
      exprAscii: rawAscii,
      exprLatex: rawLatex,
      ...bounds,
      contourCount,
      resolution,
      colorscale,
      analysis,
      criticalPoints: previewPoints,
      criticalMeta: {
        method: 'numerical',
        isApproximate: true,
        mayBeIncomplete: true,
        warnings: isSympyReady()
          ? []
          : ['Prévia numérica na janela atual; resolvendo simbolicamente com SymPy…'],
        parametricFamilies: [],
        outsideBoundsCount: 0,
        solvingSympy: true,
      },
      lastGrid: grid,
      clamped3D: grid.clamped,
      sympyData: exprChanged ? null : tab.sympyData,
      selectedPointId: exprChanged ? null : tab.selectedPointId,
      inspectedPoint: exprChanged ? null : tab.inspectedPoint,
    }, 'plot');

    const updated = getActiveTab();
    if (asciiBadge) asciiBadge.textContent = rawAscii;
    if (asciiInput && !asciiMode) asciiInput.value = rawAscii;

    renderPlots(updated, grid, Boolean(options.resetCamera));
    renderInfoPanel({
      onSelectCriticalPoint: selectCriticalPoint,
      onOpenStepByStep,
    });

    runSympyForTab(updated.id, rawAscii, bounds);
  }

  function resizePlots() {
    if (!window.Plotly) return;
    if (plot3dEl && plot3dEl.data) window.Plotly.Plots.resize(plot3dEl);
    if (plot2dEl && plot2dEl.data) window.Plotly.Plots.resize(plot2dEl);
  }

  function bindEvents() {
    document.getElementById('btn-plot')?.addEventListener('click', () => plotActiveTab({ fromInputs: true }));

    mathField?.addEventListener('input', () => {
      if (syncingInputs) return;
      const ascii = latexToAscii(mathField.value);
      if (asciiBadge) asciiBadge.textContent = ascii;
      if (asciiInput) asciiInput.value = ascii;
    });

    mathField?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        plotActiveTab({ fromInputs: true });
      }
    });

    asciiInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        plotActiveTab({ fromInputs: true });
      }
    });

    // Botão de alternância LaTeX <-> ASCII puro
    document.getElementById('btn-toggle-ascii')?.addEventListener('click', (e) => {
      asciiMode = !asciiMode;
      formulaCard?.classList.toggle('ascii-mode', asciiMode);
      e.currentTarget.classList.toggle('active', asciiMode);

      if (asciiMode && mathField && asciiInput) {
        asciiInput.value = latexToAscii(mathField.value);
        asciiInput.focus();
      } else if (!asciiMode && mathField && asciiInput) {
        const ascii = latexToAscii(asciiInput.value);
        mathField.value = asciiToLatex(ascii);
        mathField.focus();
      }
    });

    function closeAllPopovers() {
      if (mathPopover) mathPopover.hidden = true;
      if (settingsPopover) settingsPopover.hidden = true;
      btnMathPopover?.classList.remove('active');
      btnMathPopover?.setAttribute('aria-expanded', 'false');
      btnSettingsPopover?.classList.remove('active');
      btnSettingsPopover?.setAttribute('aria-expanded', 'false');
    }

    function togglePopover(target, trigger, other, otherTrigger) {
      if (!target) return;
      const willOpen = target.hidden;
      if (other) other.hidden = true;
      otherTrigger?.classList.remove('active');
      otherTrigger?.setAttribute('aria-expanded', 'false');

      target.hidden = !willOpen;
      trigger?.classList.toggle('active', willOpen);
      trigger?.setAttribute('aria-expanded', String(willOpen));
    }

    btnMathPopover?.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePopover(mathPopover, btnMathPopover, settingsPopover, btnSettingsPopover);
    });

    btnSettingsPopover?.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePopover(settingsPopover, btnSettingsPopover, mathPopover, btnMathPopover);
    });

    document.addEventListener('pointerdown', (e) => {
      if (
        !e.target.closest('#math-keyboard-popover') &&
        !e.target.closest('#plot-settings-popover') &&
        !e.target.closest('#btn-toggle-math-popover') &&
        !e.target.closest('#btn-toggle-settings')
      ) {
        closeAllPopovers();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllPopovers();
    });

    // Teclado virtual completo do MathLive
    document.getElementById('btn-toggle-keyboard')?.addEventListener('click', (e) => {
      virtualKeyboardVisible = !virtualKeyboardVisible;
      e.currentTarget.classList.toggle('active', virtualKeyboardVisible);
      if (window.mathVirtualKeyboard) {
        window.mathVirtualKeyboard.visible = virtualKeyboardVisible;
      }
      mathField?.focus();
    });

    // Chips de inserção rápida
    document.getElementById('math-chips')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-insert]');
      if (!btn) return;
      const latexSnippet = btn.getAttribute('data-insert');
      if (asciiMode && asciiInput) {
        const clean = latexSnippet
          .replace(/\\frac\{#@\}\{#\?\}/g, '()/()')
          .replace(/#0/g, '')
          .replace(/\\/g, '');
        asciiInput.value += clean;
        asciiInput.focus();
      } else if (mathField?.insert) {
        mathField.insert(latexSnippet);
        mathField.focus();
      }
    });

    // Controles de domínio e atalhos de intervalo (±3, ±5, ±2π)
    [xMinInput, xMaxInput, yMinInput, yMaxInput].forEach((inp) => {
      inp?.addEventListener('change', () => {
        if (!syncingInputs) plotActiveTab({ fromInputs: false });
      });
    });

    document.querySelectorAll('[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.getAttribute('data-range'));
        if (!Number.isFinite(val)) return;
        const r = val === 6.28 ? 6.28 : val;
        if (xMinInput) xMinInput.value = -r;
        if (xMaxInput) xMaxInput.value = r;
        if (yMinInput) yMinInput.value = -r;
        if (yMaxInput) yMaxInput.value = r;
        plotActiveTab({ fromInputs: false });
      });
    });

    contoursInput?.addEventListener('input', () => {
      if (contoursVal) contoursVal.textContent = contoursInput.value;
    });
    contoursInput?.addEventListener('change', () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.contourCount = Number(contoursInput.value);
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
      renderInfoPanel({
        onSelectCriticalPoint: selectCriticalPoint,
        onOpenStepByStep,
      });
    });

    colorSelect?.addEventListener('change', () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.colorscale = colorSelect.value;
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
    });

    resSelect?.addEventListener('change', () => {
      plotActiveTab({ fromInputs: false });
    });

    criticalSwitches.forEach((sw) => {
      sw.addEventListener('click', () => {
        const tab = getActiveTab();
        if (!tab) return;
        tab.showCritical = !tab.showCritical;
        syncSwitchesUI(tab);
        if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
      });
    });

    btnGradient?.addEventListener('click', () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.showGradient = !tab.showGradient;
      syncSwitchesUI(tab);
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
    });

    btnProj3d?.addEventListener('click', () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.showProjection3D = !tab.showProjection3D;
      syncSwitchesUI(tab);
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
    });

    // Modos de visualização (Dividido / 3D / 2D)
    const setViewMode = (mode) => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.viewMode = mode;
      setViewModeUI(mode);
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
      window.setTimeout(resizePlots, 60);
    };

    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setViewMode(btn.getAttribute('data-view-mode')));
    });

    document.getElementById('btn-focus-3d')?.addEventListener('click', () => {
      const tab = getActiveTab();
      setViewMode(tab?.viewMode === '3d' ? 'split' : '3d');
    });

    document.getElementById('btn-focus-2d')?.addEventListener('click', () => {
      const tab = getActiveTab();
      setViewMode(tab?.viewMode === '2d' ? 'split' : '2d');
    });

    document.getElementById('btn-reset-3d')?.addEventListener('click', () => {
      const tab = getActiveTab();
      if (tab?.lastGrid) renderPlots(tab, tab.lastGrid, true);
    });

    document.getElementById('btn-reset-2d')?.addEventListener('click', () => {
      const tab = getActiveTab();
      if (tab?.lastGrid) renderPlots(tab, tab.lastGrid, false);
    });

    document.getElementById('btn-export-3d-png')?.addEventListener('click', () => {
      const tab = getActiveTab();
      try {
        exportPlotImage(plot3dEl, `${tab?.title || 'superficie-3d'}-3d`, 'png');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-export-2d-png')?.addEventListener('click', () => {
      const tab = getActiveTab();
      try {
        exportPlotImage(plot2dEl, `${tab?.title || 'curvas-nivel'}-2d`, 'png');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-export-2d-svg')?.addEventListener('click', () => {
      const tab = getActiveTab();
      try {
        exportPlotImage(plot2dEl, `${tab?.title || 'curvas-nivel'}-2d`, 'svg');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-save-plot-folder')?.addEventListener('click', async () => {
      const tab = getActiveTab();
      if (!tab) return;
      const folders = await listFolders();
      await createItem({
        folderId: folders[0]?.id || null,
        type: 'plot',
        title: tab.title || tab.exprAscii,
        tags: ['Gráfico 3D'],
        payload: {
          exprAscii: tab.exprAscii,
          exprLatex: tab.exprLatex,
          xMin: tab.xMin,
          xMax: tab.xMax,
          yMin: tab.yMin,
          yMax: tab.yMax,
          contourCount: tab.contourCount,
          colorscale: tab.colorscale,
        },
      });
      showToast('Gráfico salvo em Cadernos.', 'success');
    });
  }

  let hasPlottedOnce = false;
  let themeDirty = false;

  subscribeState((_, reason) => {
    if (reason === 'tab-switch' || reason === 'tab-create' || reason === 'tab-close') {
      const tab = getActiveTab();
      syncControlsFromTab(tab);
      if (!tab.analysis) {
        hasPlottedOnce = true;
        themeDirty = false;
        window.requestAnimationFrame(() => {
          plotActiveTab({ fromInputs: false, resetCamera: true });
        });
      } else if (tab.lastGrid) {
        renderPlots(tab, tab.lastGrid, false);
        renderInfoPanel({
          onSelectCriticalPoint: selectCriticalPoint,
          onOpenStepByStep,
        });
      }
    }
  });

  bindEvents();
  const initialTab = getActiveTab();
  syncControlsFromTab(initialTab);

  if (getActiveView() === 'visualizer') {
    plotActiveTab({ fromInputs: false, resetCamera: true });
    hasPlottedOnce = true;
  }

  return {
    ensureMounted: () => {
      window.requestAnimationFrame(() => {
        const tab = getActiveTab();
        if (!hasPlottedOnce) {
          plotActiveTab({ fromInputs: false, resetCamera: true });
          hasPlottedOnce = true;
          themeDirty = false;
        } else {
          if (themeDirty && tab?.lastGrid) {
            renderPlots(tab, tab.lastGrid, false);
            themeDirty = false;
          }
          resizePlots();
        }
      });
    },
    plotActive: () => {
      hasPlottedOnce = true;
      themeDirty = false;
      plotActiveTab({ fromInputs: true });
    },
    resizePlots,
    refreshTheme: () => {
      const tab = getActiveTab();
      if (getActiveView() !== 'visualizer') {
        themeDirty = true;
        return;
      }
      if (tab?.lastGrid) {
        renderPlots(tab, tab.lastGrid, false);
        themeDirty = false;
      }
    },
    toggleGradient: () => btnGradient?.click(),
    setViewMode: (mode) => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.viewMode = mode;
      setViewModeUI(mode);
      if (tab.lastGrid) renderPlots(tab, tab.lastGrid, false);
      window.setTimeout(resizePlots, 60);
    },
    openPreset: (preset) => {
      const tab = getActiveTab();
      if (!tab) return;
      updateActiveTab({
        title: preset.title,
        presetId: preset.id,
        exprAscii: preset.exprAscii,
        exprLatex: preset.exprLatex,
        xMin: preset.xMin,
        xMax: preset.xMax,
        yMin: preset.yMin,
        yMax: preset.yMax,
        contourCount: preset.contourCount ?? 18,
        sympyData: null,
        selectedPointId: null,
        inspectedPoint: null,
      }, 'preset');
      syncControlsFromTab(getActiveTab());
      hasPlottedOnce = true;
      window.requestAnimationFrame(() => {
        plotActiveTab({ fromInputs: false, resetCamera: true });
      });
    },
    getActivePlotSnapshot: () => {
      const tab = getActiveTab();
      if (!tab) return null;
      return {
        title: tab.title,
        exprAscii: tab.exprAscii,
        exprLatex: tab.exprLatex,
        xMin: tab.xMin,
        xMax: tab.xMax,
        yMin: tab.yMin,
        yMax: tab.yMax,
        contourCount: tab.contourCount,
        colorscale: tab.colorscale,
      };
    },
  };
}
