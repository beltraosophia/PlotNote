/**
 * Tooltips posicionados dinamicamente para botões de ícone com exibição opcional do atalho.
 */

export function initTooltips() {
  const layer = document.getElementById('tooltip-layer');
  if (!layer) return;

  let activeTarget = null;

  function show(target) {
    const text = target.getAttribute('data-tooltip');
    if (!text) return;
    const shortcut = target.getAttribute('data-shortcut');
    activeTarget = target;

    layer.replaceChildren();
    const span = document.createElement('span');
    span.textContent = text;
    layer.appendChild(span);

    if (shortcut) {
      const kbd = document.createElement('kbd');
      kbd.textContent = shortcut;
      layer.appendChild(kbd);
    }

    layer.classList.add('visible');

    const rect = target.getBoundingClientRect();
    const tipRect = layer.getBoundingClientRect();
    const margin = 8;

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));

    let top = rect.bottom + 8;
    if (top + tipRect.height > window.innerHeight - margin) {
      top = rect.top - tipRect.height - 8;
    }

    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
  }

  function hide() {
    activeTarget = null;
    layer.classList.remove('visible');
  }

  document.addEventListener('mouseover', (e) => {
    const target = e.target.closest?.('[data-tooltip]');
    if (target) show(target);
  });

  document.addEventListener('mouseout', (e) => {
    if (!activeTarget) return;
    const related = e.relatedTarget?.closest?.('[data-tooltip]');
    if (related !== activeTarget) hide();
  });

  document.addEventListener('focusin', (e) => {
    const target = e.target.closest?.('[data-tooltip]');
    if (target) show(target);
  });

  document.addEventListener('focusout', () => hide());
  document.addEventListener('pointerdown', () => hide());
}
