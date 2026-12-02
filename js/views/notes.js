/**
 * Editor de Notas com Quill 2.0, suporte a LaTeX inline e em bloco (KaTeX + MathLive),
 * tabelas, inserção de cálculos e gráficos salvos, salvamento automático em IndexedDB
 * e exportação em Markdown e PDF.
 */

import { createItem, getFolder, getItem, listItems, updateItem } from '../core/db.js';
import { exportNoteAsMarkdown, exportNoteAsPDF } from '../core/exporter.js';
import { isDarkTheme } from '../core/theme.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml, renderKatex } from '../ui/katexRender.js';
import { showToast } from '../ui/toast.js';
import { renderSurfaceThumbnail } from './surfacePreview.js';

let quillBlotsRegistered = false;

function ensureQuillKatexBlots() {
  if (quillBlotsRegistered || typeof window === 'undefined' || !window.Quill) return;
  const Quill = window.Quill;
  const Embed = Quill.import('blots/embed');
  const BlockEmbed = Quill.import('blots/block/embed');

  class NoteKatexInline extends Embed {
    static blotName = 'katexInline';
    static tagName = 'SPAN';
    static className = 'note-katex-inline';

    static create(latex) {
      const node = super.create();
      const tex = String(latex || '').trim() || 'x';
      node.setAttribute('data-latex', tex);
      node.setAttribute('contenteditable', 'false');
      renderKatex(node, tex, false);
      return node;
    }

    static value(node) {
      return node.getAttribute('data-latex') || '';
    }
  }

  class NoteKatexBlock extends BlockEmbed {
    static blotName = 'katexBlock';
    static tagName = 'DIV';
    static className = 'note-katex-block';

    static create(latex) {
      const node = super.create();
      const tex = String(latex || '').trim() || 'x';
      node.setAttribute('data-latex', tex);
      node.setAttribute('contenteditable', 'false');
      renderKatex(node, tex, true);
      return node;
    }

    static value(node) {
      return node.getAttribute('data-latex') || '';
    }
  }

  Quill.register(NoteKatexInline, true);
  Quill.register(NoteKatexBlock, true);
  quillBlotsRegistered = true;
}

export function createNotesView({
  onBackToNotebooks,
  onOpenInVisualizer,
  onExpandSidebar,
  getActivePlotSnapshot,
}) {
  const root = document.getElementById('note-view');
  if (!root) {
    return { openNote: () => {}, refreshTheme: () => {} };
  }

  root.innerHTML = `
    <div class="analysis-container note-container">
      <div class="note-topbar">
        <div class="note-topbar-left">
          <button id="note-expand-sidebar" class="btn-icon analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <button id="note-btn-back" class="btn-secondary" type="button" style="height:32px; border-radius:999px;">
            <i data-lucide="arrow-left"></i>
            <span>Cadernos</span>
          </button>
          <span id="note-folder-badge" class="tag tag-neutral"></span>
          <span id="note-save-status" class="mono" style="font-size:11.5px; color:var(--text-muted);">Salvo</span>
        </div>

        <div class="note-topbar-actions">
          <button id="note-btn-formula" class="chip-btn" type="button">+ Fórmula LaTeX</button>
          <button id="note-btn-table" class="chip-btn" type="button">+ Tabela</button>
          <button id="note-btn-embed-calc" class="chip-btn" type="button">+ Cálculo</button>
          <button id="note-btn-embed-plot" class="chip-btn" type="button">+ Gráfico</button>
          <button id="note-btn-export-md" class="btn-secondary" type="button" style="height:30px; border-radius:999px;">
            <i data-lucide="file-text"></i>
            <span>Markdown</span>
          </button>
          <button id="note-btn-export-pdf" class="btn-primary" type="button" style="height:30px; padding:0 13px; font-size:12px;">
            <i data-lucide="printer"></i>
            <span>PDF</span>
          </button>
        </div>
      </div>

      <input id="note-title-input" class="note-title-input" type="text" placeholder="Título da nota..." aria-label="Título da nota" />

      <div class="note-editor-shell">
        <div id="note-quill-editor"></div>
      </div>

      <div id="note-embeds-stage" class="note-embeds-stage"></div>
    </div>

    <!-- Modal de inserção de fórmula LaTeX -->
    <div id="note-formula-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Inserir fórmula LaTeX">
      <div class="modal-card" style="padding:18px; display:flex; flex-direction:column; gap:14px;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <strong style="font-size:15px;">Inserir fórmula LaTeX</strong>
          <button id="note-formula-close" class="btn-icon btn-icon-sm" type="button" aria-label="Fechar"><i data-lucide="x"></i></button>
        </div>
        <math-field id="note-formula-field" virtual-keyboard-mode="manual"></math-field>
        <div class="segmented" style="align-self:flex-start;">
          <button id="note-formula-mode-inline" class="segmented-btn active" type="button">Inline</button>
          <button id="note-formula-mode-block" class="segmented-btn" type="button">Bloco</button>
        </div>
        <div id="note-formula-preview" class="step-math" style="min-height:42px;"></div>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button id="note-formula-cancel" class="btn-secondary" type="button">Cancelar</button>
          <button id="note-formula-insert" class="btn-primary" type="button">Inserir na nota</button>
        </div>
      </div>
    </div>

    <!-- Modal seletor de cálculos / gráficos salvos -->
    <div id="note-picker-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Selecionar item salvo">
      <div class="modal-card" style="padding:18px; display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <strong id="note-picker-title" style="font-size:15px;">Inserir item salvo</strong>
          <button id="note-picker-close" class="btn-icon btn-icon-sm" type="button" aria-label="Fechar"><i data-lucide="x"></i></button>
        </div>
        <div id="note-picker-list" class="palette-list" style="max-height:320px;"></div>
      </div>
    </div>
  `;

  refreshIcons(root);

  const titleInput = document.getElementById('note-title-input');
  const folderBadge = document.getElementById('note-folder-badge');
  const saveStatusEl = document.getElementById('note-save-status');
  const embedsStage = document.getElementById('note-embeds-stage');
  const formulaModal = document.getElementById('note-formula-modal');
  const formulaField = document.getElementById('note-formula-field');
  const formulaPreview = document.getElementById('note-formula-preview');
  const pickerModal = document.getElementById('note-picker-modal');
  const pickerTitle = document.getElementById('note-picker-title');
  const pickerList = document.getElementById('note-picker-list');

  let quill = null;
  let currentNote = null;
  let formulaDisplayMode = false;
  let saveTimer = 0;
  let suppressEditorChange = false;

  function initQuillIfNeeded() {
    if (quill || typeof window === 'undefined' || !window.Quill) return;
    ensureQuillKatexBlots();

    quill = new window.Quill('#note-quill-editor', {
      theme: 'snow',
      placeholder: 'Escreva suas demonstrações, observações de Cálculo II e exemplos...',
      modules: {
        toolbar: [
          [{ header: [1, 2, 3, false] }],
          ['bold', 'italic', 'underline', 'code'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          ['blockquote', 'code-block'],
          ['clean'],
        ],
      },
    });

    quill.on('text-change', () => {
      if (suppressEditorChange) return;
      scheduleSave();
    });
  }

  function hydrateKatexNodesInEditor() {
    const editorRoot = document.querySelector('#note-quill-editor .ql-editor');
    if (!editorRoot) return;
    editorRoot.querySelectorAll('.note-katex-inline').forEach((el) => {
      const tex = el.getAttribute('data-latex') || '';
      if (tex) renderKatex(el, tex, false);
    });
    editorRoot.querySelectorAll('.note-katex-block').forEach((el) => {
      const tex = el.getAttribute('data-latex') || '';
      if (tex) renderKatex(el, tex, true);
    });
  }

  function renderEmbeds() {
    if (!embedsStage || !currentNote) return;
    const embeds = currentNote.payload?.embeds || [];
    if (!embeds.length) {
      embedsStage.replaceChildren();
      return;
    }

    embedsStage.innerHTML = embeds.map((emb, idx) => {
      if (emb.kind === 'table') {
        const rowsHtml = (emb.rows || []).map((row, rIdx) => `
          <tr>
            ${row.map((cell, cIdx) => `
              <td contenteditable="true" data-tbl-idx="${idx}" data-row="${rIdx}" data-col="${cIdx}">${cell}</td>
            `).join('')}
          </tr>
        `).join('');
        return `
          <div class="note-embed-card">
            <div class="note-embed-head">
              <span class="tag tag-neutral">Tabela</span>
              <div style="display:flex; gap:6px;">
                <button type="button" class="chip-btn" data-tbl-add-row="${idx}">+ Linha</button>
                <button type="button" class="chip-btn" data-tbl-add-col="${idx}">+ Coluna</button>
                <button type="button" class="chip-btn" data-rm-embed="${idx}">Remover</button>
              </div>
            </div>
            <div class="summary-table-wrap">
              <table class="summary-table note-editable-table"><tbody>${rowsHtml}</tbody></table>
            </div>
          </div>
        `;
      }

      if (emb.kind === 'calc') {
        return `
          <div class="note-embed-card">
            <div class="note-embed-head">
              <span class="tag tag-min">${emb.title || 'Cálculo salvo'}</span>
              <button type="button" class="chip-btn" data-rm-embed="${idx}">Remover</button>
            </div>
            <div class="step-math">${katexHtml(`f(x,y) = ${emb.exprLatex || ''}`, true)}</div>
            <div class="step-math">${katexHtml(emb.resultLatex || '', true)}</div>
          </div>
        `;
      }

      // Gráfico salvo
      return `
        <div class="note-embed-card">
          <div class="note-embed-head">
            <span class="tag tag-max">${emb.title || 'Gráfico 3D'}</span>
            <div style="display:flex; gap:6px;">
              <button type="button" class="chip-btn" data-open-embed-plot="${idx}">Abrir no Visualizador</button>
              <button type="button" class="chip-btn" data-rm-embed="${idx}">Remover</button>
            </div>
          </div>
          <div class="note-plot-embed-body">
            <canvas class="note-plot-thumb" data-embed-thumb="${idx}" width="220" height="130"></canvas>
            <div>
              <div style="margin-bottom:6px;">${katexHtml(`f(x,y) = ${emb.exprLatex || emb.exprAscii}`)}</div>
              <div class="mono" style="font-size:12px; color:var(--text-muted);">
                x ∈ [${emb.xMin}, ${emb.xMax}], y ∈ [${emb.yMin}, ${emb.yMax}]
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const dark = isDarkTheme();
    embedsStage.querySelectorAll('[data-embed-thumb]').forEach((canvas) => {
      const idx = Number(canvas.getAttribute('data-embed-thumb'));
      const emb = embeds[idx];
      if (emb) renderSurfaceThumbnail(canvas, emb, dark);
    });

    embedsStage.querySelectorAll('[data-rm-embed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-rm-embed'));
        currentNote.payload.embeds.splice(idx, 1);
        renderEmbeds();
        scheduleSave();
      });
    });

    embedsStage.querySelectorAll('[data-open-embed-plot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-open-embed-plot'));
        const emb = embeds[idx];
        if (emb) onOpenInVisualizer?.(emb);
      });
    });

    embedsStage.querySelectorAll('[data-tbl-add-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-tbl-add-row'));
        const rows = embeds[idx].rows;
        const cols = rows[0]?.length || 3;
        rows.push(new Array(cols).fill('—'));
        renderEmbeds();
        scheduleSave();
      });
    });

    embedsStage.querySelectorAll('[data-tbl-add-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-tbl-add-col'));
        embeds[idx].rows.forEach((r, rIdx) => r.push(rIdx === 0 ? 'Coluna' : '—'));
        renderEmbeds();
        scheduleSave();
      });
    });

    embedsStage.querySelectorAll('[data-tbl-idx]').forEach((cell) => {
      cell.addEventListener('input', () => {
        const idx = Number(cell.getAttribute('data-tbl-idx'));
        const r = Number(cell.getAttribute('data-row'));
        const c = Number(cell.getAttribute('data-col'));
        if (embeds[idx]?.rows?.[r]) {
          embeds[idx].rows[r][c] = cell.textContent;
          scheduleSave();
        }
      });
    });
  }

  function buildCombinedHtmlForExport() {
    const editorHtml = quill ? quill.root.innerHTML : (currentNote?.payload?.html || '');
    const tablesHtml = (currentNote?.payload?.embeds || [])
      .filter((e) => e.kind === 'table')
      .map((t) => {
        const trs = t.rows.map((r, ri) =>
          `<tr>${r.map((c) => (ri === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`
        ).join('');
        return `<table>${trs}</table>`;
      })
      .join('');
    return `${editorHtml}${tablesHtml}`;
  }

  async function saveNow() {
    if (!currentNote) return;
    const html = quill ? quill.root.innerHTML : currentNote.payload.html;
    const title = titleInput?.value.trim() || 'Nota sem título';
    currentNote.title = title;
    currentNote.payload.html = html;

    const updated = await updateItem(currentNote.id, {
      title,
      payload: currentNote.payload,
    });
    if (updated) currentNote = updated;
    if (saveStatusEl) saveStatusEl.textContent = 'Salvo';
  }

  function scheduleSave() {
    if (saveStatusEl) saveStatusEl.textContent = 'Salvando…';
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveNow();
    }, 380);
  }

  async function openNote(item) {
    initQuillIfNeeded();
    if (!item) {
      const created = await createItem({
        folderId: null,
        type: 'note',
        title: 'Nova nota de Cálculo II',
        payload: { html: '<p></p>', embeds: [] },
      });
      item = created;
    } else {
      const fresh = await getItem(item.id);
      if (fresh) item = fresh;
    }

    currentNote = {
      ...item,
      payload: {
        html: item.payload?.html || '<p></p>',
        embeds: Array.isArray(item.payload?.embeds) ? structuredClone(item.payload.embeds) : [],
      },
    };

    if (titleInput) titleInput.value = currentNote.title;
    if (folderBadge) {
      const folder = currentNote.folderId ? await getFolder(currentNote.folderId) : null;
      folderBadge.textContent = folder ? folder.name : 'Raiz de Cadernos';
    }

    if (quill) {
      suppressEditorChange = true;
      quill.clipboard.dangerouslyPasteHTML(currentNote.payload.html);
      hydrateKatexNodesInEditor();
      suppressEditorChange = false;
    }

    renderEmbeds();
    if (saveStatusEl) saveStatusEl.textContent = 'Salvo';
  }

  function updateFormulaPreview() {
    if (!formulaPreview || !formulaField) return;
    renderKatex(formulaPreview, formulaField.value || 'x', formulaDisplayMode);
  }

  document.getElementById('note-btn-formula')?.addEventListener('click', () => {
    if (!formulaModal) return;
    if (formulaField) formulaField.value = '\\nabla f(x, y) = (0, 0)';
    formulaDisplayMode = false;
    document.getElementById('note-formula-mode-inline')?.classList.add('active');
    document.getElementById('note-formula-mode-block')?.classList.remove('active');
    updateFormulaPreview();
    formulaModal.classList.add('open');
    window.requestAnimationFrame(() => formulaField?.focus());
  });

  formulaField?.addEventListener('input', updateFormulaPreview);

  document.getElementById('note-formula-mode-inline')?.addEventListener('click', (e) => {
    formulaDisplayMode = false;
    e.currentTarget.classList.add('active');
    document.getElementById('note-formula-mode-block')?.classList.remove('active');
    updateFormulaPreview();
  });

  document.getElementById('note-formula-mode-block')?.addEventListener('click', (e) => {
    formulaDisplayMode = true;
    e.currentTarget.classList.add('active');
    document.getElementById('note-formula-mode-inline')?.classList.remove('active');
    updateFormulaPreview();
  });

  const closeFormulaModal = () => formulaModal?.classList.remove('open');
  document.getElementById('note-formula-close')?.addEventListener('click', closeFormulaModal);
  document.getElementById('note-formula-cancel')?.addEventListener('click', closeFormulaModal);

  document.getElementById('note-formula-insert')?.addEventListener('click', () => {
    const tex = (formulaField?.value || '').trim();
    if (tex && quill) {
      const range = quill.getSelection(true) || { index: quill.getLength(), length: 0 };
      quill.insertEmbed(range.index, formulaDisplayMode ? 'katexBlock' : 'katexInline', tex, 'user');
      quill.setSelection(range.index + 1, 0);
      scheduleSave();
    }
    closeFormulaModal();
  });

  document.getElementById('note-btn-table')?.addEventListener('click', () => {
    if (!currentNote) return;
    currentNote.payload.embeds.push({
      kind: 'table',
      rows: [
        ['Ponto Crítico', 'D(x₀, y₀)', 'Classificação'],
        ['(0, 0)', '0', 'Sela / Inconclusivo'],
        ['(1, 1)', '27', 'Mínimo local'],
      ],
    });
    renderEmbeds();
    scheduleSave();
  });

  async function openSavedPicker(kind) {
    if (!pickerModal || !pickerList || !pickerTitle) return;
    pickerTitle.textContent = kind === 'calc' ? 'Inserir cálculo salvo' : 'Inserir gráfico salvo';
    const items = (await listItems()).filter((it) => it.type === kind);
    pickerList.replaceChildren();

    if (kind === 'plot') {
      const livePlot = getActivePlotSnapshot?.();
      if (livePlot) {
        const liveBtn = document.createElement('button');
        liveBtn.type = 'button';
        liveBtn.className = 'palette-item';
        liveBtn.innerHTML = `<span class="palette-item-title">Gráfico atual do Visualizador · ${livePlot.exprAscii}</span><span class="palette-item-sub">Ativo</span>`;
        liveBtn.addEventListener('click', () => {
          currentNote.payload.embeds.push({ kind: 'plot', ...livePlot });
          renderEmbeds();
          scheduleSave();
          pickerModal.classList.remove('open');
        });
        pickerList.appendChild(liveBtn);
      }
    }

    if (!items.length && !pickerList.children.length) {
      pickerList.innerHTML = `<div class="palette-empty">Nenhum ${kind === 'calc' ? 'cálculo' : 'gráfico'} salvo em Cadernos ainda.</div>`;
    } else {
      for (const it of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'palette-item';
        btn.innerHTML = `<span class="palette-item-title">${it.title}</span><span class="palette-item-sub">${it.payload?.exprAscii || ''}</span>`;
        btn.addEventListener('click', () => {
          currentNote.payload.embeds.push({ kind, title: it.title, ...it.payload });
          renderEmbeds();
          scheduleSave();
          pickerModal.classList.remove('open');
        });
        pickerList.appendChild(btn);
      }
    }

    pickerModal.classList.add('open');
  }

  document.getElementById('note-btn-embed-calc')?.addEventListener('click', () => openSavedPicker('calc'));
  document.getElementById('note-btn-embed-plot')?.addEventListener('click', () => openSavedPicker('plot'));
  document.getElementById('note-picker-close')?.addEventListener('click', () => pickerModal?.classList.remove('open'));

  titleInput?.addEventListener('input', scheduleSave);

  document.getElementById('note-btn-back')?.addEventListener('click', async () => {
    await saveNow();
    onBackToNotebooks?.(currentNote?.folderId ?? null);
  });

  document.getElementById('note-btn-export-md')?.addEventListener('click', async () => {
    await saveNow();
    const mdItem = {
      ...currentNote,
      payload: {
        ...currentNote.payload,
        html: buildCombinedHtmlForExport(),
      },
    };
    exportNoteAsMarkdown(mdItem);
    showToast('Nota exportada em Markdown.', 'success');
  });

  document.getElementById('note-btn-export-pdf')?.addEventListener('click', async () => {
    await saveNow();
    exportNoteAsPDF(currentNote, buildCombinedHtmlForExport());
  });

  document.getElementById('note-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  return {
    openNote,
    refreshTheme() {
      renderEmbeds();
    },
  };
}
