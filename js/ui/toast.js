/**
 * Notificações discretas (toast) no canto inferior direito.
 */

export function showToast(message, variant = 'info', duration = 3200) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${variant}`;
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 150ms ease, transform 150ms ease';
    window.setTimeout(() => toast.remove(), 160);
  }, duration);
}
