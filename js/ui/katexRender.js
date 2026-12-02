/**
 * Utilitário seguro para renderização de expressões matemáticas com KaTeX.
 */

export function renderKatex(element, latex, displayMode = false) {
  if (!element) return;
  const tex = String(latex || '').trim() || '0';

  if (typeof window !== 'undefined' && window.katex && typeof window.katex.render === 'function') {
    try {
      window.katex.render(tex, element, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
      return;
    } catch {
      // Fallback para texto simples em caso de erro de renderização
    }
  }
  element.textContent = tex;
}

export function katexHtml(latex, displayMode = false) {
  const tex = String(latex || '').trim() || '0';
  if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
    try {
      return window.katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return tex;
    }
  }
  return tex;
}
