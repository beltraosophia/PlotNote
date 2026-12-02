/**
 * Ponto de entrada do PlotNote: inicializa banco local (Dexie.js), tema, layout,
 * views (Início, Visualizador, Pontos Críticos, Lagrange, Calculadora, Cadernos,
 * Notas e Whiteboard), árvores recolhidas na barra lateral, busca Ctrl+K, atalhos,
 * motor SymPy e registro do Service Worker para uso offline.
 */

import { initDB, listFolders, listItems, onDBChange } from './core/db.js';
import { exportFullBackup } from './core/exporter.js';
import { initLayout, onLayoutResize, toggleInfoPanel, toggleSidebar } from './core/layout.js';
import { initCommandPalette } from './core/commandPalette.js';
import { initShortcuts } from './core/shortcuts.js';
import {
  addNewTab,
  closeTab,
  getActiveTab,
  getActiveView,
  getState,
  setActiveTab,
  setActiveView,
  subscribeState,
} from './core/state.js';
import { initTheme, onThemeChange, toggleTheme } from './core/theme.js';
import { loadPyodideAndSympy, onSympyStateChange } from './math/pyodideEngine.js';
import { refreshIcons } from './ui/icons.js';
import { showToast } from './ui/toast.js';
import { initTooltips } from './ui/tooltips.js';
import { createAnalyzerView } from './views/analyzer.js';
import { createCalculatorView } from './views/calculator.js';
import { createHomeView } from './views/home.js';
import { createLagrangeView } from './views/lagrange.js';
import { createNotebooksView } from './views/notebooks.js';
import { createNotesView } from './views/notes.js';
import { PRESET_CATEGORIES } from './views/presets.js';
import { createVisualizer } from './views/visualizer.js';
import { createWhiteboardView } from './views/whiteboard.js';

function renderPresetsTree(onPickPreset) {
  const container = document.getElementById('presets-tree');
  if (!container) return;

  const activePresetId = getActiveView() === 'visualizer' ? getActiveTab()?.presetId : null;
  container.replaceChildren();

  for (const cat of PRESET_CATEGORIES) {
    const group = document.createElement('div');
    const hasActive = cat.items.some((item) => item.id === activePresetId);
    group.className = `tree-group collapsed${hasActive ? ' has-active' : ''}`;
    group.setAttribute('data-cat-id', cat.id);

    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'tree-group-header';
    header.innerHTML = `
      <span class="tree-group-left">
        <i data-lucide="chevron-down" class="tree-chevron"></i>
        <span class="tree-dot" style="background:${cat.color};"></span>
        <span>${cat.title}</span>
      </span>
      <span class="tree-group-meta">
        <span class="tree-active-pip" style="background:${cat.color};" aria-hidden="true"></span>
        <span class="tree-count">${cat.items.length}</span>
      </span>
    `;

    header.addEventListener('click', () => {
      group.classList.toggle('collapsed');
    });

    const list = document.createElement('div');
    list.className = 'tree-children';

    for (const item of cat.items) {
      const leaf = document.createElement('button');
      leaf.type = 'button';
      leaf.className = `tree-leaf${activePresetId === item.id ? ' active' : ''}`;
      leaf.setAttribute('data-preset-id', item.id);

      const title = document.createElement('span');
      title.className = 'tree-leaf-title';
      title.textContent = item.title;

      const expr = document.createElement('span');
      expr.className = 'tree-leaf-expr';
      expr.textContent = item.exprAscii;

      leaf.append(title, expr);
      leaf.addEventListener('click', () => onPickPreset(item));
      list.appendChild(leaf);
    }

    group.append(header, list);
    container.appendChild(group);
  }

  refreshIcons(container);
}

async function renderFoldersTree({ onOpenFolder, onOpenItem }) {
  const container = document.getElementById('folders-tree');
  if (!container) return;

  const [folders, items] = await Promise.all([listFolders(), listItems()]);
  container.replaceChildren();

  if (!folders.length && !items.length) {
    const empty = document.createElement('p');
    empty.style.cssText = 'margin:4px 8px; font-size:12px; color:var(--text-muted);';
    empty.textContent = 'Sem pastas criadas.';
    container.appendChild(empty);
    return;
  }

  for (const folder of folders) {
    const folderItems = items.filter((it) => it.folderId === folder.id);
    const group = document.createElement('div');
    group.className = 'tree-group collapsed';

    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'tree-group-header';
    header.innerHTML = `
      <span class="tree-group-left">
        <i data-lucide="chevron-down" class="tree-chevron"></i>
        <span class="tree-dot" style="background:${folder.color || '#7B99D6'};"></span>
        <span>${folder.name}</span>
      </span>
      <span class="tree-count">${folderItems.length}</span>
    `;

    header.addEventListener('click', () => {
      group.classList.toggle('collapsed');
    });
    header.addEventListener('dblclick', () => onOpenFolder(folder.id));

    const list = document.createElement('div');
    list.className = 'tree-children';

    if (!folderItems.length) {
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'tree-leaf';
      openBtn.innerHTML = '<span class="tree-leaf-expr">Abrir pasta vazia</span>';
      openBtn.addEventListener('click', () => onOpenFolder(folder.id));
      list.appendChild(openBtn);
    } else {
      for (const it of folderItems) {
        const leaf = document.createElement('button');
        leaf.type = 'button';
        leaf.className = 'tree-leaf';
        const title = document.createElement('span');
        title.className = 'tree-leaf-title';
        title.textContent = it.title;
        const sub = document.createElement('span');
        sub.className = 'tree-leaf-expr';
        sub.textContent = it.type;
        leaf.append(title, sub);
        leaf.addEventListener('click', () => onOpenItem(it));
        list.appendChild(leaf);
      }
    }

    group.append(header, list);
    container.appendChild(group);
  }

  refreshIcons(container);
}

function renderTabsBar() {
  const bar = document.getElementById('tabs-bar');
  const breadcrumb = document.getElementById('breadcrumb-tab-title');
  if (!bar) return;

  const { tabs, activeTabId } = getState();
  const active = getActiveTab();
  if (breadcrumb && active) {
    breadcrumb.textContent = active.title;
  }

  bar.replaceChildren();

  for (const tab of tabs) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.role = 'tab';
    pill.className = `tab-pill${tab.id === activeTabId ? ' active' : ''}`;
    pill.setAttribute('aria-selected', String(tab.id === activeTabId));

    const titleSpan = document.createElement('span');
    titleSpan.className = 'tab-title';
    titleSpan.textContent = tab.title;
    pill.appendChild(titleSpan);

    if (tabs.length > 1) {
      const closeBtn = document.createElement('span');
      closeBtn.className = 'tab-close';
      closeBtn.setAttribute('aria-label', `Fechar ${tab.title}`);
      closeBtn.innerHTML = '<i data-lucide="x" style="width:13px;height:13px;"></i>';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeTab(tab.id);
      });
      pill.appendChild(closeBtn);
    }

    pill.addEventListener('click', () => setActiveTab(tab.id));
    bar.appendChild(pill);
  }

  refreshIcons(bar);
}

function updatePresetHighlight() {
  const activePresetId = getActiveView() === 'visualizer' ? getActiveTab()?.presetId : null;
  document.querySelectorAll('#presets-tree .tree-group').forEach((groupEl) => {
    let containsActive = false;
    groupEl.querySelectorAll('[data-preset-id]').forEach((leafEl) => {
      const isMatch = Boolean(activePresetId && leafEl.getAttribute('data-preset-id') === activePresetId);
      leafEl.classList.toggle('active', isMatch);
      if (isMatch) containsActive = true;
    });
    groupEl.classList.toggle('has-active', containsActive);
  });
}

function syncViewShell(view, views) {
  const shell = document.getElementById('app-shell');
  if (shell) shell.setAttribute('data-view', view);

  const navMap = {
    home: 'nav-home',
    visualizer: 'nav-visualizer',
    analyzer: 'nav-analyzer',
    lagrange: 'nav-lagrange',
    calculator: 'nav-calculator',
    notebooks: 'nav-notebooks',
    whiteboard: 'nav-whiteboard',
  };

  Object.entries(navMap).forEach(([vKey, elId]) => {
    document.getElementById(elId)?.classList.toggle('active', view === vKey);
  });

  views.homeView.setActive(view === 'home');
  if (view === 'visualizer') views.visualizer.ensureMounted();
  if (view === 'analyzer') views.analyzerView.ensureMounted();
  if (view === 'lagrange') views.lagrangeView.ensureMounted();
  if (view === 'calculator') views.calculatorView.refresh();
  if (view === 'notebooks') views.notebooksView.refresh();
  if (view === 'whiteboard') views.whiteboardView.ensureMounted();

  updatePresetHighlight();
}

function updateSympyStatus(percent, message, status = 'loading') {
  const dot = document.getElementById('pyodide-dot');
  const text = document.getElementById('pyodide-status-text');
  const btn = document.getElementById('btn-load-sympy');
  const wrap = document.getElementById('pyodide-progress-wrap');
  const fill = document.getElementById('pyodide-progress-fill');

  if (dot) {
    dot.classList.remove('loading', 'ready');
    if (status === 'loading') dot.classList.add('loading');
    if (status === 'ready') dot.classList.add('ready');
  }

  if (text && message) text.textContent = message;

  if (wrap && fill) {
    wrap.hidden = status !== 'loading';
    fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  }

  if (btn) {
    if (status === 'ready') {
      btn.hidden = true;
      btn.textContent = '';
      btn.disabled = true;
    } else if (status === 'loading') {
      btn.hidden = false;
      btn.textContent = `${percent}%`;
      btn.disabled = true;
    } else {
      btn.hidden = false;
      btn.textContent = 'Carregar SymPy';
      btn.disabled = false;
    }
  }
}

async function handleLoadSympy() {
  try {
    await loadPyodideAndSympy((pct, msg) => updateSympyStatus(pct, msg, 'loading'));
    updateSympyStatus(100, 'SymPy pronto', 'ready');
    showToast('Motor simbólico SymPy carregado no navegador.', 'success');
  } catch (err) {
    updateSympyStatus(0, 'Nerdamer ativo', 'idle');
    showToast(err.message || 'Falha ao carregar SymPy.', 'error');
  }
}

function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const isSecure = window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecure) return;

  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
    // Registro silencioso caso indisponível no contexto
  });
}

async function bootstrap() {
  initTheme();
  initLayout();
  initTooltips();
  refreshIcons();
  await initDB();

  onSympyStateChange((st) => {
    updateSympyStatus(st.percent, st.message, st.status);
  });

  const onProgress = (pct, msg) => {
    updateSympyStatus(pct, msg, pct >= 100 ? 'ready' : 'loading');
  };

  let analyzerView = null;
  let lagrangeView = null;
  let calculatorView = null;
  let notebooksView = null;
  let notesView = null;
  let whiteboardView = null;

  const visualizer = createVisualizer({
    onSympyProgress: onProgress,
    onOpenStepByStep: (tab) => {
      setActiveView('analyzer');
      analyzerView?.loadFunction(tab.exprAscii, tab.exprLatex, {
        xMin: tab.xMin,
        xMax: tab.xMax,
        yMin: tab.yMin,
        yMax: tab.yMax,
      });
    },
  });

  const openPresetInVisualizer = (preset) => {
    setActiveView('visualizer');
    visualizer.openPreset(preset);
  };

  const openSavedItem = async (item) => {
    if (!item) return;
    if (item.type === 'note') {
      setActiveView('note');
      await notesView.openNote(item);
    } else if (item.type === 'whiteboard') {
      setActiveView('whiteboard');
      await whiteboardView.openWhiteboard(item);
    } else if (item.type === 'plot') {
      openPresetInVisualizer({
        id: null,
        title: item.title,
        ...item.payload,
      });
    } else if (item.type === 'calc') {
      openPresetInVisualizer({
        id: null,
        title: item.title,
        exprAscii: item.payload?.exprAscii || 'x^2 - y^2',
        exprLatex: item.payload?.exprLatex || 'x^2 - y^2',
        xMin: -3, xMax: 3, yMin: -3, yMax: 3,
      });
    }
  };

  analyzerView = createAnalyzerView({
    onOpenInVisualizer: (cfg) => openPresetInVisualizer({ id: null, ...cfg }),
    onExpandSidebar: () => toggleSidebar(false),
    onSympyProgress: onProgress,
  });

  lagrangeView = createLagrangeView({
    onExpandSidebar: () => toggleSidebar(false),
    onSympyProgress: onProgress,
  });

  calculatorView = createCalculatorView({
    onOpenInVisualizer: (cfg) => openPresetInVisualizer({ id: null, ...cfg }),
    onExpandSidebar: () => toggleSidebar(false),
  });

  notebooksView = createNotebooksView({
    onOpenItem: openSavedItem,
    onExpandSidebar: () => toggleSidebar(false),
  });

  notesView = createNotesView({
    onBackToNotebooks: async (folderId) => {
      setActiveView('notebooks');
      await notebooksView.openFolder(folderId);
    },
    onOpenInVisualizer: (cfg) => openPresetInVisualizer({ id: null, ...cfg }),
    onExpandSidebar: () => toggleSidebar(false),
    getActivePlotSnapshot: () => visualizer.getActivePlotSnapshot(),
  });

  whiteboardView = createWhiteboardView({
    onBackToNotebooks: async (folderId) => {
      setActiveView('notebooks');
      await notebooksView.openFolder(folderId);
    },
    onOpenNote: async (note) => {
      setActiveView('note');
      await notesView.openNote(note);
    },
    onOpenPlot: (plot) => openPresetInVisualizer({ id: null, ...plot }),
    onExpandSidebar: () => toggleSidebar(false),
  });

  let openPaletteFn = () => {};

  const homeView = createHomeView({
    onOpenVisualizer: () => setActiveView('visualizer'),
    onOpenAnalyzer: () => setActiveView('analyzer'),
    onOpenLagrange: () => setActiveView('lagrange'),
    onSelectPreset: openPresetInVisualizer,
    onOpenPalette: () => openPaletteFn(),
    onExpandSidebar: () => toggleSidebar(false),
  });

  const viewsBundle = {
    homeView,
    visualizer,
    analyzerView,
    lagrangeView,
    calculatorView,
    notebooksView,
    notesView,
    whiteboardView,
  };

  const refreshFoldersSidebar = () => renderFoldersTree({
    onOpenFolder: async (folderId) => {
      setActiveView('notebooks');
      await notebooksView.openFolder(folderId);
    },
    onOpenItem: openSavedItem,
  });

  renderPresetsTree(openPresetInVisualizer);
  await refreshFoldersSidebar();
  renderTabsBar();
  syncViewShell(getActiveView(), viewsBundle);

  onDBChange(() => {
    refreshFoldersSidebar();
    if (getActiveView() === 'notebooks') notebooksView.refresh();
  });

  subscribeState((_, reason) => {
    renderTabsBar();
    if (reason === 'view-change') {
      syncViewShell(getActiveView(), viewsBundle);
    } else {
      updatePresetHighlight();
    }
  });

  onThemeChange(() => {
    homeView.refreshTheme();
    visualizer.refreshTheme();
    lagrangeView.refreshTheme();
    notesView.refreshTheme();
    whiteboardView.refreshTheme();
  });

  onLayoutResize(() => {
    const view = getActiveView();
    if (view === 'visualizer') visualizer.resizePlots();
    else if (view === 'lagrange') lagrangeView.resizePlots();
    else if (view === 'whiteboard') whiteboardView.resize();
    else if (view === 'home') homeView.resize();
  });

  document.getElementById('nav-home')?.addEventListener('click', () => setActiveView('home'));
  document.getElementById('btn-brand-home')?.addEventListener('click', () => setActiveView('home'));
  document.getElementById('nav-visualizer')?.addEventListener('click', () => setActiveView('visualizer'));
  document.getElementById('nav-analyzer')?.addEventListener('click', () => setActiveView('analyzer'));
  document.getElementById('nav-lagrange')?.addEventListener('click', () => setActiveView('lagrange'));
  document.getElementById('nav-calculator')?.addEventListener('click', () => setActiveView('calculator'));
  document.getElementById('nav-notebooks')?.addEventListener('click', () => setActiveView('notebooks'));
  document.getElementById('nav-whiteboard')?.addEventListener('click', () => setActiveView('whiteboard'));

  document.getElementById('btn-toggle-theme')?.addEventListener('click', toggleTheme);
  document.getElementById('btn-new-tab')?.addEventListener('click', () => {
    setActiveView('visualizer');
    addNewTab();
  });
  document.getElementById('btn-load-sympy')?.addEventListener('click', handleLoadSympy);

  const palette = initCommandPalette({
    goHome: () => setActiveView('home'),
    goVisualizer: () => setActiveView('visualizer'),
    goAnalyzer: () => setActiveView('analyzer'),
    goLagrange: () => setActiveView('lagrange'),
    goCalculator: () => setActiveView('calculator'),
    goNotebooks: () => setActiveView('notebooks'),
    goWhiteboard: () => setActiveView('whiteboard'),
    openSavedFolder: async (folderId) => {
      setActiveView('notebooks');
      await notebooksView.openFolder(folderId);
    },
    openSavedItem,
    exportBackup: async () => {
      try {
        const res = await exportFullBackup();
        showToast(`Backup exportado em ${res.format.toUpperCase()} (${res.count} itens).`, 'success');
      } catch (err) {
        showToast(err.message || 'Falha ao exportar backup.', 'error');
      }
    },
    newTab: () => {
      setActiveView('visualizer');
      addNewTab();
    },
    toggleTheme,
    toggleSidebar: () => toggleSidebar(),
    toggleInfoPanel: () => toggleInfoPanel(),
    setViewMode: (m) => {
      setActiveView('visualizer');
      visualizer.setViewMode(m);
    },
    toggleGradient: () => {
      setActiveView('visualizer');
      visualizer.toggleGradient();
    },
    loadSympy: handleLoadSympy,
    openPreset: openPresetInVisualizer,
  });
  openPaletteFn = palette.open;

  initShortcuts({
    openPalette: palette.open,
    closePalette: palette.close,
    goHome: () => setActiveView('home'),
    goVisualizer: () => setActiveView('visualizer'),
    goAnalyzer: () => setActiveView('analyzer'),
    goLagrange: () => setActiveView('lagrange'),
    goCalculator: () => setActiveView('calculator'),
    goNotebooks: () => setActiveView('notebooks'),
    goWhiteboard: () => setActiveView('whiteboard'),
    toggleSidebar: () => toggleSidebar(),
    toggleInfoPanel: () => toggleInfoPanel(),
    toggleTheme,
    newTab: () => {
      setActiveView('visualizer');
      addNewTab();
    },
    plotActive: () => {
      if (getActiveView() === 'visualizer') visualizer.plotActive();
    },
  });

  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
