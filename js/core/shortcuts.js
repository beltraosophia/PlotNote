/**
 * Registro central de atalhos de teclado da aplicação.
 */

function isEditingTarget(target) {
  if (!target) return false;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'MATH-FIELD') {
    return true;
  }
  return Boolean(target.isContentEditable);
}

export function initShortcuts(actions) {
  const shortcutsModal = document.getElementById('shortcuts-modal');
  const openModalBtn = document.getElementById('btn-open-shortcuts');
  const closeModalBtn = document.getElementById('btn-close-shortcuts');

  function setShortcutsModal(open) {
    shortcutsModal?.classList.toggle('open', open);
  }

  openModalBtn?.addEventListener('click', () => setShortcutsModal(true));
  closeModalBtn?.addEventListener('click', () => setShortcutsModal(false));
  shortcutsModal?.addEventListener('click', (e) => {
    if (e.target === shortcutsModal) setShortcutsModal(false);
  });

  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'k') {
      e.preventDefault();
      setShortcutsModal(false);
      actions.openPalette();
      return;
    }

    if (mod && key === 'b') {
      e.preventDefault();
      actions.toggleSidebar();
      return;
    }

    if (mod && key === 'i') {
      e.preventDefault();
      actions.toggleInfoPanel();
      return;
    }

    if (mod && e.key === 'Enter') {
      e.preventDefault();
      actions.plotActive();
      return;
    }

    if (e.altKey && key === 't') {
      e.preventDefault();
      actions.toggleTheme();
      return;
    }

    if (e.altKey && key === 'n') {
      e.preventDefault();
      actions.newTab();
      return;
    }

    if (e.altKey && key === 'h') {
      e.preventDefault();
      actions.goHome();
      return;
    }

    if (e.altKey && key === 'v') {
      e.preventDefault();
      actions.goVisualizer();
      return;
    }

    if (e.altKey && key === 'a') {
      e.preventDefault();
      actions.goAnalyzer();
      return;
    }

    if (e.altKey && key === 'l') {
      e.preventDefault();
      actions.goLagrange();
      return;
    }

    if (e.altKey && key === 'c') {
      e.preventDefault();
      actions.goCalculator();
      return;
    }

    if (e.altKey && key === 'f') {
      e.preventDefault();
      actions.goNotebooks();
      return;
    }

    if (e.altKey && key === 'w') {
      e.preventDefault();
      actions.goWhiteboard();
      return;
    }

    if (e.key === 'Escape') {
      actions.closePalette();
      setShortcutsModal(false);
      return;
    }

    if (!isEditingTarget(e.target) && e.key === '?') {
      e.preventDefault();
      const isOpen = shortcutsModal?.classList.contains('open');
      setShortcutsModal(!isOpen);
    }
  });
}
