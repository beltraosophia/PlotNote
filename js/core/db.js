/**
 * Camada de persistência local em IndexedDB usando Dexie.js,
 * com fallback em memória para ambientes sem IndexedDB.
 */

const DB_NAME = 'PlotNoteDB';
const listeners = new Set();

let dexieDb = null;
let initialized = false;

// Fallback em memória quando Dexie/IndexedDB não estão disponíveis
const memStore = {
  folders: new Map(),
  items: new Map(),
  calcHistory: [],
  assets: new Map(),
  seq: 1,
};

function notifyDB(reason = 'change') {
  for (const fn of listeners) fn(reason);
}

export function onDBChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function computeByteSize(obj) {
  const json = typeof obj === 'string' ? obj : JSON.stringify(obj || {});
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function getDbDriver() {
  if (dexieDb) return dexieDb;
  if (typeof window !== 'undefined' && typeof window.Dexie === 'function') {
    const db = new window.Dexie(DB_NAME);
    db.version(1).stores({
      folders: 'id, parentId, name, color, pinned, createdAt, updatedAt',
      items: 'id, folderId, type, title, pinned, *tags, sizeBytes, createdAt, updatedAt',
      calcHistory: '++id, createdAt, operation, exprAscii',
      assets: 'id, itemId, mimeType, sizeBytes, createdAt',
    });
    dexieDb = db;
    return dexieDb;
  }
  return null;
}

async function seedInitialData() {
  const existingFolders = await listFolders();
  if (existingFolders.length > 0) return;

  const now = new Date().toISOString();
  const f1 = await createFolder({
    id: 'folder-extremos',
    parentId: null,
    name: 'Cálculo II — Extremos',
    color: '#F89A7B',
    pinned: true,
    createdAt: now,
    updatedAt: now,
  }, { silent: true });

  const f2 = await createFolder({
    id: 'folder-lagrange',
    parentId: null,
    name: 'Multiplicadores de Lagrange',
    color: '#7B99D6',
    pinned: false,
    createdAt: now,
    updatedAt: now,
  }, { silent: true });

  await createItem({
    id: 'item-nota-hessiana',
    folderId: f1.id,
    type: 'note',
    title: 'Resumo — Teste da Hessiana',
    pinned: true,
    tags: ['Cálculo II', 'Hessiana'],
    payload: {
      html: '<h2>Critério da Segunda Derivada</h2><p>Para uma função diferenciável de duas variáveis, os pontos críticos satisfazem <span class="note-katex-inline" data-latex="\\nabla f(x_0, y_0) = (0, 0)"></span>.</p><div class="note-katex-block" data-latex="D(x_0, y_0) = f_{xx}(x_0, y_0)\\,f_{yy}(x_0, y_0) - \\left(f_{xy}(x_0, y_0)\\right)^2"></div><ul><li><strong>D &gt; 0 e fₓₓ &lt; 0:</strong> máximo local.</li><li><strong>D &gt; 0 e fₓₓ &gt; 0:</strong> mínimo local.</li><li><strong>D &lt; 0:</strong> ponto de sela.</li><li><strong>D = 0:</strong> teste inconclusivo.</li></ul>',
      embeds: [],
    },
  }, { silent: true });

  await createItem({
    id: 'item-plot-sela',
    folderId: f1.id,
    type: 'plot',
    title: 'Sela Cúbica',
    pinned: false,
    tags: ['Superfície 3D'],
    payload: {
      exprAscii: 'x^3 - 3*x*y + y^3',
      exprLatex: 'x^3 - 3xy + y^3',
      xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
      contourCount: 22,
      colorscale: 'pastel',
    },
  }, { silent: true });

  await createItem({
    id: 'item-wb-lagrange',
    folderId: f2.id,
    type: 'whiteboard',
    title: 'Quadro — Geometria de ∇f = λ∇g',
    pinned: false,
    tags: ['Lagrange'],
    payload: {
      shapes: [],
      blocks: [
        {
          id: 'blk-intro-1',
          kind: 'formula',
          x: 110,
          y: 90,
          latex: '\\nabla f(x_0, y_0) = \\lambda \\nabla g(x_0, y_0), \\quad g(x_0, y_0) = k',
        },
        {
          id: 'blk-intro-2',
          kind: 'plot',
          x: 110,
          y: 205,
          title: 'Paraboloide Hiperbólico',
          exprAscii: 'x^2 - y^2',
          exprLatex: 'x^2 - y^2',
          xMin: -3, xMax: 3, yMin: -3, yMax: 3,
        },
      ],
    },
  }, { silent: true });
}

export async function initDB() {
  if (initialized) return;
  getDbDriver();
  await seedInitialData();
  initialized = true;
}

/* -------------------- Pastas -------------------- */

export async function listFolders() {
  const db = getDbDriver();
  if (db) {
    return db.folders.orderBy('name').toArray();
  }
  return Array.from(memStore.folders.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getFolder(id) {
  const db = getDbDriver();
  if (db) return db.folders.get(id);
  return memStore.folders.get(id) || null;
}

export async function createFolder(data, opts = {}) {
  const now = new Date().toISOString();
  const folder = {
    id: data.id || uid('fld'),
    parentId: data.parentId ?? null,
    name: String(data.name || 'Nova pasta').trim() || 'Nova pasta',
    color: data.color || '#7B99D6',
    pinned: Boolean(data.pinned),
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };
  const db = getDbDriver();
  if (db) await db.folders.put(folder);
  else memStore.folders.set(folder.id, folder);

  if (!opts.silent) notifyDB('folder-create');
  return folder;
}

export async function updateFolder(id, patch, opts = {}) {
  const existing = await getFolder(id);
  if (!existing) return null;
  const next = {
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  };
  const db = getDbDriver();
  if (db) await db.folders.put(next);
  else memStore.folders.set(id, next);

  if (!opts.silent) notifyDB('folder-update');
  return next;
}

export async function moveFolder(folderId, targetParentId) {
  if (folderId === targetParentId) return false;
  const folders = await listFolders();
  let cursor = targetParentId;
  while (cursor) {
    if (cursor === folderId) return false; // Evita ciclos na árvore
    const f = folders.find((x) => x.id === cursor);
    cursor = f ? f.parentId : null;
  }
  await updateFolder(folderId, { parentId: targetParentId ?? null });
  return true;
}

export async function duplicateFolder(folderId) {
  const src = await getFolder(folderId);
  if (!src) return null;
  const copy = await createFolder({
    parentId: src.parentId,
    name: `${src.name} (cópia)`,
    color: src.color,
    pinned: false,
  }, { silent: true });

  const allItems = await listItems();
  for (const item of allItems.filter((it) => it.folderId === folderId)) {
    await createItem({
      folderId: copy.id,
      type: item.type,
      title: item.title,
      tags: [...(item.tags || [])],
      payload: structuredClone(item.payload),
    }, { silent: true });
  }
  notifyDB('folder-duplicate');
  return copy;
}

export async function deleteFolder(folderId) {
  const folders = await listFolders();
  const toDelete = new Set([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && toDelete.has(f.parentId) && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        changed = true;
      }
    }
  }

  const allItems = await listItems();
  const db = getDbDriver();
  for (const it of allItems) {
    if (toDelete.has(it.folderId)) {
      await deleteItem(it.id, { silent: true });
    }
  }

  for (const fid of toDelete) {
    if (db) await db.folders.delete(fid);
    else memStore.folders.delete(fid);
  }
  notifyDB('folder-delete');
}

/* -------------------- Itens (Notas, Cálculos, Gráficos, Whiteboards) -------------------- */

export async function listItems(folderId = undefined) {
  const db = getDbDriver();
  let list = [];
  if (db) {
    list = folderId !== undefined
      ? await db.items.where('folderId').equals(folderId).toArray()
      : await db.items.toArray();
  } else {
    list = Array.from(memStore.items.values());
    if (folderId !== undefined) list = list.filter((it) => it.folderId === folderId);
  }
  return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function getItem(id) {
  const db = getDbDriver();
  if (db) return db.items.get(id);
  return memStore.items.get(id) || null;
}

export async function createItem(data, opts = {}) {
  const now = new Date().toISOString();
  const payload = data.payload || {};
  const item = {
    id: data.id || uid(data.type || 'item'),
    folderId: data.folderId ?? null,
    type: data.type || 'note',
    title: String(data.title || 'Sem título').trim() || 'Sem título',
    pinned: Boolean(data.pinned),
    tags: Array.isArray(data.tags) ? data.tags : [],
    payload,
    sizeBytes: computeByteSize(payload),
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };

  const db = getDbDriver();
  if (db) await db.items.put(item);
  else memStore.items.set(item.id, item);

  if (!opts.silent) notifyDB('item-create');
  return item;
}

export async function updateItem(id, patch, opts = {}) {
  const existing = await getItem(id);
  if (!existing) return null;
  const nextPayload = patch.payload !== undefined ? patch.payload : existing.payload;
  const next = {
    ...existing,
    ...patch,
    id: existing.id,
    payload: nextPayload,
    sizeBytes: computeByteSize(nextPayload),
    updatedAt: new Date().toISOString(),
  };

  const db = getDbDriver();
  if (db) await db.items.put(next);
  else memStore.items.set(id, next);

  if (!opts.silent) notifyDB('item-update');
  return next;
}

export async function moveItem(itemId, targetFolderId) {
  return updateItem(itemId, { folderId: targetFolderId ?? null });
}

export async function duplicateItem(itemId) {
  const src = await getItem(itemId);
  if (!src) return null;
  return createItem({
    folderId: src.folderId,
    type: src.type,
    title: `${src.title} (cópia)`,
    pinned: false,
    tags: [...(src.tags || [])],
    payload: structuredClone(src.payload),
  });
}

export async function deleteItem(itemId, opts = {}) {
  const db = getDbDriver();
  if (db) {
    await db.items.delete(itemId);
    const linked = await db.assets.where('itemId').equals(itemId).toArray();
    for (const a of linked) await db.assets.delete(a.id);
  } else {
    memStore.items.delete(itemId);
    for (const [aid, asset] of memStore.assets.entries()) {
      if (asset.itemId === itemId) memStore.assets.delete(aid);
    }
  }
  if (!opts.silent) notifyDB('item-delete');
}

export function computeFolderStats(folderId, allFolders, allItems) {
  const ids = new Set([folderId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of allFolders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        added = true;
      }
    }
  }
  const itemsInside = allItems.filter((it) => ids.has(it.folderId));
  const subfoldersCount = allFolders.filter((f) => f.parentId === folderId).length;
  const totalBytes = itemsInside.reduce((acc, it) => acc + (it.sizeBytes || 0), 0);
  return {
    itemCount: itemsInside.length,
    subfoldersCount,
    totalBytes,
    previewItems: itemsInside.slice(0, 3),
  };
}

/* -------------------- Histórico da Calculadora -------------------- */

export async function addCalcHistory(entry) {
  const record = {
    createdAt: new Date().toISOString(),
    operation: entry.operation,
    exprAscii: entry.exprAscii,
    exprLatex: entry.exprLatex,
    pointX: entry.pointX ?? null,
    pointY: entry.pointY ?? null,
    resultLatex: entry.resultLatex,
    summary: entry.summary || '',
  };
  const db = getDbDriver();
  if (db) {
    record.id = await db.calcHistory.add(record);
  } else {
    record.id = memStore.seq++;
    memStore.calcHistory.push(record);
  }
  notifyDB('calc-history');
  return record;
}

export async function listCalcHistory(limit = 40) {
  const db = getDbDriver();
  if (db) {
    return db.calcHistory.reverse().limit(limit).toArray();
  }
  return [...memStore.calcHistory].reverse().slice(0, limit);
}

export async function clearCalcHistory() {
  const db = getDbDriver();
  if (db) await db.calcHistory.clear();
  else memStore.calcHistory.length = 0;
  notifyDB('calc-history-clear');
}

/* -------------------- Assets (Imagens do Whiteboard / Notas) -------------------- */

export async function saveAsset({ id, itemId, mimeType, dataUrl }) {
  const now = new Date().toISOString();
  const asset = {
    id: id || uid('ast'),
    itemId: itemId || null,
    mimeType: mimeType || 'image/png',
    dataUrl,
    sizeBytes: computeByteSize(dataUrl),
    createdAt: now,
  };
  const db = getDbDriver();
  if (db) await db.assets.put(asset);
  else memStore.assets.set(asset.id, asset);
  notifyDB('asset-save');
  return asset;
}

export async function getAsset(id) {
  const db = getDbDriver();
  if (db) return db.assets.get(id);
  return memStore.assets.get(id) || null;
}

export async function listAssets() {
  const db = getDbDriver();
  if (db) return db.assets.toArray();
  return Array.from(memStore.assets.values());
}

/* -------------------- Busca e Backup -------------------- */

function extractSearchText(item) {
  const p = item.payload || {};
  const parts = [
    item.title,
    (item.tags || []).join(' '),
    p.exprAscii,
    p.exprLatex,
    p.resultLatex,
    p.html ? String(p.html).replace(/<[^>]+>/g, ' ') : '',
    p.blocks ? p.blocks.map((b) => `${b.title || ''} ${b.latex || ''} ${b.text || ''}`).join(' ') : '',
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export async function searchWorkspace(query) {
  const q = String(query || '').trim().toLowerCase();
  const [folders, items] = await Promise.all([listFolders(), listItems()]);
  if (!q) return { folders, items };

  return {
    folders: folders.filter((f) => f.name.toLowerCase().includes(q)),
    items: items.filter((it) => extractSearchText(it).includes(q)),
  };
}

export async function collectBackupPayload() {
  const [folders, items, calcHistory, assets] = await Promise.all([
    listFolders(),
    listItems(),
    listCalcHistory(200),
    listAssets(),
  ]);
  return {
    app: 'PlotNote',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    folders,
    items,
    calcHistory,
    assets,
  };
}

export async function restoreBackupPayload(payload) {
  if (!payload || payload.app !== 'PlotNote' || !Array.isArray(payload.folders) || !Array.isArray(payload.items)) {
    throw new Error('Arquivo de backup inválido ou incompatível com o PlotNote.');
  }

  const db = getDbDriver();
  if (db) {
    await db.transaction('rw', db.folders, db.items, db.calcHistory, db.assets, async () => {
      await db.folders.clear();
      await db.items.clear();
      await db.calcHistory.clear();
      await db.assets.clear();

      if (payload.folders.length) await db.folders.bulkPut(payload.folders);
      if (payload.items.length) await db.items.bulkPut(payload.items);
      if (Array.isArray(payload.calcHistory) && payload.calcHistory.length) {
        await db.calcHistory.bulkPut(payload.calcHistory);
      }
      if (Array.isArray(payload.assets) && payload.assets.length) {
        await db.assets.bulkPut(payload.assets);
      }
    });
  } else {
    memStore.folders.clear();
    memStore.items.clear();
    memStore.calcHistory.length = 0;
    memStore.assets.clear();
    payload.folders.forEach((f) => memStore.folders.set(f.id, f));
    payload.items.forEach((it) => memStore.items.set(it.id, it));
    (payload.calcHistory || []).forEach((h) => memStore.calcHistory.push(h));
    (payload.assets || []).forEach((a) => memStore.assets.set(a.id, a));
  }

  notifyDB('backup-restore');
}
