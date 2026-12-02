/**
 * View da Tela Inicial minimalista do PlotNote:
 * busca rápida (Ctrl+K), título serifado, cartão principal com pré-visualização
 * 3D animada da sela cúbica e grade de cartões dos exemplos de Cálculo II.
 */

import { isDarkTheme } from '../core/theme.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml } from '../ui/katexRender.js';
import { findPresetById, getAllPresets } from './presets.js';
import { createRotatingSurfacePreview, renderSurfaceThumbnail } from './surfacePreview.js';

export function createHomeView({
  onOpenVisualizer,
  onOpenAnalyzer,
  onOpenLagrange,
  onSelectPreset,
  onOpenPalette,
  onExpandSidebar,
}) {
  const container = document.getElementById('home-view');
  if (!container) {
    return { setActive: () => {}, refreshTheme: () => {}, resize: () => {} };
  }

  const heroPresetBase = findPresetById('sela-cubica') || getAllPresets()[0];
  const heroPreset = {
    ...heroPresetBase,
    previewBounds: { xMin: -1.55, xMax: 1.55, yMin: -1.55, yMax: 1.55 },
  };
  const presets = getAllPresets();

  const cardsHtml = presets.map((preset) => `
    <button type="button" class="preset-card" data-home-preset="${preset.id}">
      <div class="preset-thumb-wrap">
        <canvas class="preset-thumb-canvas" data-thumb-id="${preset.id}" aria-hidden="true"></canvas>
      </div>
      <div class="preset-card-body">
        <span class="preset-category">
          <span class="preset-category-dot" style="background:${preset.categoryColor};"></span>
          <span>${preset.categoryTitle}</span>
        </span>
        <span class="preset-card-title">${preset.title}</span>
        <span class="preset-formula">${katexHtml(`f(x,y) = ${preset.exprLatex}`)}</span>
      </div>
    </button>
  `).join('');

  container.innerHTML = `
    <div class="home-container">
      <div class="home-top-row">
        <button id="btn-home-expand-sidebar" class="btn-icon" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
          <i data-lucide="panel-left-open"></i>
        </button>

        <button id="btn-home-search" class="home-search-bar" type="button" aria-label="Buscar funções, exemplos ou comandos">
          <span class="home-search-left">
            <i data-lucide="search"></i>
            <span>Buscar funções, exemplos ou comandos...</span>
          </span>
          <span class="kbd-badge">Ctrl+K</span>
        </button>
      </div>

      <header class="home-header">
        <h1 class="home-title">Máximos e Mínimos</h1>
        <p class="home-subtitle">
          Explore superfícies de duas variáveis f(x, y), curvas de nível, vetor gradiente e classificação de pontos críticos pelo Teste da Hessiana diretamente no navegador.
        </p>
      </header>

      <section class="home-hero" aria-label="Pré-visualização do visualizador 3D">
        <div class="home-hero-copy">
          <span class="home-eyebrow">
            <span class="home-eyebrow-dot"></span>
            <span>Superfície 3D · Cálculo II</span>
          </span>

          <h2 class="home-hero-heading">
            Visualize extremos e <em>pontos críticos</em> em tempo real
          </h2>

          <p class="home-hero-desc">
            Digite qualquer função de duas variáveis, ajuste o domínio e inspecione derivadas parciais, matriz Hessiana e vetores gradiente lado a lado.
          </p>

          <div class="home-hero-meta">
            <span>Em destaque: <strong>${heroPreset.title}</strong></span>
            <span>·</span>
            <span>${katexHtml(`z = ${heroPreset.exprLatex}`)}</span>
          </div>

          <div class="home-hero-actions" style="flex-wrap:wrap;">
            <button id="btn-home-open-visualizer" class="btn-primary home-cta" type="button">
              <span>Abrir visualizador</span>
              <i data-lucide="arrow-right"></i>
            </button>
            <button id="btn-home-open-analyzer" class="btn-secondary" type="button" style="height:44px; padding:0 16px; border-radius:999px;">
              <span>Pontos críticos</span>
            </button>
            <button id="btn-home-open-lagrange" class="btn-secondary" type="button" style="height:44px; padding:0 16px; border-radius:999px;">
              <span>Lagrange</span>
            </button>
          </div>
        </div>

        <div class="home-hero-stage">
          <canvas id="home-hero-canvas" aria-label="Superfície 3D interativa da sela cúbica"></canvas>
        </div>
      </section>

      <section class="home-examples" aria-label="Exemplos de Cálculo II">
        <div class="home-examples-header">
          <h2 class="home-examples-title">Exemplos de Cálculo II</h2>
          <p class="home-examples-hint">Selecione uma função para abrir no visualizador</p>
        </div>
        <div class="home-presets-grid">
          ${cardsHtml}
        </div>
      </section>
    </div>
  `;

  refreshIcons(container);

  document.getElementById('btn-home-search')?.addEventListener('click', () => onOpenPalette?.());
  document.getElementById('btn-home-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());
  document.getElementById('btn-home-open-visualizer')?.addEventListener('click', () => onOpenVisualizer?.());
  document.getElementById('btn-home-open-analyzer')?.addEventListener('click', () => onOpenAnalyzer?.());
  document.getElementById('btn-home-open-lagrange')?.addEventListener('click', () => onOpenLagrange?.());

  container.querySelectorAll('[data-home-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-home-preset');
      const preset = findPresetById(id);
      if (preset) onSelectPreset?.(preset);
    });
  });

  const heroCanvas = document.getElementById('home-hero-canvas');
  const heroPreview = createRotatingSurfacePreview(heroCanvas, heroPreset, {
    isDark: isDarkTheme(),
  });

  function renderAllThumbnails() {
    const dark = isDarkTheme();
    container.querySelectorAll('[data-thumb-id]').forEach((canvas) => {
      const id = canvas.getAttribute('data-thumb-id');
      const preset = findPresetById(id);
      if (preset) renderSurfaceThumbnail(canvas, preset, dark);
    });
  }

  let isActive = true;
  heroPreview.start();
  window.requestAnimationFrame(renderAllThumbnails);

  document.addEventListener('visibilitychange', () => {
    if (!isActive) return;
    if (document.hidden) heroPreview.stop();
    else heroPreview.start();
  });

  if (typeof ResizeObserver !== 'undefined') {
    let rafResize = 0;
    const obs = new ResizeObserver(() => {
      if (!isActive) return;
      window.cancelAnimationFrame(rafResize);
      rafResize = window.requestAnimationFrame(() => {
        heroPreview.resize();
        renderAllThumbnails();
      });
    });
    obs.observe(container);
  }

  return {
    setActive(visible) {
      isActive = Boolean(visible);
      if (isActive) {
        window.requestAnimationFrame(() => {
          heroPreview.start();
          renderAllThumbnails();
        });
      } else {
        heroPreview.stop();
      }
    },
    refreshTheme() {
      const dark = isDarkTheme();
      heroPreview.setDark(dark);
      renderAllThumbnails();
    },
    resize() {
      if (!isActive) return;
      heroPreview.resize();
      renderAllThumbnails();
    },
  };
}
