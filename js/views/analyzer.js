/**
 * View Analisador de Pontos Críticos e Teste da Hessiana (passo a passo em LaTeX).
 * Utiliza SymPy como método principal para obter raízes exatas e recorre ao método
 * numérico apenas quando não há solução algébrica fechada.
 */

import { analyzeCriticalPointsHybrid, formatExactDecimal } from '../math/criticalAnalyzer.js';
import { asciiToLatex, latexToAscii } from '../math/latexParser.js';
import { analyzeFunction } from '../math/nerdamerEngine.js';
import { isSympyReady } from '../math/pyodideEngine.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml } from '../ui/katexRender.js';
import { ANALYZER_QUICK_PRESETS } from './presets.js';

const TAG_CLASS = {
  max: 'tag-max',
  min: 'tag-min',
  saddle: 'tag-saddle',
  inconclusive: 'tag-inconclusive',
};

function hessianRuleExplanation(pt) {
  if (pt.type === 'inconclusive') {
    return 'Como D = 0, o Teste da Hessiana é inconclusivo neste ponto.';
  }
  if (pt.type === 'saddle') {
    return 'Como D < 0, trata-se de um ponto de sela.';
  }
  if (pt.type === 'max') {
    return 'Como D > 0 e fₓₓ < 0, trata-se de um máximo local.';
  }
  return 'Como D > 0 e fₓₓ > 0, trata-se de um mínimo local.';
}

export function createAnalyzerView({ onOpenInVisualizer, onExpandSidebar, onSympyProgress }) {
  const root = document.getElementById('analyzer-view');
  if (!root) {
    return { loadFunction: () => {}, ensureMounted: () => {} };
  }

  const initial = ANALYZER_QUICK_PRESETS[0];

  root.innerHTML = `
    <div class="analysis-container">
      <div class="analysis-header-row">
        <div class="analysis-header-left">
          <button id="an-expand-sidebar" class="btn-icon analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <div>
            <h1 class="analysis-title">Analisador de Pontos Críticos</h1>
            <p class="analysis-subtitle">
              Resolução passo a passo de fₓ = 0, fᵧ = 0 e aplicação do Teste da Hessiana D = fₓₓ·fᵧᵧ − (fₓᵧ)² com valores exatos via SymPy.
            </p>
          </div>
        </div>
      </div>

      <div class="analysis-presets-row" id="an-presets-row" aria-label="Exemplos rápidos"></div>

      <div class="formula-bar-wrap">
        <div id="an-formula-bar" class="formula-bar">
          <div class="formula-input-pill">
            <span class="formula-prefix">f(x, y) =</span>
            <div class="formula-input-slot">
              <math-field id="an-formula-field" virtual-keyboard-mode="manual"></math-field>
              <input id="an-ascii-input" class="formula-ascii-input" type="text" spellcheck="false" autocomplete="off" placeholder="Ex.: x^3 - 3*x*y + y^3" aria-label="Função f(x, y) para análise" />
            </div>
            <button id="an-btn-math-popover" class="btn-icon btn-icon-sm" type="button" data-tooltip="Símbolos matemáticos" aria-label="Símbolos matemáticos" aria-expanded="false">
              <i data-lucide="keyboard"></i>
            </button>
            <button id="an-btn-toggle-ascii" class="btn-icon btn-icon-sm" type="button" data-tooltip="Alternar entrada LaTeX / texto" aria-label="Alternar modo de entrada">
              <i data-lucide="code-2"></i>
            </button>
          </div>

          <button id="an-btn-run" class="btn-primary btn-plot" type="button">
            <i data-lucide="sparkles"></i>
            <span>Analisar</span>
          </button>

          <button id="an-btn-settings" class="btn-secondary btn-settings" type="button" aria-expanded="false">
            <i data-lucide="sliders-horizontal"></i>
            <span>Janela</span>
          </button>
        </div>

        <div id="an-math-popover" class="popover-panel popover-math" hidden>
          <div class="popover-head">
            <span class="popover-title">Símbolos e funções</span>
          </div>
          <div class="math-chips" id="an-math-chips">
            <button class="chip-btn" type="button" data-insert="x^2">x²</button>
            <button class="chip-btn" type="button" data-insert="y^2">y²</button>
            <button class="chip-btn" type="button" data-insert="x*y">xy</button>
            <button class="chip-btn" type="button" data-insert="\\frac{#@}{#?}">a/b</button>
            <button class="chip-btn" type="button" data-insert="e^{#0}">e^()</button>
            <button class="chip-btn" type="button" data-insert="\\sin(#0)">sin</button>
            <button class="chip-btn" type="button" data-insert="\\cos(#0)">cos</button>
            <button class="chip-btn" type="button" data-insert="\\ln(#0)">ln</button>
            <button class="chip-btn" type="button" data-insert="\\sqrt{#0}">√</button>
            <button class="chip-btn" type="button" data-insert="\\pi">π</button>
          </div>
        </div>

        <div id="an-settings-popover" class="popover-panel popover-settings" hidden>
          <div class="settings-block">
            <div class="settings-row-head">
              <span class="popover-title">Janela de verificação</span>
              <div class="math-chips">
                <button class="chip-btn" type="button" data-an-range="3">±3</button>
                <button class="chip-btn" type="button" data-an-range="5">±5</button>
                <button class="chip-btn" type="button" data-an-range="6.28">±2π</button>
              </div>
            </div>
            <div class="settings-domain-grid">
              <label class="domain-pair">
                <span class="domain-label">x ∈</span>
                <input id="an-xmin" class="num-input" type="number" step="0.5" value="${initial.xMin}" />
                <span>a</span>
                <input id="an-xmax" class="num-input" type="number" step="0.5" value="${initial.xMax}" />
              </label>
              <label class="domain-pair">
                <span class="domain-label">y ∈</span>
                <input id="an-ymin" class="num-input" type="number" step="0.5" value="${initial.yMin}" />
                <span>a</span>
                <input id="an-ymax" class="num-input" type="number" step="0.5" value="${initial.yMax}" />
              </label>
            </div>
            <p class="step-note" style="font-size:11.5px;">
              Usada para destacar pontos visíveis e delimitar a busca numérica quando não houver solução algébrica fechada.
            </p>
          </div>
        </div>

        <div id="an-error" class="formula-error" role="alert">
          <i data-lucide="alert-circle" style="width:15px;height:15px;flex-shrink:0;"></i>
          <span id="an-error-text"></span>
        </div>
      </div>

      <div id="an-results"></div>
    </div>
  `;

  const presetsRow = document.getElementById('an-presets-row');
  for (const p of ANALYZER_QUICK_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = p.title;
    btn.addEventListener('click', () => {
      loadFunction(p.exprAscii, p.exprLatex, {
        xMin: p.xMin, xMax: p.xMax, yMin: p.yMin, yMax: p.yMax,
      });
    });
    presetsRow?.appendChild(btn);
  }

  refreshIcons(root);

  const formulaBar = document.getElementById('an-formula-bar');
  const mathField = document.getElementById('an-formula-field');
  const asciiInput = document.getElementById('an-ascii-input');
  const mathPopover = document.getElementById('an-math-popover');
  const btnMathPopover = document.getElementById('an-btn-math-popover');
  const settingsPopover = document.getElementById('an-settings-popover');
  const btnSettings = document.getElementById('an-btn-settings');
  const errorBox = document.getElementById('an-error');
  const errorText = document.getElementById('an-error-text');
  const resultsEl = document.getElementById('an-results');

  const xMinEl = document.getElementById('an-xmin');
  const xMaxEl = document.getElementById('an-xmax');
  const yMinEl = document.getElementById('an-ymin');
  const yMaxEl = document.getElementById('an-ymax');

  let asciiMode = false;
  let runSeq = 0;
  let hasAnalyzedOnce = false;

  if (mathField) mathField.value = initial.exprLatex;
  if (asciiInput) asciiInput.value = initial.exprAscii;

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
      return { ok: false, error: 'Informe limites de janela válidos (mínimo menor que o máximo).' };
    }
    return { ok: true, xMin, xMax, yMin, yMax };
  }

  function renderLoadingPreview(analysis) {
    if (!resultsEl) return;
    resultsEl.innerHTML = `
      <div class="method-row">
        <span class="method-badge loading">Carregando SymPy para solução simbólica exata…</span>
        <span id="an-sympy-inline-progress" class="mono" style="font-size:12px; color:var(--text-muted);"></span>
      </div>
      <div class="steps-timeline">
        <div class="step-block">
          <div class="step-num">1</div>
          <div class="step-content">
            <h2 class="step-title">Derivadas parciais de 1ª ordem e vetor gradiente</h2>
            <div class="step-math-grid">
              <div class="step-math">${katexHtml(`f_x(x,y) = ${analysis.fx.latex}`, true)}</div>
              <div class="step-math">${katexHtml(`f_y(x,y) = ${analysis.fy.latex}`, true)}</div>
            </div>
          </div>
        </div>
        <div class="step-block">
          <div class="step-num">2</div>
          <div class="step-content">
            <h2 class="step-title">Sistema estacionário ∇f(x, y) = (0, 0)</h2>
            <p class="step-note">Resolvendo o sistema simbolicamente no SymPy…</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderResults(res, bounds, exprAscii, exprLatex) {
    if (!resultsEl) return;

    const a = res.analysis;
    const tex = res.sympyLatex;
    const fTex = tex?.fLatex || a.exprLatex;
    const fxTex = tex?.fxLatex || a.fx.latex;
    const fyTex = tex?.fyLatex || a.fy.latex;
    const fxxTex = tex?.fxxLatex || a.fxx.latex;
    const fyyTex = tex?.fyyLatex || a.fyy.latex;
    const fxyTex = tex?.fxyLatex || a.fxy.latex;
    const dTex = tex?.dLatex || a.hessianD.latex;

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

    const famHtml = res.parametricFamilies.length
      ? `
        <div class="step-math">
          ${res.parametricFamilies.map((fam) => katexHtml(fam, true)).join('')}
        </div>
      `
      : '';

    const pts = res.points || [];
    const pointsStep2Html = pts.length
      ? `
        <div class="step-math">
          ${pts.map((pt, idx) => {
            const xFmt = formatExactDecimal(pt.xLatex, pt.x);
            const yFmt = formatExactDecimal(pt.yLatex, pt.y);
            const approxTag = pt.isExact ? '' : '\\;\\text{(aprox.)}';
            return katexHtml(`P_${idx + 1} = \\left(${xFmt.displayLatex},\\; ${yFmt.displayLatex}\\right)${approxTag}`, true);
          }).join('')}
        </div>
      `
      : (res.parametricFamilies.length
          ? '<p class="step-note">Os pontos críticos formam uma família contínua descrita acima.</p>'
          : '<p class="step-note">Nenhuma solução real foi encontrada para o sistema fx = 0 e fy = 0.</p>');

    const evalCardsHtml = pts.length
      ? `
        <div class="eval-cards-grid">
          ${pts.map((pt, idx) => {
            const xFmt = formatExactDecimal(pt.xLatex, pt.x);
            const yFmt = formatExactDecimal(pt.yLatex, pt.y);
            const dFmt = formatExactDecimal(pt.dLatex, pt.D);
            const fxxFmt = formatExactDecimal(pt.fxxLatex, pt.fxx);
            const fFmt = formatExactDecimal(pt.zLatex, pt.z);
            const outTag = pt.inBounds === false ? '<span class="tag tag-neutral">Fora da janela</span>' : '';
            const approxTag = pt.isExact ? '' : '<span class="tag tag-neutral">Aproximado</span>';

            return `
              <div class="eval-card type-${pt.type}">
                <div class="eval-card-head">
                  <strong>P${idx + 1}: ${katexHtml(`(${xFmt.displayLatex},\\; ${yFmt.displayLatex})`)}</strong>
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <span class="tag ${TAG_CLASS[pt.type] || 'tag-neutral'}">${pt.label}</span>
                    ${approxTag}${outTag}
                  </div>
                </div>
                <div class="eval-card-body">
                  <div>${katexHtml(`D(P_${idx + 1}) = ${dFmt.displayLatex}`)}</div>
                  <div>${katexHtml(`f_{xx}(P_${idx + 1}) = ${fxxFmt.displayLatex}`)}</div>
                  <div>${katexHtml(`f(P_${idx + 1}) = ${fFmt.displayLatex}`)}</div>
                  <div style="margin-top:3px; font-size:12px; color:var(--text-muted);">${hessianRuleExplanation(pt)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `
      : '<p class="step-note">Sem pontos isolados para aplicar o Teste da Hessiana.</p>';

    const summaryRowsHtml = pts.map((pt, idx) => {
      const xFmt = formatExactDecimal(pt.xLatex, pt.x);
      const yFmt = formatExactDecimal(pt.yLatex, pt.y);
      const dFmt = formatExactDecimal(pt.dLatex, pt.D);
      const fFmt = formatExactDecimal(pt.zLatex, pt.z);
      return `
        <tr>
          <td><strong>P${idx + 1}</strong></td>
          <td>${katexHtml(`(${xFmt.displayLatex},\\; ${yFmt.displayLatex})`)}</td>
          <td>${katexHtml(dFmt.displayLatex)}</td>
          <td><span class="tag ${TAG_CLASS[pt.type] || 'tag-neutral'}">${pt.label}</span></td>
          <td>${katexHtml(fFmt.displayLatex)}</td>
          <td>
            <button type="button" class="chip-btn" data-an-open3d="${pt.id}">Ver no 3D</button>
          </td>
        </tr>
      `;
    }).join('');

    resultsEl.innerHTML = `
      <div class="method-row">
        ${methodBadge}
        <button id="an-btn-open-vis" type="button" class="chip-btn">
          Abrir função no Visualizador 3D
        </button>
      </div>

      ${warningsHtml}

      <div class="steps-timeline">
        <div class="step-block">
          <div class="step-num">1</div>
          <div class="step-content">
            <h2 class="step-title">Derivadas parciais de 1ª ordem e vetor gradiente</h2>
            <div class="step-math">${katexHtml(`f(x, y) = ${fTex}`, true)}</div>
            <div class="step-math-grid">
              <div class="step-math">${katexHtml(`f_x(x,y) = \\frac{\\partial f}{\\partial x} = ${fxTex}`, true)}</div>
              <div class="step-math">${katexHtml(`f_y(x,y) = \\frac{\\partial f}{\\partial y} = ${fyTex}`, true)}</div>
            </div>
            <div class="step-math">${katexHtml(`\\nabla f(x,y) = \\left(${fxTex},\\; ${fyTex}\\right)`, true)}</div>
          </div>
        </div>

        <div class="step-block">
          <div class="step-num">2</div>
          <div class="step-content">
            <h2 class="step-title">Sistema dos pontos críticos (∇f = 0)</h2>
            <div class="step-math">${katexHtml(`\\begin{cases} ${fxTex} = 0 \\\\ ${fyTex} = 0 \\end{cases}`, true)}</div>
            ${famHtml}
            ${pointsStep2Html}
          </div>
        </div>

        <div class="step-block">
          <div class="step-num">3</div>
          <div class="step-content">
            <h2 class="step-title">Derivadas de 2ª ordem e discriminante da Hessiana</h2>
            <div class="step-math-grid">
              <div class="step-math">${katexHtml(`f_{xx} = ${fxxTex}`, true)}</div>
              <div class="step-math">${katexHtml(`f_{yy} = ${fyyTex}`, true)}</div>
              <div class="step-math">${katexHtml(`f_{xy} = ${fxyTex}`, true)}</div>
            </div>
            <div class="step-math">${katexHtml(`D(x,y) = f_{xx}\\cdot f_{yy} - (f_{xy})^2 = ${dTex}`, true)}</div>
          </div>
        </div>

        <div class="step-block">
          <div class="step-num">4</div>
          <div class="step-content">
            <h2 class="step-title">Teste da Hessiana em cada ponto crítico</h2>
            ${evalCardsHtml}
          </div>
        </div>

        ${pts.length ? `
          <div class="step-block">
            <div class="step-num">5</div>
            <div class="step-content">
              <h2 class="step-title">Quadro-resumo dos pontos críticos</h2>
              <div class="summary-table-wrap">
                <table class="summary-table">
                  <thead>
                    <tr>
                      <th>Ponto</th>
                      <th>Coordenadas (x, y)</th>
                      <th>D(x, y)</th>
                      <th>Classificação</th>
                      <th>f(x, y)</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>${summaryRowsHtml}</tbody>
                </table>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    refreshIcons(resultsEl);

    const openVis = () => {
      onOpenInVisualizer?.({
        title: exprAscii.length > 22 ? `${exprAscii.slice(0, 20)}…` : exprAscii,
        exprAscii,
        exprLatex,
        ...bounds,
      });
    };

    document.getElementById('an-btn-open-vis')?.addEventListener('click', openVis);
    resultsEl.querySelectorAll('[data-an-open3d]').forEach((btn) => {
      btn.addEventListener('click', openVis);
    });
  }

  async function runAnalysis(fromInputs = true) {
    const bounds = readBounds();
    if (!bounds.ok) {
      showError(bounds.error);
      return;
    }

    let rawAscii = '';
    let rawLatex = '';
    if (fromInputs) {
      if (asciiMode && asciiInput) {
        rawAscii = latexToAscii(asciiInput.value);
        rawLatex = asciiToLatex(rawAscii);
      } else if (mathField) {
        rawLatex = mathField.value;
        rawAscii = latexToAscii(rawLatex);
      }
    } else {
      rawAscii = asciiInput?.value || initial.exprAscii;
      rawLatex = mathField?.value || asciiToLatex(rawAscii);
    }

    const previewAnalysis = analyzeFunction(rawAscii);
    if (!previewAnalysis.ok) {
      showError(previewAnalysis.error);
      return;
    }

    showError('');
    hasAnalyzedOnce = true;
    const seq = ++runSeq;

    if (!isSympyReady()) {
      renderLoadingPreview(previewAnalysis);
    }

    const res = await analyzeCriticalPointsHybrid(rawAscii, bounds, {
      loadSympy: true,
      onProgress: (pct, msg) => {
        onSympyProgress?.(pct, msg);
        const inline = document.getElementById('an-sympy-inline-progress');
        if (inline) inline.textContent = `${msg} (${pct}%)`;
      },
    });

    if (seq !== runSeq) return;
    if (!res.ok) {
      showError(res.error);
      return;
    }

    renderResults(res, bounds, rawAscii, rawLatex);
  }

  function closePopovers() {
    if (mathPopover) mathPopover.hidden = true;
    if (settingsPopover) settingsPopover.hidden = true;
    btnMathPopover?.classList.remove('active');
    btnMathPopover?.setAttribute('aria-expanded', 'false');
    btnSettings?.classList.remove('active');
    btnSettings?.setAttribute('aria-expanded', 'false');
  }

  btnMathPopover?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = mathPopover.hidden;
    closePopovers();
    mathPopover.hidden = !open;
    btnMathPopover.classList.toggle('active', open);
    btnMathPopover.setAttribute('aria-expanded', String(open));
  });

  btnSettings?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = settingsPopover.hidden;
    closePopovers();
    settingsPopover.hidden = !open;
    btnSettings.classList.toggle('active', open);
    btnSettings.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('pointerdown', (e) => {
    if (
      !e.target.closest('#an-math-popover') &&
      !e.target.closest('#an-settings-popover') &&
      !e.target.closest('#an-btn-math-popover') &&
      !e.target.closest('#an-btn-settings')
    ) {
      closePopovers();
    }
  });

  document.getElementById('an-btn-toggle-ascii')?.addEventListener('click', (e) => {
    asciiMode = !asciiMode;
    formulaBar?.classList.toggle('ascii-mode', asciiMode);
    e.currentTarget.classList.toggle('active', asciiMode);
    if (asciiMode && mathField && asciiInput) {
      asciiInput.value = latexToAscii(mathField.value);
      asciiInput.focus();
    } else if (!asciiMode && mathField && asciiInput) {
      mathField.value = asciiToLatex(latexToAscii(asciiInput.value));
      mathField.focus();
    }
  });

  document.getElementById('an-math-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-insert]');
    if (!btn) return;
    const snip = btn.getAttribute('data-insert');
    if (asciiMode && asciiInput) {
      asciiInput.value += snip.replace(/\\frac\{#@\}\{#\?\}/g, '()/()').replace(/#0/g, '').replace(/\\/g, '');
      asciiInput.focus();
    } else if (mathField?.insert) {
      mathField.insert(snip);
      mathField.focus();
    }
  });

  root.querySelectorAll('[data-an-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.getAttribute('data-an-range'));
      if (xMinEl) xMinEl.value = -r;
      if (xMaxEl) xMaxEl.value = r;
      if (yMinEl) yMinEl.value = -r;
      if (yMaxEl) yMaxEl.value = r;
      runAnalysis(true);
    });
  });

  document.getElementById('an-btn-run')?.addEventListener('click', () => runAnalysis(true));
  document.getElementById('an-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  mathField?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runAnalysis(true);
    }
  });

  asciiInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runAnalysis(true);
    }
  });

  function loadFunction(exprAscii, exprLatex, bounds) {
    if (mathField) mathField.value = exprLatex || asciiToLatex(exprAscii);
    if (asciiInput) asciiInput.value = exprAscii;
    if (bounds) {
      if (xMinEl) xMinEl.value = bounds.xMin;
      if (xMaxEl) xMaxEl.value = bounds.xMax;
      if (yMinEl) yMinEl.value = bounds.yMin;
      if (yMaxEl) yMaxEl.value = bounds.yMax;
    }
    runAnalysis(false);
  }

  return {
    loadFunction,
    ensureMounted() {
      if (!hasAnalyzedOnce) {
        runAnalysis(false);
      }
    },
  };
}
