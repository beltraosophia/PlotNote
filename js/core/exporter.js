/**
 * Exportação e importação de dados do PlotNote:
 * - Gráficos Plotly em PNG e SVG
 * - Backup completo em JSON (e ZIP via JSZip quando houver imagens/assets)
 * - Notas em Markdown (.md) e impressão em PDF com KaTeX
 */

import { collectBackupPayload, restoreBackupPayload } from './db.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Converte um data URL (base64 ou URL-encoded, como o SVG do Plotly) em Blob, sem usar fetch. */
function dataUrlToBlob(dataUrl) {
  const str = String(dataUrl || '');
  const comma = str.indexOf(',');
  if (comma < 0) throw new Error('Imagem gerada em formato inesperado.');
  const header = str.slice(0, comma);
  const data = str.slice(comma + 1);
  const mime = /data:([^;,]+)/.exec(header)?.[1] || 'application/octet-stream';

  if (/;base64/i.test(header)) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(data)], { type: mime });
}

/** Encontra o elemento "graph div" do Plotly, mesmo que receba um contêiner em volta dele. */
function resolvePlotlyGraphDiv(el) {
  if (!el) return null;
  if (el.data && el.layout) return el;
  return el.querySelector?.('.js-plotly-plot') || el.closest?.('.js-plotly-plot') || null;
}

/**
 * Exporta um gráfico Plotly como PNG ou SVG.
 * Retorna uma Promise: quem chama deve usar `await` (ou .catch) para tratar erros.
 *
 * Usa Plotly.toImage + download próprio, em vez de Plotly.downloadImage, para
 * não depender do mecanismo interno de download do Plotly e poder reportar erros.
 */
export async function exportPlotImage(plotEl, filename, format = 'png') {
  const gd = resolvePlotlyGraphDiv(plotEl);
  if (!window.Plotly || !gd) {
    throw new Error('Gráfico indisponível para exportação.');
  }

  const safeName = String(filename || 'plotnote-grafico').replace(/[^\w\-À-ú]+/g, '-');
  const fmt = format === 'svg' ? 'svg' : 'png';

  const dataUrl = await window.Plotly.toImage(gd, {
    format: fmt,
    width: 1200,
    height: 860,
    scale: 2,
  });

  downloadBlob(dataUrlToBlob(dataUrl), `${safeName}.${fmt}`);
}

function dataUrlToUint8(dataUrl) {
  const [header, base64] = String(dataUrl).split(',');
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const mimeMatch = /data:([^;]+)/.exec(header || '');
  return { bytes, mime: mimeMatch ? mimeMatch[1] : 'image/png' };
}

function uint8ToDataUrl(bytes, mime = 'image/png') {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Exporta backup completo em JSON ou ZIP (automaticamente quando houver imagens em assets).
 */
export async function exportFullBackup({ forceZip = false } = {}) {
  const payload = await collectBackupPayload();
  const stamp = new Date().toISOString().slice(0, 10);
  const hasImages = Array.isArray(payload.assets) && payload.assets.length > 0;

  if ((hasImages || forceZip) && typeof window !== 'undefined' && window.JSZip) {
    const zip = new window.JSZip();
    const assetFolder = zip.folder('assets');
    const cleanAssets = [];

    for (const asset of payload.assets || []) {
      const { bytes, mime } = dataUrlToUint8(asset.dataUrl);
      // "image/svg+xml" -> "svg" (evita extensão "svg+xml")
      const ext = (mime.split('/')[1] || 'png').split('+')[0];
      const fileName = `${asset.id}.${ext}`;
      assetFolder.file(fileName, bytes);
      cleanAssets.push({
        id: asset.id,
        itemId: asset.itemId,
        mimeType: asset.mimeType || mime,
        file: `assets/${fileName}`,
        sizeBytes: asset.sizeBytes,
        createdAt: asset.createdAt,
      });
    }

    zip.file('backup.json', JSON.stringify({ ...payload, assets: cleanAssets }, null, 2));
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `plotnote-backup-${stamp}.zip`);
    return { format: 'zip', count: payload.items.length };
  }

  const jsonBlob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(jsonBlob, `plotnote-backup-${stamp}.json`);
  return { format: 'json', count: payload.items.length };
}

/**
 * Importa backup completo a partir de arquivo .json ou .zip.
 */
export async function importFullBackup(file) {
  if (!file) throw new Error('Nenhum arquivo selecionado.');
  const name = (file.name || '').toLowerCase();

  if (name.endsWith('.zip')) {
    if (typeof window === 'undefined' || !window.JSZip) {
      throw new Error('Biblioteca JSZip indisponível para leitura de arquivo ZIP.');
    }
    const zip = await window.JSZip.loadAsync(file);
    const jsonEntry = zip.file('backup.json');
    if (!jsonEntry) throw new Error('O arquivo ZIP não contém backup.json.');
    const payload = JSON.parse(await jsonEntry.async('text'));

    const hydratedAssets = [];
    for (const asset of payload.assets || []) {
      if (asset.dataUrl) {
        hydratedAssets.push(asset);
      } else if (asset.file && zip.file(asset.file)) {
        const bytes = await zip.file(asset.file).async('uint8array');
        hydratedAssets.push({
          ...asset,
          dataUrl: uint8ToDataUrl(bytes, asset.mimeType || 'image/png'),
        });
      }
    }
    payload.assets = hydratedAssets;
    await restoreBackupPayload(payload);
    return { folders: payload.folders.length, items: payload.items.length };
  }

  const text = await file.text();
  const payload = JSON.parse(text);
  await restoreBackupPayload(payload);
  return { folders: payload.folders.length, items: payload.items.length };
}

function stripTags(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function htmlTableToMarkdown(tableHtml) {
  const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (!rows.length) return '';
  const matrix = rows.map((r) =>
    [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => stripTags(c[1]).replace(/\|/g, '\\|'))
  ).filter((r) => r.length > 0);
  if (!matrix.length) return '';

  const cols = Math.max(...matrix.map((r) => r.length));
  const norm = matrix.map((r) => Array.from({ length: cols }, (_, i) => r[i] || ''));
  const header = `| ${norm[0].join(' | ')} |`;
  const sep = `| ${norm[0].map(() => '---').join(' | ')} |`;
  const body = norm.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n');
  return `\n${header}\n${sep}${body ? `\n${body}` : ''}\n`;
}

/**
 * Converte uma nota do PlotNote (HTML + blocos LaTeX + embeds) em Markdown limpo.
 */
export function notePayloadToMarkdown(item) {
  const title = item?.title || 'Nota';
  let md = String(item?.payload?.html || '');

  // Fórmulas LaTeX embutidas
  md = md.replace(/<div[^>]*class="[^"]*note-katex-block[^"]*"[^>]*data-latex="([^"]*)"[^>]*>[\s\S]*?<\/div>/gi, (_, tex) => `\n$$\n${tex}\n$$\n`);
  md = md.replace(/<span[^>]*class="[^"]*note-katex-inline[^"]*"[^>]*data-latex="([^"]*)"[^>]*>[\s\S]*?<\/span>/gi, (_, tex) => `$${tex}$`);

  // Tabelas HTML
  md = md.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (full) => htmlTableToMarkdown(full));

  // Blocos de código e cabeçalhos
  md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, code) => `\n\`\`\`\n${stripTags(code)}\n\`\`\`\n`);
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n# ${stripTags(t)}\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n## ${stripTags(t)}\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n### ${stripTags(t)}\n`);
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, t) => `\n> ${stripTags(t)}\n`);

  // Listas e formatação inline
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `- ${stripTags(t)}\n`);
  md = md.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, t) => `**${stripTags(t)}**`);
  md = md.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, t) => `*${stripTags(t)}*`);
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, t) => `\`${stripTags(t)}\``);
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => `${t}\n\n`);
  md = md.replace(/<[^>]+>/g, '');
  md = md
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const embeds = item?.payload?.embeds || [];
  let embedsMd = '';
  if (embeds.length) {
    embedsMd = '\n\n---\n\n## Elementos anexados\n\n' + embeds.map((emb) => {
      if (emb.kind === 'calc') {
        return `### ${emb.title || 'Cálculo'}\n$$\n${emb.resultLatex || emb.exprLatex || ''}\n$$`;
      }
      return `### ${emb.title || 'Gráfico 3D / Curvas de Nível'}\n- Expressão: \`${emb.exprAscii || ''}\`\n- Domínio: x ∈ [${emb.xMin}, ${emb.xMax}], y ∈ [${emb.yMin}, ${emb.yMax}]`;
    }).join('\n\n');
  }

  return `# ${title}\n\n${md}${embedsMd}\n`;
}

export function exportNoteAsMarkdown(item) {
  const content = notePayloadToMarkdown(item);
  const safeName = String(item?.title || 'nota').replace(/[^\w\-À-ú]+/g, '-').toLowerCase();
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  downloadBlob(blob, `${safeName}.md`);
}

export function exportNoteAsPDF(item, renderedHtml) {
  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) {
    window.print();
    return;
  }

  const title = escapeHtml(item?.title || 'Nota — PlotNote');
  win.document.open();
  win.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <style>
    body { font-family: Inter, -apple-system, sans-serif; color: #1F2330; margin: 36px auto; max-width: 780px; line-height: 1.6; }
    h1.doc-title { font-family: Georgia, serif; font-size: 2.1rem; font-weight: 400; margin: 0 0 18px; border-bottom: 1px solid #e5e7eb; padding-bottom: 10px; }
    table { border-collapse: collapse; width: 100%; margin: 14px 0; }
    th, td { border: 1px solid #d1d5db; padding: 7px 10px; text-align: left; }
    pre { background: #f5f6f8; padding: 12px; border-radius: 8px; overflow-x: auto; }
    .embed-box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px 14px; margin: 12px 0; break-inside: avoid; }
  </style>
</head>
<body>
  <h1 class="doc-title">${title}</h1>
  <div>${renderedHtml || item?.payload?.html || ''}</div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`);
  win.document.close();
}
