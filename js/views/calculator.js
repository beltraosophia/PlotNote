/**
 * View Calculadora simbólica e numérica para funções de duas variáveis f(x, y):
 * derivadas parciais, vetor gradiente, matriz Hessiana, avaliação em (x₀, y₀),
 * teclado matemático, histórico persistido em IndexedDB e salvamento em Cadernos.
 */

import {
  addCalcHistory,
  clearCalcHistory,
  createItem,
  listCalcHistory,
  listFolders,
} from '../core/db.js';
import { asciiToLatex, latexToAscii } from '../math/latexParser.js';
import { analyzeFunction } from '../math/nerdamerEngine.js';
import { isSympyReady, solveCriticalPointsSympy } from '../math/pyodideEngine.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml } from '../ui/katexRender.js';
import { showToast } from '../ui/toast.js';

const OP_LABELS = {
  fx: 'Derivada fₓ',
  fy: 'Derivada fᵧ',
  second: '2ª Ordem (fₓₓ, fᵧᵧ, fₓᵧ)',
  grad: 'Vetor Gradiente ∇f',
  hessian: 'Hessiana e D',
  eval: 'Avaliar em (x₀, y₀)',
};

function fmtNum(v, digits = 5) {
  if (!Number.isFinite(v)) return 'indefinido';
  const clean = Math.abs(v) < 1e-9 ? 0 : v;
  return Number(clean.toFixed(digits)).toString();
}

export function createCalculatorView({ onOpenInVisualizer, onExpandSidebar }) {
  const root = document.getElementById('calculator-view');
  if (!root) {
    return { refresh: () => {} };
  }

  root.innerHTML = `
    <div class="analysis-container">
      <div class="analysis-header-row">
        <div class="analysis-header-left">
          <button id="calc-expand-sidebar" class="btn-icon analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <div>
            <h1 class="analysis-title">Calculadora</h1>
            <p class="analysis-subtitle">
              Calcule derivadas parciais, vetor gradiente, matriz Hessiana e valores pontuais de f(x, y) com histórico salvo localmente.
            </p>
          </div>
        </div>
      </div>

      <div class="calc-layout">
        <div class="calc-main">
          <div class="formula-bar-wrap">
            <div id="calc-formula-bar" class="formula-bar">
              <div class="formula-input-pill">
                <span class="formula-prefix">f(x, y) =</span>
                <div class="formula-input-slot">
                  <math-field id="calc-formula-field" virtual-keyboard-mode="manual"></math-field>
                  <input id="calc-ascii-input" class="formula-ascii-input" type="text" spellcheck="false" autocomplete="off" placeholder="Ex.: x^2*y + sin(x*y)" aria-label="Expressão matemática para calculadora" />
                </div>
                <button id="calc-btn-math-popover" class="btn-icon btn-icon-sm" type="button" data-tooltip="Teclado matemático" aria-label="Teclado matemático" aria-expanded="false">
                  <i data-lucide="keyboard"></i>
                </button>
                <button id="calc-btn-toggle-ascii" class="btn-icon btn-icon-sm" type="button" data-tooltip="Alternar entrada LaTeX / texto" aria-label="Alternar modo de entrada">
                  <i data-lucide="code-2"></i>
                </button>
              </div>

              <button id="calc-btn-run" class="btn-primary btn-plot" type="button">
                <i data-lucide="equal"></i>
                <span>Calcular</span>
              </button>
            </div>

            <div id="calc-math-popover" class="popover-panel popover-math" hidden>
              <div class="popover-head">
                <span class="popover-title">Símbolos e funções</span>
                <button id="calc-btn-vk" class="chip-btn" type="button">Teclado completo</button>
              </div>
              <div class="math-chips" id="calc-math-chips">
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

            <div id="calc-error" class="formula-error" role="alert">
              <i data-lucide="alert-circle" style="width:15px;height:15px;flex-shrink:0;"></i>
              <span id="calc-error-text"></span>
            </div>
          </div>

          <div class="calc-ops-bar">
            <div class="math-chips" id="calc-op-buttons" role="group" aria-label="Operação">
              <button class="chip-btn active" type="button" data-calc-op="fx">fₓ</button>
              <button class="chip-btn" type="button" data-calc-op="fy">fᵧ</button>
              <button class="chip-btn" type="button" data-calc-op="second">2ª ordem</button>
              <button class="chip-btn" type="button" data-calc-op="grad">Gradiente ∇f</button>
              <button class="chip-btn" type="button" data-calc-op="hessian">Hessiana e D</button>
              <button class="chip-btn" type="button" data-calc-op="eval">Avaliar ponto</button>
            </div>

            <div class="calc-point-inputs">
              <label class="domain-pair">
                <span class="domain-label">x₀ =</span>
                <input id="calc-pt-x" class="num-input" type="number" step="0.5" value="1" />
              </label>
              <label class="domain-pair">
                <span class="domain-label">y₀ =</span>
                <input id="calc-pt-y" class="num-input" type="number" step="0.5" value="-1" />
              </label>
            </div>
          </div>

          <div id="calc-result-stage" class="calc-result-stage"></div>
        </div>

        <aside class="calc-history-pane" aria-label="Histórico de cálculos">
          <div class="calc-history-head">
            <span class="info-section-title"><span>Histórico</span></span>
            <button id="calc-clear-history" class="chip-btn" type="button" style="height:24px; font-size:11px;">
              Limpar
            </button>
          </div>
          <div id="calc-history-list" class="calc-history-list"></div>
        </aside>
      </div>
    </div>
  `;

  refreshIcons(root);

  const formulaBar = document.getElementById('calc-formula-bar');
  const mathField = document.getElementById('calc-formula-field');
  const asciiInput = document.getElementById('calc-ascii-input');
  const mathPopover = document.getElementById('calc-math-popover');
  const btnMathPopover = document.getElementById('calc-btn-math-popover');
  const ptXEl = document.getElementById('calc-pt-x');
  const ptYEl = document.getElementById('calc-pt-y');
  const errorBox = document.getElementById('calc-error');
  const errorText = document.getElementById('calc-error-text');
  const resultStage = document.getElementById('calc-result-stage');
  const historyListEl = document.getElementById('calc-history-list');

  let asciiMode = false;
  let activeOp = 'grad';
  let lastCalcResult = null;

  if (mathField) mathField.value = 'x^3 - 3xy + y^3';
  if (asciiInput) asciiInput.value = 'x^3 - 3*x*y + y^3';

  function syncOpButtons() {
    root.querySelectorAll('[data-calc-op]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-calc-op') === activeOp);
    });
  }
  syncOpButtons();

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

  async function renderHistory() {
    if (!historyListEl) return;
    const rows = await listCalcHistory(35);
    if (!rows.length) {
      historyListEl.innerHTML = '<p class="step-note" style="font-size:12px;">Nenhum cálculo registrado.</p>';
      return;
    }

    historyListEl.innerHTML = rows.map((h) => `
      <button type="button" class="calc-history-item" data-hist-id="${h.id}">
        <div class="calc-history-top">
          <span class="tag tag-neutral" style="font-size:10.5px;">${OP_LABELS[h.operation] || h.operation}</span>
          <span class="mono" style="font-size:10.5px; color:var(--text-muted);">${new Date(h.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div class="calc-history-expr mono">${h.exprAscii}</div>
        <div class="calc-history-res">${katexHtml(h.resultLatex)}</div>
      </button>
    `).join('');

    historyListEl.querySelectorAll('[data-hist-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-hist-id'));
        const entry = rows.find((r) => r.id === id);
        if (!entry) return;
        activeOp = entry.operation;
        syncOpButtons();
        if (mathField) mathField.value = entry.exprLatex || asciiToLatex(entry.exprAscii);
        if (asciiInput) asciiInput.value = entry.exprAscii;
        if (entry.pointX !== null && ptXEl) ptXEl.value = entry.pointX;
        if (entry.pointY !== null && ptYEl) ptYEl.value = entry.pointY;
        runCalculation(false);
      });
    });
  }

  async function runCalculation(saveToHistory = true) {
    const rawAscii = asciiMode
      ? latexToAscii(asciiInput?.value || '')
      : latexToAscii(mathField?.value || '');
    const rawLatex = asciiMode ? asciiToLatex(rawAscii) : (mathField?.value || asciiToLatex(rawAscii));

    const analysis = analyzeFunction(rawAscii);
    if (!analysis.ok) {
      showError(analysis.error);
      return;
    }

    const x0 = Number(ptXEl?.value ?? 0);
    const y0 = Number(ptYEl?.value ?? 0);
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) {
      showError('Informe coordenadas numéricas válidas para (x₀, y₀).');
      return;
    }

    showError('');

    // Se SymPy já estiver carregado, aproveita suas expressões simplificadas
    let fxTex = analysis.fx.latex;
    let fyTex = analysis.fy.latex;
    let fxxTex = analysis.fxx.latex;
    let fyyTex = analysis.fyy.latex;
    let fxyTex = analysis.fxy.latex;
    let dTex = analysis.hessianD.latex;
    let engineLabel = analysis.symbolicOk ? 'Nerdamer' : 'Diferenças finitas';

    if (isSympyReady()) {
      try {
        const sym = await solveCriticalPointsSympy(rawAscii, { xMin: -5, xMax: 5, yMin: -5, yMax: 5 });
        fxTex = sym.fxLatex;
        fyTex = sym.fyLatex;
        fxxTex = sym.fxxLatex;
        fyyTex = sym.fyyLatex;
        fxyTex = sym.fxyLatex;
        dTex = sym.dLatex;
        engineLabel = 'SymPy';
      } catch {
        // Mantém Nerdamer
      }
    }

    let resultLatex = '';
    const extraBlocks = [];

    if (activeOp === 'fx') {
      const val = analysis.fx.fn(x0, y0);
      resultLatex = `f_x(x,y) = ${fxTex}`;
      extraBlocks.push(`f_x(${x0}, ${y0}) = ${fmtNum(val)}`);
    } else if (activeOp === 'fy') {
      const val = analysis.fy.fn(x0, y0);
      resultLatex = `f_y(x,y) = ${fyTex}`;
      extraBlocks.push(`f_y(${x0}, ${y0}) = ${fmtNum(val)}`);
    } else if (activeOp === 'second') {
      resultLatex = `f_{xx} = ${fxxTex},\\quad f_{yy} = ${fyyTex},\\quad f_{xy} = ${fxyTex}`;
      extraBlocks.push(`f_{xx}(${x0},${y0}) = ${fmtNum(analysis.fxx.fn(x0, y0))},\\; f_{yy}(${x0},${y0}) = ${fmtNum(analysis.fyy.fn(x0, y0))},\\; f_{xy}(${x0},${y0}) = ${fmtNum(analysis.fxy.fn(x0, y0))}`);
    } else if (activeOp === 'grad') {
      const gx = analysis.fx.fn(x0, y0);
      const gy = analysis.fy.fn(x0, y0);
      resultLatex = `\\nabla f(x,y) = \\left(${fxTex},\\; ${fyTex}\\right)`;
      extraBlocks.push(`\\nabla f(${x0}, ${y0}) = \\left(${fmtNum(gx)},\\; ${fmtNum(gy)}\\right),\\quad \\|\\nabla f\\| = ${fmtNum(Math.hypot(gx, gy))}`);
    } else if (activeOp === 'hessian') {
      const fxxV = analysis.fxx.fn(x0, y0);
      const fyyV = analysis.fyy.fn(x0, y0);
      const fxyV = analysis.fxy.fn(x0, y0);
      const dV = fxxV * fyyV - fxyV * fxyV;
      resultLatex = `H(x,y) = \\begin{bmatrix} ${fxxTex} & ${fxyTex} \\\\ ${fxyTex} & ${fyyTex} \\end{bmatrix},\\quad D = ${dTex}`;
      extraBlocks.push(`D(${x0}, ${y0}) = ${fmtNum(dV)}`);
    } else {
      const zV = analysis.fFn(x0, y0);
      const gx = analysis.fx.fn(x0, y0);
      const gy = analysis.fy.fn(x0, y0);
      const dV = analysis.hessianD.fn(x0, y0);
      resultLatex = `f(${x0}, ${y0}) = ${fmtNum(zV)}`;
      extraBlocks.push(`\\nabla f(${x0}, ${y0}) = (${fmtNum(gx)},\\; ${fmtNum(gy)}),\\quad D(${x0}, ${y0}) = ${fmtNum(dV)}`);
    }

    lastCalcResult = {
      operation: activeOp,
      exprAscii: rawAscii,
      exprLatex: rawLatex || analysis.exprLatex,
      pointX: x0,
      pointY: y0,
      resultLatex,
      extraLatex: extraBlocks,
    };

    if (resultStage) {
      resultStage.innerHTML = `
        <div class="calc-result-card">
          <div class="method-row">
            <span class="tag tag-min">${OP_LABELS[activeOp]}</span>
            <span class="tag tag-neutral">Motor: ${engineLabel}</span>
          </div>
          <div class="step-math">${katexHtml(`f(x, y) = ${analysis.exprLatex}`, true)}</div>
          <div class="step-math">${katexHtml(resultLatex, true)}</div>
          ${extraBlocks.map((b) => `<div class="step-math">${katexHtml(b, true)}</div>`).join('')}
          <div class="calc-result-actions">
            <button id="calc-copy-latex" class="chip-btn" type="button">Copiar LaTeX</button>
            <button id="calc-save-folder" class="chip-btn" type="button">Salvar em Cadernos</button>
            <button id="calc-open-vis" class="chip-btn" type="button">Abrir no Visualizador</button>
          </div>
        </div>
      `;

      document.getElementById('calc-copy-latex')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(resultLatex);
          showToast('LaTeX copiado para a área de transferência.', 'success');
        } catch {
          showToast('Não foi possível acessar a área de transferência.', 'error');
        }
      });

      document.getElementById('calc-save-folder')?.addEventListener('click', async () => {
        const folders = await listFolders();
        const targetFolder = folders[0]?.id || null;
        await createItem({
          folderId: targetFolder,
          type: 'calc',
          title: `${OP_LABELS[activeOp]} · ${rawAscii.slice(0, 22)}`,
          tags: ['Cálculo'],
          payload: lastCalcResult,
        });
        showToast('Cálculo salvo em Cadernos.', 'success');
      });

      document.getElementById('calc-open-vis')?.addEventListener('click', () => {
        onOpenInVisualizer?.({
          title: rawAscii.slice(0, 22),
          exprAscii: rawAscii,
          exprLatex: rawLatex,
          xMin: -3, xMax: 3, yMin: -3, yMax: 3,
        });
      });
    }

    if (saveToHistory) {
      await addCalcHistory({
        operation: activeOp,
        exprAscii: rawAscii,
        exprLatex: rawLatex,
        pointX: x0,
        pointY: y0,
        resultLatex,
      });
      await renderHistory();
    }
  }

  root.querySelectorAll('[data-calc-op]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeOp = btn.getAttribute('data-calc-op');
      syncOpButtons();
      runCalculation(true);
    });
  });

  btnMathPopover?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = mathPopover.hidden;
    mathPopover.hidden = !open;
    btnMathPopover.classList.toggle('active', open);
    btnMathPopover.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#calc-math-popover') && !e.target.closest('#calc-btn-math-popover')) {
      if (mathPopover) mathPopover.hidden = true;
      btnMathPopover?.classList.remove('active');
      btnMathPopover?.setAttribute('aria-expanded', 'false');
    }
  });

  document.getElementById('calc-btn-vk')?.addEventListener('click', () => {
    if (window.mathVirtualKeyboard) {
      window.mathVirtualKeyboard.visible = !window.mathVirtualKeyboard.visible;
    }
    mathField?.focus();
  });

  document.getElementById('calc-math-chips')?.addEventListener('click', (e) => {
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

  document.getElementById('calc-btn-toggle-ascii')?.addEventListener('click', (e) => {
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

  document.getElementById('calc-btn-run')?.addEventListener('click', () => runCalculation(true));
  document.getElementById('calc-clear-history')?.addEventListener('click', async () => {
    await clearCalcHistory();
    await renderHistory();
  });
  document.getElementById('calc-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  mathField?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runCalculation(true);
    }
  });
  asciiInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCalculation(true);
    }
  });

  return {
    async refresh() {
      await renderHistory();
      if (!lastCalcResult) await runCalculation(false);
    },
  };
}
