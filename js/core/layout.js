/**
 * Controle de recolhimento e redimensionamento por arraste dos painéis
 * (barra lateral, painel de informações e divisor 3D/2D).
 */

const KEY_SIDEBAR_COLLAPSED = 'plotnote.sidebarCollapsed';
const KEY_INFO_COLLAPSED = 'plotnote.infoCollapsed';
const KEY_SIDEBAR_W = 'plotnote.sidebarWidth';
const KEY_INFO_W = 'plotnote.infoWidth';
const KEY_SPLIT_RATIO = 'plotnote.splitRatio';

const resizeListeners = new Set();

export function onLayoutResize(fn) {
  resizeListeners.add(fn);
  return () => resizeListeners.delete(fn);
}

function emitResize() {
  for (const fn of resizeListeners) fn();
}

function loadBool(key, fallback = false) {
  try {
    const v = localStorage.getItem(key);
    if (v === 'true') return true;
    if (v === 'false') return false;
  } catch {
    // Sem armazenamento disponível
  }
  return fallback;
}

function saveVal(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {
    // Sem armazenamento disponível
  }
}

export function toggleSidebar(forceState) {
  const shell = document.getElementById('app-shell');
  if (!shell) return;
  const collapsed = typeof forceState === 'boolean'
    ? forceState
    : !shell.classList.contains('sidebar-collapsed');
  shell.classList.toggle('sidebar-collapsed', collapsed);
  saveVal(KEY_SIDEBAR_COLLAPSED, collapsed);
  window.setTimeout(emitResize, 240);
}

export function toggleInfoPanel(forceState) {
  const shell = document.getElementById('app-shell');
  if (!shell) return;
  const collapsed = typeof forceState === 'boolean'
    ? forceState
    : !shell.classList.contains('info-collapsed');
  shell.classList.toggle('info-collapsed', collapsed);
  saveVal(KEY_INFO_COLLAPSED, collapsed);
  window.setTimeout(emitResize, 240);
}

function bindHorizontalHandle(handleEl, onDrag) {
  if (!handleEl) return;

  handleEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    document.body.classList.add('is-resizing');
    handleEl.classList.add('active');

    const startX = e.clientX;
    const handlePointerMove = (moveEvent) => {
      onDrag(moveEvent.clientX - startX, moveEvent.clientX);
      emitResize();
    };

    const handlePointerUp = () => {
      document.body.classList.remove('is-resizing');
      handleEl.classList.remove('active');
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      emitResize();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  });
}

export function initLayout() {
  const root = document.documentElement;
  const shell = document.getElementById('app-shell');
  const sidebar = document.getElementById('sidebar');
  const infoPanel = document.getElementById('info-panel');
  const plotsSplit = document.getElementById('plots-split');

  // Restaura preferências salvas
  if (loadBool(KEY_SIDEBAR_COLLAPSED, false)) {
    shell?.classList.add('sidebar-collapsed');
  }
  if (loadBool(KEY_INFO_COLLAPSED, false)) {
    shell?.classList.add('info-collapsed');
  }

  try {
    const sw = Number(localStorage.getItem(KEY_SIDEBAR_W));
    if (sw >= 220 && sw <= 360) root.style.setProperty('--sidebar-w', `${sw}px`);
    const iw = Number(localStorage.getItem(KEY_INFO_W));
    if (iw >= 260 && iw <= 440) root.style.setProperty('--info-w', `${iw}px`);
    const sr = Number(localStorage.getItem(KEY_SPLIT_RATIO));
    if (sr >= 30 && sr <= 70 && plotsSplit) plotsSplit.style.setProperty('--split-ratio', `${sr}`);
  } catch {
    // Mantém padrões CSS
  }

  // Arraste da barra lateral esquerda
  const leftHandle = document.getElementById('resize-left');
  let startSidebarW = 268;
  leftHandle?.addEventListener('pointerdown', () => {
    startSidebarW = sidebar?.getBoundingClientRect().width || 268;
  });
  bindHorizontalHandle(leftHandle, (dx) => {
    const next = Math.max(220, Math.min(360, startSidebarW + dx));
    root.style.setProperty('--sidebar-w', `${Math.round(next)}px`);
    saveVal(KEY_SIDEBAR_W, Math.round(next));
  });

  // Arraste do painel direito de informações
  const rightHandle = document.getElementById('resize-right');
  let startInfoW = 328;
  rightHandle?.addEventListener('pointerdown', () => {
    startInfoW = infoPanel?.getBoundingClientRect().width || 328;
  });
  bindHorizontalHandle(rightHandle, (dx) => {
    const next = Math.max(260, Math.min(440, startInfoW - dx));
    root.style.setProperty('--info-w', `${Math.round(next)}px`);
    saveVal(KEY_INFO_W, Math.round(next));
  });

  // Arraste entre gráfico 3D e curvas de nível 2D
  const plotsHandle = document.getElementById('resize-plots');
  bindHorizontalHandle(plotsHandle, (_, clientX) => {
    if (!plotsSplit) return;
    const rect = plotsSplit.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(30, Math.min(70, ((clientX - rect.left) / rect.width) * 100));
    plotsSplit.style.setProperty('--split-ratio', pct.toFixed(1));
    saveVal(KEY_SPLIT_RATIO, pct.toFixed(1));
  });

  // Botões de recolher/expandir
  document.getElementById('btn-collapse-sidebar')?.addEventListener('click', () => toggleSidebar(true));
  document.getElementById('btn-expand-sidebar')?.addEventListener('click', () => toggleSidebar(false));
  document.getElementById('btn-collapse-info')?.addEventListener('click', () => toggleInfoPanel(true));
  document.getElementById('btn-toggle-info')?.addEventListener('click', () => toggleInfoPanel());

  document.getElementById('btn-dismiss-mobile')?.addEventListener('click', () => {
    document.getElementById('mobile-notice')?.classList.add('dismissed');
  });

  // ResizeObserver garante que os gráficos Plotly acompanhem qualquer mudança de largura
  const workspace = document.getElementById('workspace');
  if (workspace && typeof ResizeObserver !== 'undefined') {
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(emitResize);
    });
    observer.observe(workspace);
  }
}
