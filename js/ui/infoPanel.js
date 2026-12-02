/**
 * Painel direito de informações matemáticas: resumo da função, derivadas parciais
 * em lista compacta, pontos críticos com valores exatos e decimais, avisos de busca
 * incompleta, ponto inspecionado e propriedades.
 */

import { formatExactDecimal } from '../math/criticalAnalyzer.js';
import { getActiveTab } from '../core/state.js';
import { refreshIcons } from './icons.js';
import { katexHtml } from './katexRender.js';

function fmt(val, digits = 3) {
  if (!Number.isFinite(val)) return '—';
  const rounded = Math.abs(val) < 1e-6 ? 0 : val;
  return Number(rounded.toFixed(digits)).toString();
}

const TAG_CLASS = {
  max: 'tag-max',
  min: 'tag-min',
  saddle: 'tag-saddle',
  inconclusive: 'tag-inconclusive',
};

export function renderInfoPanel({ onSelectCriticalPoint, onOpenStepByStep }) {
  const container = document.getElementById('info-panel-body');
  if (!container) return;

  const tab = getActiveTab();
  if (!tab || !tab.analysis || !tab.analysis.ok) {
    container.innerHTML = `
      <div class="info-section">
        <div class="info-section-title"><span>Resumo</span></div>
        <p style="margin:0; font-size:12.5px; color:var(--text-secondary);">
          Informe uma função válida <strong>f(x, y)</strong> para visualizar derivadas parciais, Hessiana e pontos críticos.
        </p>
      </div>
    `;
    return;
  }

  const a = tab.analysis;
  const meta = tab.criticalMeta || {
    method: 'numerical',
    isApproximate: true,
    mayBeIncomplete: true,
    warnings: [],
    parametricFamilies: [],
    outsideBoundsCount: 0,
    solvingSympy: false,
  };
  const cps = (tab.criticalPoints || []).filter((cp) => cp.inBounds !== false);
  const counts = { max: 0, min: 0, saddle: 0, inconclusive: 0 };
  for (const cp of cps) counts[cp.type] = (counts[cp.type] || 0) + 1;

  const summaryTags = [];
  if (counts.max) summaryTags.push(`<span class="tag tag-max">${counts.max} Máximo${counts.max > 1 ? 's' : ''}</span>`);
  if (counts.min) summaryTags.push(`<span class="tag tag-min">${counts.min} Mínimo${counts.min > 1 ? 's' : ''}</span>`);
  if (counts.saddle) summaryTags.push(`<span class="tag tag-saddle">${counts.saddle} Sela${counts.saddle > 1 ? 's' : ''}</span>`);
  if (counts.inconclusive) summaryTags.push(`<span class="tag tag-inconclusive">${counts.inconclusive} Inconclusivo${counts.inconclusive > 1 ? 's' : ''}</span>`);
  if (!summaryTags.length) summaryTags.push('<span class="tag tag-neutral">Sem críticos na janela</span>');

  let methodPill = '<span class="tag tag-min">Exato (SymPy)</span>';
  if (meta.solvingSympy) {
    methodPill = '<span class="tag tag-neutral">Calculando SymPy…</span>';
  } else if (meta.isApproximate) {
    methodPill = '<span class="tag tag-max">Aproximado</span>';
  }

  const warningsList = [...(meta.warnings || [])];
  if (meta.outsideBoundsCount > 0) {
    warningsList.push(`Há ${meta.outsideBoundsCount} ponto(s) crítico(s) fora da janela [${tab.xMin}, ${tab.xMax}] × [${tab.yMin}, ${tab.yMax}].`);
  }

  const warnHtml = warningsList.length
    ? `
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${warningsList.map((w) => `
          <div class="notice-banner" style="padding:8px 10px; font-size:11.5px; border-radius:12px;">
            <i data-lucide="alert-triangle" style="width:14px;height:14px;"></i>
            <span>${w}</span>
          </div>
        `).join('')}
      </div>
    `
    : '';

  const famHtml = meta.parametricFamilies?.length
    ? `<div class="katex-box">${meta.parametricFamilies.map((f) => katexHtml(f)).join('<br>')}</div>`
    : '';

  const cpHtml = cps.length
    ? cps.map((cp) => {
        const selected = tab.selectedPointId === cp.id ? ' selected' : '';
        const xFmt = formatExactDecimal(cp.xLatex, cp.x, 3);
        const yFmt = formatExactDecimal(cp.yLatex, cp.y, 3);
        const fFmt = formatExactDecimal(cp.zLatex, cp.z, 3);
        const dFmt = formatExactDecimal(cp.dLatex, cp.D, 3);
        const coords = katexHtml(`(${xFmt.displayLatex},\\; ${yFmt.displayLatex})`);

        return `
          <button type="button" class="cp-item${selected}" data-cp-id="${cp.id}">
            <div class="cp-top">
              <span class="cp-coords">${coords}</span>
              <span class="tag ${TAG_CLASS[cp.type] || 'tag-neutral'}">${cp.label}</span>
            </div>
            <div class="cp-meta">
              <span>f = ${katexHtml(fFmt.displayLatex)}</span>
              <span>D = ${katexHtml(dFmt.displayLatex)}</span>
            </div>
          </button>
        `;
      }).join('')
    : '<p style="margin:0; font-size:12px; color:var(--text-muted);">Nenhum ponto estacionário isolado na janela visível.</p>';

  const insp = tab.inspectedPoint;
  const inspectedHtml = insp
    ? `
      <div class="info-section">
        <div class="info-section-title"><span>Ponto Inspecionado (2D)</span></div>
        <div class="props-table">
          <div class="prop-row"><span class="prop-key">Coordenadas</span><span class="prop-val mono">(${fmt(insp.x)}, ${fmt(insp.y)})</span></div>
          <div class="prop-row"><span class="prop-key">f(x₀, y₀)</span><span class="prop-val mono">${fmt(insp.z)}</span></div>
          <div class="prop-row"><span class="prop-key">∇f(x₀, y₀)</span><span class="prop-val mono">(${fmt(insp.gx)}, ${fmt(insp.gy)})</span></div>
          <div class="prop-row"><span class="prop-key">‖∇f‖</span><span class="prop-val mono">${fmt(insp.norm)}</span></div>
        </div>
        <p style="margin:2px 0 0; font-size:11.5px; color:var(--text-muted); line-height:1.45;">
          O vetor gradiente ∇f aponta na direção de maior crescimento de f e é ortogonal à curva de nível em (x₀, y₀).
        </p>
      </div>
    `
    : '';

  const sympyFx = tab.sympyData?.fxLatex || a.fx.latex;
  const sympyFy = tab.sympyData?.fyLatex || a.fy.latex;
  const sympyFxx = tab.sympyData?.fxxLatex || a.fxx.latex;
  const sympyFyy = tab.sympyData?.fyyLatex || a.fyy.latex;
  const sympyFxy = tab.sympyData?.fxyLatex || a.fxy.latex;
  const sympyD = tab.sympyData?.dLatex || a.hessianD.latex;

  container.innerHTML = `
    <div class="info-section">
      <div class="info-section-title"><span>Função e Domínio</span></div>
      <div class="katex-box">${katexHtml(`f(x,y) = ${a.exprLatex}`)}</div>
      <div style="font-size:12px; color:var(--text-secondary);">
        <strong>Domínio natural:</strong> ${a.domainDescription}
      </div>
      <div class="tags-row">${summaryTags.join('')}</div>
    </div>

    <div class="info-section">
      <div class="info-section-title"><span>Derivadas Parciais e Hessiana</span></div>
      <div class="deriv-list">
        <div class="deriv-row"><span class="deriv-label">fₓ</span><span>${katexHtml(sympyFx)}</span></div>
        <div class="deriv-row"><span class="deriv-label">fᵧ</span><span>${katexHtml(sympyFy)}</span></div>
        <div class="deriv-row"><span class="deriv-label">∇f</span><span>${katexHtml(`\\left(${sympyFx},\\; ${sympyFy}\\right)`)}</span></div>
        <div class="deriv-row"><span class="deriv-label">fₓₓ</span><span>${katexHtml(sympyFxx)}</span></div>
        <div class="deriv-row"><span class="deriv-label">fᵧᵧ</span><span>${katexHtml(sympyFyy)}</span></div>
        <div class="deriv-row"><span class="deriv-label">fₓᵧ</span><span>${katexHtml(sympyFxy)}</span></div>
        <div class="deriv-row"><span class="deriv-label">D</span><span>${katexHtml(sympyD)}</span></div>
      </div>
    </div>

    <div class="info-section">
      <div class="info-section-title">
        <span>Pontos Críticos (${cps.length})</span>
        ${methodPill}
      </div>
      ${warnHtml}
      ${famHtml}
      <div class="cp-list">${cpHtml}</div>
      <button id="btn-open-stepbystep" class="chip-btn" type="button" style="align-self:flex-start; margin-top:2px;">
        Ver passo a passo no Analisador
      </button>
    </div>

    ${inspectedHtml}

    <div class="info-section">
      <div class="info-section-title"><span>Propriedades</span></div>
      <div class="props-table">
        <div class="prop-row"><span class="prop-key">Tipo</span><span class="prop-val">Função de 2 variáveis</span></div>
        <div class="prop-row"><span class="prop-key">Janela x</span><span class="prop-val mono">[${tab.xMin}, ${tab.xMax}]</span></div>
        <div class="prop-row"><span class="prop-key">Janela y</span><span class="prop-val mono">[${tab.yMin}, ${tab.yMax}]</span></div>
        <div class="prop-row"><span class="prop-key">Curvas de nível</span><span class="prop-val">${tab.contourCount}</span></div>
        <div class="prop-row"><span class="prop-key">Malha</span><span class="prop-val">${tab.resolution}×${tab.resolution}</span></div>
        <div class="prop-row"><span class="prop-key">Método</span><span class="prop-val">${meta.solvingSympy ? 'Nerdamer → SymPy' : (meta.method === 'sympy' ? 'SymPy' : 'Numérico aprox.')}</span></div>
      </div>
    </div>
  `;

  refreshIcons(container);

  container.querySelectorAll('[data-cp-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-cp-id');
      onSelectCriticalPoint?.(id);
    });
  });

  document.getElementById('btn-open-stepbystep')?.addEventListener('click', () => {
    onOpenStepByStep?.(tab);
  });
}
