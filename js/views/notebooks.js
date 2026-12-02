/**
 * View Cadernos e Pastas:
 * árvore navegável com cartões de pasta translúcidos (glassmorphism + gradiente suave),
 * pré-visualização de conteúdo saindo da pasta, alternância Cartões/Lista, arrastar e soltar,
 * gerenciamento completo (criar, renomear, mover, duplicar, excluir, fixar, tags),
 * exportação/importação de backup e painel lateral de propriedades.
 */

import {
  computeFolderStats,
  createFolder,
  createItem,
  deleteFolder,
  deleteItem,
  duplicateFolder,
  duplicateItem,
  formatBytes,
  getFolder,
  getItem,
  listFolders,
  listItems,
  moveFolder,
  moveItem,
  updateFolder,
  updateItem,
} from '../core/db.js';
import { exportFullBackup, importFullBackup } from '../core/exporter.js';
import { refreshIcons } from '../ui/icons.js';
import { showToast } from '../ui/toast.js';

const FOLDER_COLORS = [
  { hex: '#F89A7B', name: 'Coral' },
  { hex: '#F7C99B', name: 'Pêssego' },
  { hex: '#68B7D6', name: 'Azul céu' },
  { hex: '#7B99D6', name: 'Azul lavanda' },
  { hex: '#D694C8', name: 'Rosa orquídea' },
  { hex: '#D6D6C4', name: 'Bege' },
];

const TYPE_META = {
  note: { label: 'Nota', icon: 'file-text' },
  calc: { label: 'Cálculo', icon: 'calculator' },
  plot: { label: 'Gráfico', icon: 'box' },
  whiteboard: { label: 'Whiteboard', icon: 'pen-tool' },
};

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function itemSummary(item) {
  const p = item.payload || {};
  if (item.type === 'note') {
    const plain = String(p.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return plain.slice(0, 80) || 'Nota em branco';
  }
  if (item.type === 'calc') return p.exprAscii || 'Cálculo salvo';
  if (item.type === 'plot') return `f(x, y) = ${p.exprAscii || ''}`;
  if (item.type === 'whiteboard') {
    const count = (p.shapes?.length || 0) + (p.blocks?.length || 0);
    return `${count} elemento(s) no quadro`;
  }
  return '';
}

export function createNotebooksView({
  onOpenItem,
  onExpandSidebar,
}) {
  const root = document.getElementById('notebooks-view');
  if (!root) {
    return {
      refresh: () => {},
      openFolder: () => {},
      selectAndOpenItem: () => {},
      renderInfoPanel: () => {},
    };
  }

  let currentFolderId = null;
  let viewLayout = 'cards'; // 'cards' | 'list'
  let searchQuery = '';
  let selectedTarget = null; // { kind: 'folder' | 'item', id }
  let dragPayload = null;

  root.innerHTML = `
    <div class="analysis-container">
      <div class="analysis-header-row">
        <div class="analysis-header-left">
          <button id="nb-expand-sidebar" class="btn-icon analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <div>
            <nav id="nb-breadcrumb" class="breadcrumb" style="margin-bottom:4px;"></nav>
            <h1 id="nb-folder-title" class="analysis-title">Cadernos</h1>
          </div>
        </div>

        <div class="nb-toolbar-actions">
          <button id="nb-btn-backup-export" class="btn-secondary" type="button" data-tooltip="Exportar backup completo (JSON ou ZIP)">
            <i data-lucide="download"></i>
            <span>Backup</span>
          </button>
          <label class="btn-secondary" style="cursor:pointer;" data-tooltip="Importar arquivo de backup JSON/ZIP">
            <i data-lucide="upload"></i>
            <span>Importar</span>
            <input id="nb-backup-import" type="file" accept=".json,.zip" hidden />
          </label>

          <div class="segmented" role="group" aria-label="Modo de exibição">
            <button id="nb-mode-cards" class="segmented-btn active" type="button">Cartões</button>
            <button id="nb-mode-list" class="segmented-btn" type="button">Lista</button>
          </div>

          <div class="nb-new-menu-wrap">
            <button id="nb-btn-new" class="btn-primary" type="button" aria-expanded="false">
              <i data-lucide="plus"></i>
              <span>Novo</span>
            </button>
            <div id="nb-new-popover" class="popover-panel popover-settings" style="width:210px;" hidden>
              <button class="palette-item" type="button" data-nb-create="folder"><span class="palette-item-title">Nova pasta</span></button>
              <button class="palette-item" type="button" data-nb-create="note"><span class="palette-item-title">Nova nota</span></button>
              <button class="palette-item" type="button" data-nb-create="whiteboard"><span class="palette-item-title">Novo whiteboard</span></button>
              <button class="palette-item" type="button" data-nb-create="plot"><span class="palette-item-title">Novo gráfico 3D</span></button>
            </div>
          </div>
        </div>
      </div>

      <div class="nb-filter-row">
        <div class="nb-search-wrap">
          <i data-lucide="search"></i>
          <input id="nb-search-input" type="text" placeholder="Filtrar pastas e itens por título ou conteúdo..." autocomplete="off" />
        </div>
        <span id="nb-stats-summary" class="mono" style="font-size:12px; color:var(--text-muted);"></span>
      </div>

      <div id="nb-stage"></div>
    </div>
  `;

  refreshIcons(root);

  const stageEl = document.getElementById('nb-stage');
  const breadcrumbEl = document.getElementById('nb-breadcrumb');
  const titleEl = document.getElementById('nb-folder-title');
  const statsEl = document.getElementById('nb-stats-summary');
  const searchEl = document.getElementById('nb-search-input');
  const newBtn = document.getElementById('nb-btn-new');
  const newPopover = document.getElementById('nb-new-popover');

  async function renderBreadcrumb(allFolders) {
    if (!breadcrumbEl || !titleEl) return;
    const chain = [];
    let cur = currentFolderId;
    while (cur) {
      const f = allFolders.find((x) => x.id === cur);
      if (!f) break;
      chain.unshift(f);
      cur = f.parentId;
    }

    titleEl.textContent = chain.length ? chain[chain.length - 1].name : 'Cadernos';

    breadcrumbEl.replaceChildren();
    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = chain.length ? 'breadcrumb-item nb-crumb-btn' : 'breadcrumb-current nb-crumb-btn';
    rootBtn.textContent = 'Cadernos';
    rootBtn.addEventListener('click', () => openFolder(null));
    bindDropTarget(rootBtn, null);
    breadcrumbEl.appendChild(rootBtn);

    for (let i = 0; i < chain.length; i++) {
      const sep = document.createElement('i');
      sep.setAttribute('data-lucide', 'chevron-right');
      sep.style.width = '13px';
      sep.style.height = '13px';

      const f = chain[i];
      const isLast = i === chain.length - 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isLast ? 'breadcrumb-current nb-crumb-btn' : 'breadcrumb-item nb-crumb-btn';
      btn.textContent = f.name;
      btn.addEventListener('click', () => openFolder(f.id));
      bindDropTarget(btn, f.id);
      breadcrumbEl.append(sep, btn);
    }

    refreshIcons(breadcrumbEl);
  }

  function bindDropTarget(el, targetFolderId) {
    el.addEventListener('dragover', (e) => {
      if (!dragPayload) return;
      if (dragPayload.kind === 'folder' && dragPayload.id === targetFolderId) return;
      e.preventDefault();
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', async (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      if (!dragPayload) return;
      if (dragPayload.kind === 'item') {
        await moveItem(dragPayload.id, targetFolderId);
        showToast('Item movido.', 'success');
      } else if (dragPayload.kind === 'folder') {
        const ok = await moveFolder(dragPayload.id, targetFolderId);
        if (!ok) showToast('Não é possível mover uma pasta para dentro dela mesma.', 'error');
        else showToast('Pasta movida.', 'success');
      }
      dragPayload = null;
      await refresh();
    });
  }

  async function renderInfoPanel() {
    const infoBody = document.getElementById('info-panel-body');
    if (!infoBody) return;

    const [allFolders, allItems] = await Promise.all([listFolders(), listItems()]);
    const pinnedItems = allItems.filter((it) => it.pinned);
    const totalBytes = allItems.reduce((acc, it) => acc + (it.sizeBytes || 0), 0);

    let selHtml = '<p class="step-note" style="font-size:12px;">Selecione uma pasta ou arquivo para ver propriedades, tags e opções.</p>';

    if (selectedTarget?.kind === 'folder') {
      const f = allFolders.find((x) => x.id === selectedTarget.id);
      if (f) {
        const st = computeFolderStats(f.id, allFolders, allItems);
        selHtml = `
          <div class="props-table">
            <div class="prop-row"><span class="prop-key">Nome</span><span class="prop-val">${f.name}</span></div>
            <div class="prop-row"><span class="prop-key">Tipo</span><span class="prop-val">Pasta</span></div>
            <div class="prop-row"><span class="prop-key">Itens</span><span class="prop-val">${st.itemCount}</span></div>
            <div class="prop-row"><span class="prop-key">Tamanho</span><span class="prop-val mono">${formatBytes(st.totalBytes)}</span></div>
            <div class="prop-row"><span class="prop-key">Criada em</span><span class="prop-val">${fmtDate(f.createdAt)}</span></div>
            <div class="prop-row"><span class="prop-key">Editada em</span><span class="prop-val">${fmtDate(f.updatedAt)}</span></div>
          </div>
          <div>
            <div class="info-section-title" style="margin-bottom:6px;"><span>Cor da pasta</span></div>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              ${FOLDER_COLORS.map((c) => `
                <button type="button" class="color-swatch${f.color === c.hex ? ' active' : ''}" data-nb-folder-color="${c.hex}" title="${c.name}" style="background:${c.hex};"></button>
              `).join('')}
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" class="chip-btn" id="nb-info-rename">Renomear</button>
            <button type="button" class="chip-btn" id="nb-info-dup">Duplicar</button>
            <button type="button" class="chip-btn" id="nb-info-del" style="color:var(--danger-text);">Excluir</button>
          </div>
        `;
      }
    } else if (selectedTarget?.kind === 'item') {
      const it = allItems.find((x) => x.id === selectedTarget.id);
      if (it) {
        const meta = TYPE_META[it.type] || { label: it.type };
        const tagsHtml = (it.tags || []).map((t) => `
          <span class="tag tag-neutral">${t} <button type="button" data-nb-rm-tag="${t}" style="margin-left:3px; opacity:0.7;">×</button></span>
        `).join('');

        selHtml = `
          <div class="props-table">
            <div class="prop-row"><span class="prop-key">Nome</span><span class="prop-val">${it.title}</span></div>
            <div class="prop-row"><span class="prop-key">Tipo</span><span class="prop-val">${meta.label}</span></div>
            <div class="prop-row"><span class="prop-key">Tamanho</span><span class="prop-val mono">${formatBytes(it.sizeBytes)}</span></div>
            <div class="prop-row"><span class="prop-key">Criado em</span><span class="prop-val">${fmtDate(it.createdAt)}</span></div>
            <div class="prop-row"><span class="prop-key">Editado em</span><span class="prop-val">${fmtDate(it.updatedAt)}</span></div>
          </div>
          <div>
            <div class="info-section-title" style="margin-bottom:6px;"><span>Tags</span></div>
            <div class="tags-row">${tagsHtml || '<span style="font-size:11.5px; color:var(--text-muted);">Sem tags</span>'}</div>
            <div style="display:flex; gap:6px; margin-top:8px;">
              <input id="nb-new-tag-input" class="num-input" type="text" placeholder="Nova tag..." style="text-align:left; flex:1;" />
              <button id="nb-add-tag-btn" class="chip-btn" type="button">Adicionar</button>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" class="chip-btn" id="nb-info-open">Abrir</button>
            <button type="button" class="chip-btn" id="nb-info-pin">${it.pinned ? 'Desafixar' : 'Fixar'}</button>
            <button type="button" class="chip-btn" id="nb-info-rename">Renomear</button>
            <button type="button" class="chip-btn" id="nb-info-dup">Duplicar</button>
            <button type="button" class="chip-btn" id="nb-info-del" style="color:var(--danger-text);">Excluir</button>
          </div>
        `;
      }
    }

    const pinnedHtml = pinnedItems.length
      ? pinnedItems.map((it) => `
          <button type="button" class="cp-item" data-nb-open-pinned="${it.id}">
            <div class="cp-top">
              <span class="cp-coords" style="font-family:var(--font-sans);">${it.title}</span>
              <span class="tag tag-neutral">${TYPE_META[it.type]?.label || it.type}</span>
            </div>
          </button>
        `).join('')
      : '<p class="step-note" style="font-size:12px;">Nenhum item fixado.</p>';

    infoBody.innerHTML = `
      <div class="info-section">
        <div class="info-section-title"><span>Armazenamento local</span></div>
        <div class="props-table">
          <div class="prop-row"><span class="prop-key">Pastas</span><span class="prop-val">${allFolders.length}</span></div>
          <div class="prop-row"><span class="prop-key">Itens salvos</span><span class="prop-val">${allItems.length}</span></div>
          <div class="prop-row"><span class="prop-key">Uso total</span><span class="prop-val mono">${formatBytes(totalBytes)}</span></div>
        </div>
      </div>

      <div class="info-section">
        <div class="info-section-title"><span>Propriedades</span></div>
        ${selHtml}
      </div>

      <div class="info-section">
        <div class="info-section-title"><span>Itens fixados</span></div>
        <div class="cp-list">${pinnedHtml}</div>
      </div>
    `;

    // Eventos do painel lateral
    infoBody.querySelectorAll('[data-nb-folder-color]').forEach((sw) => {
      sw.addEventListener('click', async () => {
        if (selectedTarget?.kind !== 'folder') return;
        await updateFolder(selectedTarget.id, { color: sw.getAttribute('data-nb-folder-color') });
        await refresh();
      });
    });

    infoBody.querySelectorAll('[data-nb-rm-tag]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (selectedTarget?.kind !== 'item') return;
        const it = await getItem(selectedTarget.id);
        if (!it) return;
        const tag = btn.getAttribute('data-nb-rm-tag');
        await updateItem(it.id, { tags: (it.tags || []).filter((t) => t !== tag) });
        await renderInfoPanel();
      });
    });

    document.getElementById('nb-add-tag-btn')?.addEventListener('click', async () => {
      if (selectedTarget?.kind !== 'item') return;
      const inp = document.getElementById('nb-new-tag-input');
      const val = inp?.value.trim();
      if (!val) return;
      const it = await getItem(selectedTarget.id);
      if (!it) return;
      const tags = Array.from(new Set([...(it.tags || []), val]));
      await updateItem(it.id, { tags });
      await renderInfoPanel();
    });

    document.getElementById('nb-info-open')?.addEventListener('click', async () => {
      if (selectedTarget?.kind !== 'item') return;
      const it = await getItem(selectedTarget.id);
      if (it) onOpenItem?.(it);
    });

    document.getElementById('nb-info-pin')?.addEventListener('click', async () => {
      if (selectedTarget?.kind !== 'item') return;
      const it = await getItem(selectedTarget.id);
      if (it) {
        await updateItem(it.id, { pinned: !it.pinned });
        await refresh();
      }
    });

    document.getElementById('nb-info-rename')?.addEventListener('click', async () => {
      if (!selectedTarget) return;
      if (selectedTarget.kind === 'folder') {
        const f = await getFolder(selectedTarget.id);
        const name = window.prompt('Novo nome da pasta:', f?.name || '');
        if (name && name.trim()) {
          await updateFolder(f.id, { name: name.trim() });
          await refresh();
        }
      } else {
        const it = await getItem(selectedTarget.id);
        const title = window.prompt('Novo nome do item:', it?.title || '');
        if (title && title.trim()) {
          await updateItem(it.id, { title: title.trim() });
          await refresh();
        }
      }
    });

    document.getElementById('nb-info-dup')?.addEventListener('click', async () => {
      if (!selectedTarget) return;
      if (selectedTarget.kind === 'folder') await duplicateFolder(selectedTarget.id);
      else await duplicateItem(selectedTarget.id);
      showToast('Duplicado.', 'success');
      await refresh();
    });

    document.getElementById('nb-info-del')?.addEventListener('click', async () => {
      if (!selectedTarget) return;
      if (selectedTarget.kind === 'folder') {
        if (!window.confirm('Excluir esta pasta e todo o conteúdo dentro dela?')) return;
        await deleteFolder(selectedTarget.id);
      } else {
        if (!window.confirm('Excluir este item permanentemente?')) return;
        await deleteItem(selectedTarget.id);
      }
      selectedTarget = null;
      showToast('Excluído.');
      await refresh();
    });

    infoBody.querySelectorAll('[data-nb-open-pinned]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const it = await getItem(btn.getAttribute('data-nb-open-pinned'));
        if (it) onOpenItem?.(it);
      });
    });
  }

  async function refresh() {
    if (!stageEl) return;
    const [allFolders, allItems] = await Promise.all([listFolders(), listItems()]);
    await renderBreadcrumb(allFolders);

    const q = searchQuery.trim().toLowerCase();
    const visibleFolders = q
      ? allFolders.filter((f) => f.name.toLowerCase().includes(q))
      : allFolders.filter((f) => (f.parentId ?? null) === currentFolderId);

    const visibleItems = q
      ? allItems.filter((it) => `${it.title} ${(it.tags || []).join(' ')} ${itemSummary(it)}`.toLowerCase().includes(q))
      : allItems.filter((it) => (it.folderId ?? null) === currentFolderId);

    if (statsEl) {
      statsEl.textContent = `${visibleFolders.length} pasta(s) · ${visibleItems.length} item(ns)`;
    }

    if (viewLayout === 'list') {
      const rows = [
        ...visibleFolders.map((f) => {
          const st = computeFolderStats(f.id, allFolders, allItems);
          const sel = selectedTarget?.kind === 'folder' && selectedTarget.id === f.id ? ' selected-row' : '';
          return `
            <tr class="nb-row${sel}" draggable="true" data-kind="folder" data-id="${f.id}">
              <td>
                <div class="nb-row-name">
                  <span class="tree-dot" style="background:${f.color};"></span>
                  <span>${f.name}</span>
                </div>
              </td>
              <td>Pasta (${st.itemCount})</td>
              <td>${fmtDate(f.createdAt)}</td>
              <td>${fmtDate(f.updatedAt)}</td>
              <td class="mono">${formatBytes(st.totalBytes)}</td>
            </tr>
          `;
        }),
        ...visibleItems.map((it) => {
          const meta = TYPE_META[it.type] || { label: it.type, icon: 'file' };
          const sel = selectedTarget?.kind === 'item' && selectedTarget.id === it.id ? ' selected-row' : '';
          return `
            <tr class="nb-row${sel}" draggable="true" data-kind="item" data-id="${it.id}">
              <td>
                <div class="nb-row-name">
                  <i data-lucide="${meta.icon}" style="width:15px;height:15px;"></i>
                  <span>${it.title}</span>
                </div>
              </td>
              <td>${meta.label}</td>
              <td>${fmtDate(it.createdAt)}</td>
              <td>${fmtDate(it.updatedAt)}</td>
              <td class="mono">${formatBytes(it.sizeBytes)}</td>
            </tr>
          `;
        }),
      ].join('');

      stageEl.innerHTML = rows
        ? `
          <div class="summary-table-wrap">
            <table class="summary-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Tipo</th>
                  <th>Criado</th>
                  <th>Modificado</th>
                  <th>Tamanho</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        `
        : '<p class="step-note">Pasta vazia. Use o botão "+ Novo" para criar uma nota, gráfico, whiteboard ou subpasta.</p>';
    } else {
      const foldersHtml = visibleFolders.map((f) => {
        const st = computeFolderStats(f.id, allFolders, allItems);
        const sel = selectedTarget?.kind === 'folder' && selectedTarget.id === f.id ? ' is-selected' : '';
        const previews = st.previewItems.map((p, idx) => `
          <div class="folder-peek-sheet sheet-${idx + 1}">
            <span>${p.title}</span>
          </div>
        `).join('') || '<div class="folder-peek-sheet sheet-1"><span>Pasta vazia</span></div>';

        return `
          <button type="button" class="folder-card${sel}" draggable="true" data-kind="folder" data-id="${f.id}" style="--folder-tint:${f.color};">
            <div class="folder-tab-ear"></div>
            <div class="folder-peek-stack">${previews}</div>
            <div class="folder-card-front">
              <div class="folder-card-top">
                <span class="folder-color-dot" style="background:${f.color};"></span>
                <span class="folder-card-size mono">${formatBytes(st.totalBytes)}</span>
              </div>
              <div class="folder-card-name">${f.name}</div>
              <div class="folder-card-meta">${st.itemCount} item(ns)${st.subfoldersCount ? ` · ${st.subfoldersCount} subpasta(s)` : ''}</div>
            </div>
          </button>
        `;
      }).join('');

      const itemsHtml = visibleItems.map((it) => {
        const meta = TYPE_META[it.type] || { label: it.type, icon: 'file' };
        const sel = selectedTarget?.kind === 'item' && selectedTarget.id === it.id ? ' is-selected' : '';
        return `
          <button type="button" class="nb-item-card${sel}" draggable="true" data-kind="item" data-id="${it.id}">
            <div class="nb-item-head">
              <span class="nb-item-type"><i data-lucide="${meta.icon}"></i><span>${meta.label}</span></span>
              <span class="mono" style="font-size:11px; color:var(--text-muted);">${formatBytes(it.sizeBytes)}</span>
            </div>
            <div class="nb-item-title">${it.title}</div>
            <div class="nb-item-excerpt">${itemSummary(it)}</div>
          </button>
        `;
      }).join('');

      stageEl.innerHTML = (foldersHtml || itemsHtml)
        ? `
          ${foldersHtml ? `<div class="nb-folders-grid">${foldersHtml}</div>` : ''}
          ${itemsHtml ? `<div class="nb-items-grid">${itemsHtml}</div>` : ''}
        `
        : '<p class="step-note">Pasta vazia. Use o botão "+ Novo" para criar uma nota, gráfico, whiteboard ou subpasta.</p>';
    }

    refreshIcons(stageEl);

    stageEl.querySelectorAll('[data-kind]').forEach((el) => {
      const kind = el.getAttribute('data-kind');
      const id = el.getAttribute('data-id');

      el.addEventListener('click', () => {
        selectedTarget = { kind, id };
        stageEl.querySelectorAll('.is-selected, .selected-row').forEach((x) => {
          x.classList.remove('is-selected', 'selected-row');
        });
        el.classList.add(viewLayout === 'list' ? 'selected-row' : 'is-selected');
        renderInfoPanel();
      });

      el.addEventListener('dblclick', async () => {
        if (kind === 'folder') {
          await openFolder(id);
        } else {
          const it = await getItem(id);
          if (it) onOpenItem?.(it);
        }
      });

      el.addEventListener('dragstart', () => {
        dragPayload = { kind, id };
      });

      el.addEventListener('dragend', () => {
        dragPayload = null;
      });

      if (kind === 'folder') {
        bindDropTarget(el, id);
      }
    });

    await renderInfoPanel();
  }

  async function openFolder(folderId) {
    currentFolderId = folderId ?? null;
    selectedTarget = folderId ? { kind: 'folder', id: folderId } : null;
    await refresh();
  }

  async function createInCurrentFolder(type) {
    if (type === 'folder') {
      const name = window.prompt('Nome da nova pasta:', 'Nova pasta');
      if (!name || !name.trim()) return;
      const color = FOLDER_COLORS[Math.floor(Math.random() * FOLDER_COLORS.length)].hex;
      const f = await createFolder({ parentId: currentFolderId, name: name.trim(), color });
      selectedTarget = { kind: 'folder', id: f.id };
      await refresh();
      return;
    }

    if (type === 'note') {
      const it = await createItem({
        folderId: currentFolderId,
        type: 'note',
        title: 'Nova nota de Cálculo II',
        payload: { html: '<p>Escreva suas anotações de Cálculo II e insira fórmulas LaTeX.</p>', embeds: [] },
      });
      onOpenItem?.(it);
      return;
    }

    if (type === 'whiteboard') {
      const it = await createItem({
        folderId: currentFolderId,
        type: 'whiteboard',
        title: 'Novo Whiteboard',
        payload: { shapes: [], blocks: [] },
      });
      onOpenItem?.(it);
      return;
    }

    if (type === 'plot') {
      const it = await createItem({
        folderId: currentFolderId,
        type: 'plot',
        title: 'Novo Gráfico 3D',
        payload: {
          exprAscii: 'x^2 - y^2',
          exprLatex: 'x^2 - y^2',
          xMin: -3, xMax: 3, yMin: -3, yMax: 3,
          contourCount: 18,
          colorscale: 'pastel',
        },
      });
      onOpenItem?.(it);
    }
  }

  newBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = newPopover.hidden;
    newPopover.hidden = !open;
    newBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#nb-new-popover') && !e.target.closest('#nb-btn-new')) {
      if (newPopover) newPopover.hidden = true;
      newBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  root.querySelectorAll('[data-nb-create]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (newPopover) newPopover.hidden = true;
      createInCurrentFolder(btn.getAttribute('data-nb-create'));
    });
  });

  document.getElementById('nb-mode-cards')?.addEventListener('click', (e) => {
    viewLayout = 'cards';
    e.currentTarget.classList.add('active');
    document.getElementById('nb-mode-list')?.classList.remove('active');
    refresh();
  });

  document.getElementById('nb-mode-list')?.addEventListener('click', (e) => {
    viewLayout = 'list';
    e.currentTarget.classList.add('active');
    document.getElementById('nb-mode-cards')?.classList.remove('active');
    refresh();
  });

  searchEl?.addEventListener('input', () => {
    searchQuery = searchEl.value;
    refresh();
  });

  document.getElementById('nb-btn-backup-export')?.addEventListener('click', async () => {
    try {
      const res = await exportFullBackup();
      showToast(`Backup exportado em ${res.format.toUpperCase()} (${res.count} itens).`, 'success');
    } catch (err) {
      showToast(err.message || 'Falha ao exportar backup.', 'error');
    }
  });

  document.getElementById('nb-backup-import')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await importFullBackup(file);
      showToast(`Backup restaurado: ${res.folders} pasta(s) e ${res.items} item(ns).`, 'success');
      currentFolderId = null;
      selectedTarget = null;
      await refresh();
    } catch (err) {
      showToast(err.message || 'Não foi possível importar o arquivo.', 'error');
    }
  });

  document.getElementById('nb-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  return {
    refresh,
    openFolder,
    renderInfoPanel,
    async selectItem(item) {
      currentFolderId = item.folderId ?? null;
      selectedTarget = { kind: 'item', id: item.id };
      await refresh();
    },
  };
}
