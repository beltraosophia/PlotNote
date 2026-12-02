/**
 * Reaplicação segura dos ícones Lucide após atualizações dinâmicas do DOM.
 */

export function refreshIcons(root = document) {
  if (typeof window !== 'undefined' && window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons({ root });
  }
}
