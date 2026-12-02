/**
 * Paleta de comandos e busca instantânea (Ctrl+K) sobre exemplos de Cálculo II e ações.
 */

import { searchWorkspace } from './db.js';
import { getAllPresets } from '../views/presets.js';

export function initCommandPalette(handlers) {
  const backdrop = document.getElementById('command-palette');
  const input = document.getElementById('palette-input');
  const listEl = document.getElementById('palette-list');
  const openBtn = document.getElementById('btn-open-palette');

  if (!backdrop || !input || !listEl) {
    return { open: () => {}, close: () => {} };
  }

  let activeIdx = 0;
  let filteredItems = [];

  function buildItems() {
    const commandActions = [
      {
        id: 'cmd-home',
        title: 'Ir para a tela inicial',
        sub: 'Alt+H',
        run: () => handlers.goHome(),
      },
      {
        id: 'cmd-visualizer',
        title: 'Abrir visualizador 3D',
        sub: 'Alt+V',
        run: () => handlers.goVisualizer(),
      },
      {
        id: 'cmd-analyzer',
        title: 'Analisador de pontos críticos (Teste da Hessiana)',
        sub: 'Alt+A',
        run: () => handlers.goAnalyzer(),
      },
      {
        id: 'cmd-lagrange',
        title: 'Multiplicadores de Lagrange',
        sub: 'Alt+L',
        run: () => handlers.goLagrange(),
      },
      {
        id: 'cmd-calculator',
        title: 'Calculadora simbólica e numérica',
        sub: 'Alt+C',
        run: () => handlers.goCalculator(),
      },
      {
        id: 'cmd-notebooks',
        title: 'Cadernos e pastas',
        sub: 'Alt+F',
        run: () => handlers.goNotebooks(),
      },
      {
        id: 'cmd-whiteboard',
        title: 'Whiteboard livre',
        sub: 'Alt+W',
        run: () => handlers.goWhiteboard(),
      },
      {
        id: 'cmd-backup',
        title: 'Exportar backup completo (JSON/ZIP)',
        sub: 'Dados locais',
        run: () => handlers.exportBackup(),
      },
      {
        id: 'cmd-new-tab',
        title: 'Nova aba do visualizador',
        sub: 'Alt+N',
        run: () => handlers.newTab(),
      },
      {
        id: 'cmd-theme',
        title: 'Alternar tema claro / escuro',
        sub: 'Alt+T',
        run: () => handlers.toggleTheme(),
      },
      {
        id: 'cmd-split',
        title: 'Layout dividido (3D + 2D)',
        sub: 'Visualizador',
        run: () => handlers.setViewMode('split'),
      },
      {
        id: 'cmd-3d',
        title: 'Focar superfície 3D',
        sub: 'Visualizador',
        run: () => handlers.setViewMode('3d'),
      },
      {
        id: 'cmd-2d',
        title: 'Focar curvas de nível 2D',
        sub: 'Visualizador',
        run: () => handlers.setViewMode('2d'),
      },
      {
        id: 'cmd-grad',
        title: 'Alternar campo de vetores gradiente ∇f',
        sub: 'Curvas de nível',
        run: () => handlers.toggleGradient(),
      },
      {
        id: 'cmd-sidebar',
        title: 'Recolher / expandir barra lateral',
        sub: 'Ctrl+B',
        run: () => handlers.toggleSidebar(),
      },
      {
        id: 'cmd-info',
        title: 'Recolher / expandir painel de informações',
        sub: 'Ctrl+I',
        run: () => handlers.toggleInfoPanel(),
      },
      {
        id: 'cmd-sympy',
        title: 'Carregar motor simbólico SymPy (Pyodide)',
        sub: 'Cálculo simbólico',
        run: () => handlers.loadSympy(),
      },
    ];

    const presetItems = getAllPresets().map((preset) => ({
      id: `preset-${preset.id}`,
      title: preset.title,
      sub: `${preset.categoryTitle} · ${preset.exprAscii}`,
      run: () => handlers.openPreset(preset),
    }));

    return [...commandActions, ...presetItems];
  }

  let renderSeq = 0;

  async function renderList() {
    const seq = ++renderSeq;
    const query = input.value.trim().toLowerCase();
    const all = buildItems();

    let workspaceResults = [];
    if (query || handlers.openSavedItem) {
      try {
        const { folders, items } = await searchWorkspace(query);
        workspaceResults = [
          ...folders.slice(0, 6).map((f) => ({
            id: `db-fld-${f.id}`,
            title: f.name,
            sub: 'Pasta em Cadernos',
            run: () => handlers.openSavedFolder?.(f.id),
          })),
          ...items.slice(0, 12).map((it) => ({
            id: `db-it-${it.id}`,
            title: it.title,
            sub: `${it.type} · Cadernos`,
            run: () => handlers.openSavedItem?.(it),
          })),
        ];
      } catch {
        workspaceResults = [];
      }
    }

    if (seq !== renderSeq) return;

    const matchedBuiltins = query
      ? all.filter((item) =>
          item.title.toLowerCase().includes(query) ||
          item.sub.toLowerCase().includes(query)
        )
      : all;

    filteredItems = [...workspaceResults, ...matchedBuiltins];

    activeIdx = Math.min(activeIdx, Math.max(0, filteredItems.length - 1));
    listEl.replaceChildren();

    if (!filteredItems.length) {
      const empty = document.createElement('div');
      empty.className = 'palette-empty';
      empty.textContent = 'Nenhum comando ou exemplo correspondente.';
      listEl.appendChild(empty);
      return;
    }

    filteredItems.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `palette-item${idx === activeIdx ? ' active' : ''}`;

      const main = document.createElement('div');
      main.className = 'palette-item-main';
      const title = document.createElement('span');
      title.className = 'palette-item-title';
      title.textContent = item.title;
      main.appendChild(title);

      const sub = document.createElement('span');
      sub.className = 'palette-item-sub';
      sub.textContent = item.sub;

      btn.appendChild(main);
      btn.appendChild(sub);

      btn.addEventListener('mouseenter', () => {
        activeIdx = idx;
        updateActiveClass();
      });

      btn.addEventListener('click', () => {
        close();
        item.run();
      });

      listEl.appendChild(btn);
    });
  }

  function updateActiveClass() {
    const rows = listEl.querySelectorAll('.palette-item');
    rows.forEach((row, i) => row.classList.toggle('active', i === activeIdx));
  }

  function open() {
    backdrop.classList.add('open');
    input.value = '';
    activeIdx = 0;
    renderList();
    window.requestAnimationFrame(() => input.focus());
  }

  function close() {
    backdrop.classList.remove('open');
  }

  openBtn?.addEventListener('click', open);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  input.addEventListener('input', () => {
    activeIdx = 0;
    renderList();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length) {
        activeIdx = (activeIdx + 1) % filteredItems.length;
        updateActiveClass();
        listEl.children[activeIdx]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length) {
        activeIdx = (activeIdx - 1 + filteredItems.length) % filteredItems.length;
        updateActiveClass();
        listEl.children[activeIdx]?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = filteredItems[activeIdx];
      if (picked) {
        close();
        picked.run();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  return { open, close };
}
