/**
 * Whiteboard livre com Konva.js:
 * desenho à mão livre, formas (retângulo, elipse, seta, linha), texto editável,
 * upload de imagens (armazenadas em IndexedDB), blocos flutuantes arrastáveis
 * (fórmulas LaTeX, gráficos e notas salvas), zoom/pan por mouse e trackpad,
 * e barra de ferramentas flutuante em formato de pílula na parte inferior.
 */

import { createItem, getAsset, getItem, listItems, saveAsset, updateItem } from '../core/db.js';
import { downloadBlob } from '../core/exporter.js';
import { isDarkTheme } from '../core/theme.js';
import { refreshIcons } from '../ui/icons.js';
import { katexHtml, renderKatex } from '../ui/katexRender.js';
import { showToast } from '../ui/toast.js';
import { renderSurfaceThumbnail } from './surfacePreview.js';

const STROKE_COLORS = [
  '#1F2330',
  '#F89A7B',
  '#7B99D6',
  '#68B7D6',
  '#D694C8',
  '#F7C99B',
];

export function createWhiteboardView({
  onBackToNotebooks,
  onOpenNote,
  onOpenPlot,
  onExpandSidebar,
}) {
  const root = document.getElementById('whiteboard-view');
  if (!root) {
    return { openWhiteboard: () => {}, ensureMounted: () => {}, refreshTheme: () => {}, resize: () => {} };
  }

  root.innerHTML = `
    <div class="wb-shell">
      <div class="wb-top-bar">
        <div class="wb-top-group">
          <button id="wb-expand-sidebar" class="btn-icon btn-icon-sm analysis-expand-btn" type="button" data-tooltip="Mostrar barra lateral" data-shortcut="Ctrl+B" aria-label="Mostrar barra lateral">
            <i data-lucide="panel-left-open"></i>
          </button>
          <button id="wb-btn-back" class="btn-secondary" type="button" style="height:30px; border-radius:999px;">
            <i data-lucide="arrow-left"></i>
            <span>Cadernos</span>
          </button>
          <input id="wb-title-input" class="wb-title-input" type="text" value="Quadro branco" aria-label="Título do whiteboard" />
          <span id="wb-save-status" class="mono" style="font-size:11px; color:var(--text-muted);">Salvo</span>
        </div>

        <div class="wb-top-group">
          <button id="wb-btn-undo" class="btn-icon btn-icon-sm" type="button" data-tooltip="Desfazer" data-shortcut="Ctrl+Z" aria-label="Desfazer"><i data-lucide="undo-2"></i></button>
          <button id="wb-btn-redo" class="btn-icon btn-icon-sm" type="button" data-tooltip="Refazer" data-shortcut="Ctrl+Y" aria-label="Refazer"><i data-lucide="redo-2"></i></button>
          <button id="wb-btn-zoom-reset" class="chip-btn mono" type="button" data-tooltip="Resetar zoom e posição">100%</button>
          <button id="wb-btn-export-png" class="btn-secondary" type="button" data-tooltip="Salvar o quadro como imagem PNG" style="height:30px; border-radius:999px;">
            <i data-lucide="image"></i>
            <span>Salvar imagem</span>
          </button>
        </div>
      </div>

      <div id="wb-viewport" class="wb-viewport">
        <div id="wb-konva-mount" class="wb-konva-mount"></div>
        <div id="wb-blocks-layer" class="wb-blocks-layer"></div>
      </div>

      <!-- Painel contextual de estilo e formas -->
      <div id="wb-style-popover" class="wb-context-pill" hidden>
        <div class="wb-color-dots">
          ${STROKE_COLORS.map((c) => `
            <button type="button" class="color-swatch${c === '#1F2330' ? ' active' : ''}" data-wb-color="${c}" style="background:${c};"></button>
          `).join('')}
        </div>
        <div class="wb-divider-v"></div>
        <div class="math-chips">
          <button type="button" class="chip-btn active" data-wb-width="2">Fino</button>
          <button type="button" class="chip-btn" data-wb-width="4">Médio</button>
          <button type="button" class="chip-btn" data-wb-width="7">Grosso</button>
        </div>
        <div class="wb-divider-v"></div>
        <div class="math-chips" id="wb-shape-kind-row">
          <button type="button" class="chip-btn active" data-wb-shape="rect">Retângulo</button>
          <button type="button" class="chip-btn" data-wb-shape="ellipse">Elipse</button>
          <button type="button" class="chip-btn" data-wb-shape="arrow">Seta</button>
          <button type="button" class="chip-btn" data-wb-shape="line">Linha</button>
        </div>
      </div>

      <!-- Menu flutuante + Adicionar -->
      <div id="wb-add-popover" class="popover-panel wb-add-popover" hidden>
        <button type="button" class="palette-item" data-wb-add="formula"><span class="palette-item-title">Fórmula LaTeX</span></button>
        <button type="button" class="palette-item" data-wb-add="image"><span class="palette-item-title">Imagem</span></button>
        <button type="button" class="palette-item" data-wb-add="plot"><span class="palette-item-title">Gráfico salvo</span></button>
        <button type="button" class="palette-item" data-wb-add="note"><span class="palette-item-title">Nota salva</span></button>
      </div>

      <input id="wb-image-input" type="file" accept="image/*" hidden />

      <!-- Barra de ferramentas flutuante centralizada na parte inferior -->
      <div class="wb-dock" role="toolbar" aria-label="Ferramentas do whiteboard">
        <button type="button" class="wb-tool-btn active" data-wb-tool="select" data-tooltip="Selecionar" data-shortcut="V"><i data-lucide="mouse-pointer"></i></button>
        <button type="button" class="wb-tool-btn" data-wb-tool="pan" data-tooltip="Mover canvas" data-shortcut="H"><i data-lucide="hand"></i></button>
        <button type="button" class="wb-tool-btn" data-wb-tool="pen" data-tooltip="Desenho à mão" data-shortcut="P"><i data-lucide="pencil"></i></button>
        <button type="button" class="wb-tool-btn" data-wb-tool="shape" data-tooltip="Formas" data-shortcut="S"><i data-lucide="shapes"></i></button>
        <button type="button" class="wb-tool-btn" data-wb-tool="text" data-tooltip="Texto" data-shortcut="T"><i data-lucide="type"></i></button>
        <button type="button" class="wb-tool-btn" data-wb-tool="eraser" data-tooltip="Apagar" data-shortcut="E"><i data-lucide="eraser"></i></button>
        <div class="wb-divider-v"></div>
        <button id="wb-btn-style" type="button" class="wb-tool-btn" data-tooltip="Cor e traço"><i data-lucide="palette"></i></button>
        <button id="wb-btn-add" type="button" class="wb-tool-btn wb-tool-accent" data-tooltip="Adicionar fórmula, imagem, gráfico ou nota"><i data-lucide="plus"></i></button>
      </div>
    </div>

    <!-- Modal de fórmula LaTeX para o Whiteboard -->
    <div id="wb-formula-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Fórmula no Whiteboard">
      <div class="modal-card" style="padding:18px; display:flex; flex-direction:column; gap:14px;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <strong style="font-size:15px;">Fórmula LaTeX</strong>
          <button id="wb-formula-close" class="btn-icon btn-icon-sm" type="button" aria-label="Fechar"><i data-lucide="x"></i></button>
        </div>
        <math-field id="wb-formula-field" virtual-keyboard-mode="manual"></math-field>
        <div id="wb-formula-preview" class="step-math" style="min-height:42px;"></div>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button id="wb-formula-cancel" class="btn-secondary" type="button">Cancelar</button>
          <button id="wb-formula-confirm" class="btn-primary" type="button">Aplicar</button>
        </div>
      </div>
    </div>

    <!-- Modal seletor de gráfico/nota para o Whiteboard -->
    <div id="wb-picker-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Adicionar item ao Whiteboard">
      <div class="modal-card" style="padding:18px; display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <strong id="wb-picker-title" style="font-size:15px;">Adicionar ao whiteboard</strong>
          <button id="wb-picker-close" class="btn-icon btn-icon-sm" type="button" aria-label="Fechar"><i data-lucide="x"></i></button>
        </div>
        <div id="wb-picker-list" class="palette-list" style="max-height:320px;"></div>
      </div>
    </div>
  `;

  refreshIcons(root);

  const viewportEl = document.getElementById('wb-viewport');
  const mountEl = document.getElementById('wb-konva-mount');
  const blocksLayer = document.getElementById('wb-blocks-layer');
  const titleInput = document.getElementById('wb-title-input');
  const saveStatusEl = document.getElementById('wb-save-status');
  const zoomBtn = document.getElementById('wb-btn-zoom-reset');
  const stylePopover = document.getElementById('wb-style-popover');
  const addPopover = document.getElementById('wb-add-popover');
  const imageInput = document.getElementById('wb-image-input');
  const formulaModal = document.getElementById('wb-formula-modal');
  const formulaField = document.getElementById('wb-formula-field');
  const formulaPreview = document.getElementById('wb-formula-preview');
  const pickerModal = document.getElementById('wb-picker-modal');
  const pickerTitle = document.getElementById('wb-picker-title');
  const pickerList = document.getElementById('wb-picker-list');

  let stage = null;
  let layer = null;
  let transformer = null;

  let currentItem = null;
  let shapesData = [];
  let blocksData = [];
  let undoStack = [];
  let redoStack = [];

  let activeTool = 'select';
  let shapeKind = 'rect';
  let strokeColor = '#1F2330';
  let strokeWidth = 2;
  let editingBlockId = null;
  let saveTimer = 0;

  let isDrawing = false;
  let draftShape = null;
  let drawOrigin = { x: 0, y: 0 };
  let isPanning = false;
  let panLast = { x: 0, y: 0 };

  // Estado da borracha
  let isErasing = false;
  let eraserSnapshotTaken = false;

  // Evita que duas reconstruções assíncronas se sobreponham (duplicava formas)
  let rebuildToken = 0;

  function getWorldTransform() {
    if (!stage) return { x: 0, y: 0, scale: 1 };
    return { x: stage.x(), y: stage.y(), scale: stage.scaleX() };
  }

  function syncOverlayTransform() {
    const { x, y, scale } = getWorldTransform();
    if (blocksLayer) {
      blocksLayer.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }
    if (viewportEl) {
      const gap = Math.max(12, 24 * scale);
      viewportEl.style.backgroundSize = `${gap}px ${gap}px`;
      viewportEl.style.backgroundPosition = `${x}px ${y}px`;
    }
    if (zoomBtn) {
      zoomBtn.textContent = `${Math.round(scale * 100)}%`;
    }
  }

  function snapshotUndo() {
    undoStack.push(JSON.stringify({ shapes: shapesData, blocks: blocksData }));
    if (undoStack.length > 35) undoStack.shift();
    redoStack = [];
  }

  function scheduleSave() {
    if (saveStatusEl) saveStatusEl.textContent = 'Salvando…';
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
      if (!currentItem) return;
      const title = titleInput?.value.trim() || 'Whiteboard';
      currentItem.title = title;
      currentItem.payload = { shapes: shapesData, blocks: blocksData };
      const updated = await updateItem(currentItem.id, { title, payload: currentItem.payload });
      if (updated) currentItem = updated;
      if (saveStatusEl) saveStatusEl.textContent = 'Salvo';
    }, 380);
  }

  function getWorldPointer() {
    const pos = stage.getPointerPosition();
    if (!pos) return { x: 100, y: 100 };
    const tr = stage.getAbsoluteTransform().copy();
    tr.invert();
    return tr.point(pos);
  }

  function syncShapesFromLayer() {
    if (!layer) return;
    const next = [];
    for (const node of layer.getChildren()) {
      if (node === transformer) continue;
      const id = node.id();
      const kind = node.getAttr('wbKind');
      if (!kind) continue;

      if (kind === 'pen') {
        next.push({
          id,
          kind: 'pen',
          points: node.points(),
          stroke: node.stroke(),
          strokeWidth: node.strokeWidth(),
          x: node.x(),
          y: node.y(),
        });
      } else if (kind === 'rect') {
        next.push({
          id,
          kind: 'rect',
          x: node.x(),
          y: node.y(),
          width: node.width() * node.scaleX(),
          height: node.height() * node.scaleY(),
          rotation: node.rotation(),
          stroke: node.stroke(),
          strokeWidth: node.strokeWidth(),
        });
      } else if (kind === 'ellipse') {
        next.push({
          id,
          kind: 'ellipse',
          x: node.x(),
          y: node.y(),
          radiusX: node.radiusX() * node.scaleX(),
          radiusY: node.radiusY() * node.scaleY(),
          rotation: node.rotation(),
          stroke: node.stroke(),
          strokeWidth: node.strokeWidth(),
        });
      } else if (kind === 'arrow' || kind === 'line') {
        next.push({
          id,
          kind,
          points: node.points(),
          x: node.x(),
          y: node.y(),
          stroke: node.stroke(),
          strokeWidth: node.strokeWidth(),
        });
      } else if (kind === 'text') {
        next.push({
          id,
          kind: 'text',
          x: node.x(),
          y: node.y(),
          text: node.text(),
          fill: node.fill(),
          fontSize: node.fontSize(),
          rotation: node.rotation(),
        });
      } else if (kind === 'image') {
        next.push({
          id,
          kind: 'image',
          assetId: node.getAttr('assetId'),
          x: node.x(),
          y: node.y(),
          width: node.width() * node.scaleX(),
          height: node.height() * node.scaleY(),
          rotation: node.rotation(),
        });
      }
    }
    shapesData = next;
  }

  async function rebuildKonvaShapes() {
    if (!layer || !window.Konva) return;
    const Konva = window.Konva;
    const myToken = ++rebuildToken;
    const builtNodes = [];

    for (const s of shapesData) {
      let node = null;
      const draggable = activeTool === 'select';

      if (s.kind === 'pen') {
        node = new Konva.Line({
          id: s.id,
          points: s.points,
          x: s.x || 0,
          y: s.y || 0,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          tension: 0.4,
          lineCap: 'round',
          lineJoin: 'round',
          draggable,
        });
      } else if (s.kind === 'rect') {
        node = new Konva.Rect({
          id: s.id,
          x: s.x,
          y: s.y,
          width: s.width,
          height: s.height,
          rotation: s.rotation || 0,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          cornerRadius: 8,
          draggable,
        });
      } else if (s.kind === 'ellipse') {
        node = new Konva.Ellipse({
          id: s.id,
          x: s.x,
          y: s.y,
          radiusX: s.radiusX,
          radiusY: s.radiusY,
          rotation: s.rotation || 0,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          draggable,
        });
      } else if (s.kind === 'arrow') {
        node = new Konva.Arrow({
          id: s.id,
          points: s.points,
          x: s.x || 0,
          y: s.y || 0,
          stroke: s.stroke,
          fill: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          pointerLength: 10,
          pointerWidth: 9,
          draggable,
        });
      } else if (s.kind === 'line') {
        node = new Konva.Line({
          id: s.id,
          points: s.points,
          x: s.x || 0,
          y: s.y || 0,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth || 2,
          lineCap: 'round',
          draggable,
        });
      } else if (s.kind === 'text') {
        node = new Konva.Text({
          id: s.id,
          x: s.x,
          y: s.y,
          text: s.text || 'Texto',
          fill: s.fill || strokeColor,
          fontSize: s.fontSize || 18,
          fontFamily: 'Inter, sans-serif',
          rotation: s.rotation || 0,
          draggable,
        });
        node.on('dblclick', () => {
          const nextText = window.prompt('Editar texto:', node.text());
          if (nextText !== null) {
            snapshotUndo();
            node.text(nextText);
            syncShapesFromLayer();
            scheduleSave();
            layer.batchDraw();
          }
        });
      } else if (s.kind === 'image') {
        const asset = await getAsset(s.assetId);
        if (asset?.dataUrl) {
          const img = new Image();
          img.src = asset.dataUrl;
          await new Promise((res) => { img.onload = res; img.onerror = res; });
          node = new Konva.Image({
            id: s.id,
            image: img,
            x: s.x,
            y: s.y,
            width: s.width || 220,
            height: s.height || 160,
            rotation: s.rotation || 0,
            draggable,
          });
          node.setAttr('assetId', s.assetId);
        }
      }

      // Outra reconstrução começou enquanto esta esperava (ex.: imagens): descarta esta
      if (myToken !== rebuildToken) return;

      if (node) {
        node.setAttr('wbKind', s.kind);

        // Área de clique maior para a borracha/seleção acertarem traços finos
        if (['pen', 'line', 'arrow', 'rect', 'ellipse'].includes(s.kind)) {
          node.hitStrokeWidth(Math.max(16, (s.strokeWidth || 2) + 12));
        }

        node.on('click tap', () => {
          if (activeTool === 'select') {
            transformer?.nodes([node]);
            layer.batchDraw();
          }
        });
        // O snapshot é tirado ANTES da mudança, para o "desfazer" voltar ao estado anterior
        node.on('dragstart transformstart', () => {
          snapshotUndo();
        });
        node.on('dragend transformend', () => {
          syncShapesFromLayer();
          scheduleSave();
        });
        builtNodes.push(node);
      }
    }

    // Só agora troca o conteúdo da camada (de uma vez, sem janela de duplicação)
    transformer?.nodes([]);
    layer.getChildren().slice().forEach((ch) => {
      if (ch !== transformer) ch.destroy();
    });
    for (const n of builtNodes) layer.add(n);

    transformer?.moveToTop();
    layer.batchDraw();
  }

  function renderBlocks() {
    if (!blocksLayer) return;
    blocksLayer.replaceChildren();

    const dark = isDarkTheme();

    for (const blk of blocksData) {
      const card = document.createElement('div');
      card.className = `wb-float-block wb-block-${blk.kind}`;
      card.style.left = `${blk.x}px`;
      card.style.top = `${blk.y}px`;

      const header = document.createElement('div');
      header.className = 'wb-block-head';

      const badge = document.createElement('span');
      badge.className = 'wb-block-tag';
      badge.textContent = blk.kind === 'formula' ? 'LaTeX' : blk.kind === 'plot' ? 'Gráfico' : 'Nota';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'wb-block-del';
      delBtn.textContent = '×';
      delBtn.title = 'Remover bloco';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        snapshotUndo();
        blocksData = blocksData.filter((b) => b.id !== blk.id);
        renderBlocks();
        scheduleSave();
      });

      header.append(badge, delBtn);
      card.appendChild(header);

      if (blk.kind === 'formula') {
        const mathDiv = document.createElement('div');
        mathDiv.className = 'wb-block-math';
        mathDiv.innerHTML = katexHtml(blk.latex || 'x^2 + y^2', true);
        card.appendChild(mathDiv);
        card.addEventListener('dblclick', () => {
          editingBlockId = blk.id;
          if (formulaField) formulaField.value = blk.latex || '';
          if (formulaPreview) renderKatex(formulaPreview, blk.latex || '', true);
          formulaModal?.classList.add('open');
        });
      } else if (blk.kind === 'plot') {
        const titleDiv = document.createElement('div');
        titleDiv.className = 'wb-block-title';
        titleDiv.textContent = blk.title || blk.exprAscii || 'Superfície';

        const thumb = document.createElement('canvas');
        thumb.width = 210;
        thumb.height = 120;
        thumb.className = 'wb-block-canvas';
        renderSurfaceThumbnail(thumb, blk, dark);

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'chip-btn';
        openBtn.style.marginTop = '6px';
        openBtn.textContent = 'Abrir no Visualizador';
        openBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          onOpenPlot?.(blk);
        });

        card.append(titleDiv, thumb, openBtn);
      } else if (blk.kind === 'note') {
        const titleDiv = document.createElement('div');
        titleDiv.className = 'wb-block-title';
        titleDiv.textContent = blk.title || 'Nota';

        const excerpt = document.createElement('p');
        excerpt.className = 'wb-block-excerpt';
        excerpt.textContent = blk.excerpt || '';

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'chip-btn';
        openBtn.textContent = 'Abrir nota';
        openBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (blk.itemId) {
            const note = await getItem(blk.itemId);
            if (note) onOpenNote?.(note);
          }
        });

        card.append(titleDiv, excerpt, openBtn);
      }

      // Arraste do bloco no plano mundial do whiteboard
      card.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button') || activeTool === 'pan') return;
        e.stopPropagation();
        if (activeTool === 'eraser') {
          snapshotUndo();
          blocksData = blocksData.filter((b) => b.id !== blk.id);
          renderBlocks();
          scheduleSave();
          return;
        }
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = blk.x;
        const origY = blk.y;
        const { scale } = getWorldTransform();
        let moved = false;

        const onMove = (me) => {
          const dx = (me.clientX - startX) / scale;
          const dy = (me.clientY - startY) / scale;
          if (Math.hypot(dx, dy) > 2) moved = true;
          blk.x = Math.round(origX + dx);
          blk.y = Math.round(origY + dy);
          card.style.left = `${blk.x}px`;
          card.style.top = `${blk.y}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          if (moved) {
            snapshotUndo();
            scheduleSave();
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      blocksLayer.appendChild(card);
    }
  }

  // Apaga a forma que estiver sob o ponteiro (usado no clique e ao arrastar a borracha)
  function eraseAtPointer() {
    if (!stage || !layer) return;
    const pos = stage.getPointerPosition();
    if (!pos) return;
    const hit = stage.getIntersection(pos);
    if (!hit || !hit.getAttr('wbKind')) return; // ignora vazio e o transformer
    if (!eraserSnapshotTaken) {
      snapshotUndo();
      eraserSnapshotTaken = true;
    }
    transformer?.nodes([]);
    hit.destroy();
    layer.batchDraw();
  }

  function initStageIfNeeded() {
    if (stage || typeof window === 'undefined' || !window.Konva || !mountEl || !viewportEl) return;
    const Konva = window.Konva;
    const rect = viewportEl.getBoundingClientRect();

    stage = new Konva.Stage({
      container: 'wb-konva-mount',
      width: Math.max(400, rect.width || 900),
      height: Math.max(320, rect.height || 540),
    });

    layer = new Konva.Layer();
    transformer = new Konva.Transformer({
      borderStroke: '#7B99D6',
      anchorStroke: '#7B99D6',
      anchorFill: '#FFFFFF',
      anchorSize: 8,
    });
    layer.add(transformer);
    stage.add(layer);

    stage.on('mousedown touchstart', (e) => {
      if (e.evt.button === 1 || activeTool === 'pan') {
        isPanning = true;
        panLast = { x: e.evt.clientX, y: e.evt.clientY };
        return;
      }

      if (activeTool === 'select') {
        if (e.target === stage) {
          transformer?.nodes([]);
          layer.batchDraw();
        }
        return;
      }

      if (activeTool === 'eraser') {
        isErasing = true;
        eraserSnapshotTaken = false;
        eraseAtPointer();
        return;
      }

      const pt = getWorldPointer();

      if (activeTool === 'text') {
        const textVal = window.prompt('Digite o texto:', 'Ponto crítico');
        if (textVal) {
          snapshotUndo();
          shapesData.push({
            id: `sh-${Date.now().toString(36)}`,
            kind: 'text',
            x: pt.x,
            y: pt.y,
            text: textVal,
            fill: strokeColor,
            fontSize: 18,
          });
          rebuildKonvaShapes();
          scheduleSave();
        }
        return;
      }

      if (activeTool === 'pen') {
        isDrawing = true;
        snapshotUndo();
        draftShape = new Konva.Line({
          id: `sh-${Date.now().toString(36)}`,
          points: [pt.x, pt.y],
          stroke: strokeColor,
          strokeWidth,
          tension: 0.4,
          lineCap: 'round',
          lineJoin: 'round',
        });
        draftShape.setAttr('wbKind', 'pen');
        layer.add(draftShape);
        return;
      }

      if (activeTool === 'shape') {
        isDrawing = true;
        snapshotUndo();
        drawOrigin = pt;
        const id = `sh-${Date.now().toString(36)}`;
        if (shapeKind === 'rect') {
          draftShape = new Konva.Rect({ id, x: pt.x, y: pt.y, width: 1, height: 1, stroke: strokeColor, strokeWidth, cornerRadius: 8 });
        } else if (shapeKind === 'ellipse') {
          draftShape = new Konva.Ellipse({ id, x: pt.x, y: pt.y, radiusX: 1, radiusY: 1, stroke: strokeColor, strokeWidth });
        } else if (shapeKind === 'arrow') {
          draftShape = new Konva.Arrow({ id, points: [pt.x, pt.y, pt.x, pt.y], stroke: strokeColor, fill: strokeColor, strokeWidth, pointerLength: 10, pointerWidth: 9 });
        } else {
          draftShape = new Konva.Line({ id, points: [pt.x, pt.y, pt.x, pt.y], stroke: strokeColor, strokeWidth, lineCap: 'round' });
        }
        draftShape.setAttr('wbKind', shapeKind);
        layer.add(draftShape);
      }
    });

    stage.on('mousemove touchmove', (e) => {
      if (isPanning) {
        const dx = e.evt.clientX - panLast.x;
        const dy = e.evt.clientY - panLast.y;
        panLast = { x: e.evt.clientX, y: e.evt.clientY };
        stage.position({ x: stage.x() + dx, y: stage.y() + dy });
        syncOverlayTransform();
        return;
      }

      if (isErasing) {
        eraseAtPointer();
        return;
      }

      if (!isDrawing || !draftShape) return;
      const pt = getWorldPointer();

      if (activeTool === 'pen') {
        draftShape.points(draftShape.points().concat([pt.x, pt.y]));
      } else if (activeTool === 'shape') {
        if (shapeKind === 'rect') {
          draftShape.x(Math.min(drawOrigin.x, pt.x));
          draftShape.y(Math.min(drawOrigin.y, pt.y));
          draftShape.width(Math.abs(pt.x - drawOrigin.x));
          draftShape.height(Math.abs(pt.y - drawOrigin.y));
        } else if (shapeKind === 'ellipse') {
          draftShape.x((drawOrigin.x + pt.x) * 0.5);
          draftShape.y((drawOrigin.y + pt.y) * 0.5);
          draftShape.radiusX(Math.abs(pt.x - drawOrigin.x) * 0.5);
          draftShape.radiusY(Math.abs(pt.y - drawOrigin.y) * 0.5);
        } else {
          draftShape.points([drawOrigin.x, drawOrigin.y, pt.x, pt.y]);
        }
      }
      layer.batchDraw();
    });

    const endDraw = () => {
      if (isPanning) isPanning = false;

      if (isErasing) {
        isErasing = false;
        if (eraserSnapshotTaken) {
          syncShapesFromLayer();
          scheduleSave();
        }
        eraserSnapshotTaken = false;
        return;
      }

      if (!isDrawing) return;
      isDrawing = false;
      draftShape = null;
      syncShapesFromLayer();
      rebuildKonvaShapes();
      scheduleSave();
    };

    stage.on('mouseup touchend', endDraw);
    window.addEventListener('mouseup', endDraw);

    // Zoom (roda do mouse / pinça no trackpad) e pan com trackpad
    viewportEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!stage) return;

      // Roda de mouse: deltaY grande e inteiro (ou deltaMode de linhas).
      // Pinça no trackpad chega com ctrlKey. Rolagem com dois dedos tem
      // valores pequenos/fracionados e deve mover o quadro, não dar zoom.
      const isMouseWheel = e.deltaMode === 1
        || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50);
      const shouldZoom = e.ctrlKey || e.metaKey || isMouseWheel;

      if (shouldZoom) {
        const oldScale = stage.scaleX();
        const rectVp = viewportEl.getBoundingClientRect();
        const pointer = { x: e.clientX - rectVp.left, y: e.clientY - rectVp.top };
        const mousePointTo = {
          x: (pointer.x - stage.x()) / oldScale,
          y: (pointer.y - stage.y()) / oldScale,
        };
        const factor = e.deltaY > 0 ? 0.92 : 1.08;
        const newScale = Math.max(0.25, Math.min(3.0, oldScale * factor));
        stage.scale({ x: newScale, y: newScale });
        stage.position({
          x: pointer.x - mousePointTo.x * newScale,
          y: pointer.y - mousePointTo.y * newScale,
        });
      } else {
        stage.position({ x: stage.x() - e.deltaX, y: stage.y() - e.deltaY });
      }
      syncOverlayTransform();
    }, { passive: false });
  }

  function resize() {
    if (!stage || !viewportEl) return;
    const rect = viewportEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      stage.width(rect.width);
      stage.height(rect.height);
      syncOverlayTransform();
    }
  }

  async function openWhiteboard(item) {
    initStageIfNeeded();
    if (!item) {
      const list = (await listItems()).filter((x) => x.type === 'whiteboard');
      item = list[0] || await createItem({
        folderId: null,
        type: 'whiteboard',
        title: 'Whiteboard — Cálculo II',
        payload: { shapes: [], blocks: [] },
      });
    } else {
      const fresh = await getItem(item.id);
      if (fresh) item = fresh;
    }

    currentItem = item;
    shapesData = structuredClone(item.payload?.shapes || []);
    blocksData = structuredClone(item.payload?.blocks || []);
    undoStack = [];
    redoStack = [];
    if (titleInput) titleInput.value = item.title;
    if (saveStatusEl) saveStatusEl.textContent = 'Salvo';

    resize();
    await rebuildKonvaShapes();
    renderBlocks();
    syncOverlayTransform();
  }

  function setTool(tool) {
    activeTool = tool;
    isErasing = false;
    root.querySelectorAll('[data-wb-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-wb-tool') === tool);
    });
    if (viewportEl) {
      viewportEl.style.cursor = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';
    }
    rebuildKonvaShapes();
  }

  root.querySelectorAll('[data-wb-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.getAttribute('data-wb-tool')));
  });

  document.getElementById('wb-btn-style')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (addPopover) addPopover.hidden = true;
    if (stylePopover) stylePopover.hidden = !stylePopover.hidden;
  });

  document.getElementById('wb-btn-add')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (stylePopover) stylePopover.hidden = true;
    if (addPopover) addPopover.hidden = !addPopover.hidden;
  });

  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#wb-style-popover') && !e.target.closest('#wb-btn-style')) {
      if (stylePopover) stylePopover.hidden = true;
    }
    if (!e.target.closest('#wb-add-popover') && !e.target.closest('#wb-btn-add')) {
      if (addPopover) addPopover.hidden = true;
    }
  });

  root.querySelectorAll('[data-wb-color]').forEach((sw) => {
    sw.addEventListener('click', () => {
      strokeColor = sw.getAttribute('data-wb-color');
      root.querySelectorAll('[data-wb-color]').forEach((x) => x.classList.toggle('active', x === sw));
    });
  });

  root.querySelectorAll('[data-wb-width]').forEach((btn) => {
    btn.addEventListener('click', () => {
      strokeWidth = Number(btn.getAttribute('data-wb-width'));
      root.querySelectorAll('[data-wb-width]').forEach((x) => x.classList.toggle('active', x === btn));
    });
  });

  root.querySelectorAll('[data-wb-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      shapeKind = btn.getAttribute('data-wb-shape');
      root.querySelectorAll('[data-wb-shape]').forEach((x) => x.classList.toggle('active', x === btn));
      setTool('shape');
    });
  });

  async function openItemPicker(kind) {
    if (!pickerModal || !pickerList || !pickerTitle) return;
    pickerTitle.textContent = kind === 'plot' ? 'Adicionar gráfico salvo' : 'Adicionar nota salva';
    const items = (await listItems()).filter((it) => it.type === kind);
    pickerList.replaceChildren();

    if (!items.length) {
      pickerList.innerHTML = `<div class="palette-empty">Nenhum(a) ${kind === 'plot' ? 'gráfico' : 'nota'} salvo(a) ainda.</div>`;
    } else {
      for (const it of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'palette-item';

        // textContent evita que um título com "<" ou HTML quebre/injete na lista
        const titleSpan = document.createElement('span');
        titleSpan.className = 'palette-item-title';
        titleSpan.textContent = it.title;
        const subSpan = document.createElement('span');
        subSpan.className = 'palette-item-sub';
        subSpan.textContent = kind;
        btn.append(titleSpan, subSpan);

        btn.addEventListener('click', () => {
          snapshotUndo();
          if (kind === 'plot') {
            blocksData.push({
              id: `blk-${Date.now().toString(36)}`,
              kind: 'plot',
              x: 120 + blocksData.length * 24,
              y: 120 + blocksData.length * 24,
              title: it.title,
              ...it.payload,
            });
          } else {
            const plain = String(it.payload?.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            blocksData.push({
              id: `blk-${Date.now().toString(36)}`,
              kind: 'note',
              itemId: it.id,
              x: 120 + blocksData.length * 24,
              y: 120 + blocksData.length * 24,
              title: it.title,
              excerpt: plain.slice(0, 140),
            });
          }
          renderBlocks();
          scheduleSave();
          pickerModal.classList.remove('open');
        });
        pickerList.appendChild(btn);
      }
    }

    pickerModal.classList.add('open');
  }

  root.querySelectorAll('[data-wb-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (addPopover) addPopover.hidden = true;
      const kind = btn.getAttribute('data-wb-add');
      if (kind === 'formula') {
        editingBlockId = null;
        if (formulaField) formulaField.value = 'D = f_{xx}f_{yy} - (f_{xy})^2';
        if (formulaPreview) renderKatex(formulaPreview, 'D = f_{xx}f_{yy} - (f_{xy})^2', true);
        formulaModal?.classList.add('open');
      } else if (kind === 'image') {
        imageInput?.click();
      } else if (kind === 'plot' || kind === 'note') {
        openItemPicker(kind);
      }
    });
  });

  imageInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentItem) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      const asset = await saveAsset({
        itemId: currentItem.id,
        mimeType: file.type,
        dataUrl,
      });
      snapshotUndo();
      shapesData.push({
        id: `sh-${Date.now().toString(36)}`,
        kind: 'image',
        assetId: asset.id,
        x: 120,
        y: 120,
        width: 240,
        height: 170,
      });
      await rebuildKonvaShapes();
      scheduleSave();
    };
    reader.readAsDataURL(file);
  });

  formulaField?.addEventListener('input', () => {
    if (formulaPreview) renderKatex(formulaPreview, formulaField.value || 'x', true);
  });

  const closeFormula = () => formulaModal?.classList.remove('open');
  document.getElementById('wb-formula-close')?.addEventListener('click', closeFormula);
  document.getElementById('wb-formula-cancel')?.addEventListener('click', closeFormula);
  document.getElementById('wb-formula-confirm')?.addEventListener('click', () => {
    const tex = (formulaField?.value || '').trim();
    if (tex) {
      snapshotUndo();
      if (editingBlockId) {
        const target = blocksData.find((b) => b.id === editingBlockId);
        if (target) target.latex = tex;
      } else {
        blocksData.push({
          id: `blk-${Date.now().toString(36)}`,
          kind: 'formula',
          x: 120 + blocksData.length * 20,
          y: 110 + blocksData.length * 20,
          latex: tex,
        });
      }
      renderBlocks();
      scheduleSave();
    }
    closeFormula();
  });

  document.getElementById('wb-picker-close')?.addEventListener('click', () => pickerModal?.classList.remove('open'));

  document.getElementById('wb-btn-undo')?.addEventListener('click', async () => {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify({ shapes: shapesData, blocks: blocksData }));
    const prev = JSON.parse(undoStack.pop());
    shapesData = prev.shapes || [];
    blocksData = prev.blocks || [];
    await rebuildKonvaShapes();
    renderBlocks();
    scheduleSave();
  });

  document.getElementById('wb-btn-redo')?.addEventListener('click', async () => {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify({ shapes: shapesData, blocks: blocksData }));
    const next = JSON.parse(redoStack.pop());
    shapesData = next.shapes || [];
    blocksData = next.blocks || [];
    await rebuildKonvaShapes();
    renderBlocks();
    scheduleSave();
  });

  zoomBtn?.addEventListener('click', () => {
    if (!stage) return;
    stage.scale({ x: 1, y: 1 });
    stage.position({ x: 0, y: 0 });
    syncOverlayTransform();
  });

  // Salva o PNG: no Chrome/Edge abre a janela "Salvar como" (escolher pasta e nome);
  // nos outros navegadores faz o download normal.
  async function saveBlobWithPicker(blob, filename) {
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'Imagem PNG', accept: { 'image/png': ['.png'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (err) {
        if (err?.name === 'AbortError') return false; // usuário cancelou
        // outro erro: cai para o download normal abaixo
      }
    }
    downloadBlob(blob, filename);
    return true;
  }

  document.getElementById('wb-btn-export-png')?.addEventListener('click', async () => {
    if (!stage || !layer) return;

    // Tira as alças de seleção da imagem
    transformer?.nodes([]);
    layer.batchDraw();

    const src = stage.toCanvas({ pixelRatio: 2 });
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; // fundo branco em vez de transparente
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);

    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (!blob) {
      showToast('Não foi possível gerar o PNG.', 'error');
      return;
    }

    const name = `${(currentItem?.title || 'whiteboard').replace(/[^\w\-À-ú]+/g, '-')}.png`;
    if (await saveBlobWithPicker(blob, name)) {
      showToast('Whiteboard salvo.', 'success');
    }
  });

  titleInput?.addEventListener('input', scheduleSave);
  document.getElementById('wb-btn-back')?.addEventListener('click', () => onBackToNotebooks?.(currentItem?.folderId ?? null));
  document.getElementById('wb-expand-sidebar')?.addEventListener('click', () => onExpandSidebar?.());

  return {
    openWhiteboard,
    ensureMounted() {
      window.requestAnimationFrame(async () => {
        if (!currentItem) await openWhiteboard(null);
        else resize();
      });
    },
    refreshTheme() {
      renderBlocks();
    },
    resize,
  };
}
