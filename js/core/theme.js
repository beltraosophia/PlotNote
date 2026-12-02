/**
 * Gerenciamento de tema claro/escuro com persistência em localStorage.
 */

const STORAGE_KEY = 'plotnote.theme';
const themeListeners = new Set();

export function getTheme() {
  return document.documentElement.getAttribute('data-theme') || 'light';
}

export function isDarkTheme() {
  return getTheme() === 'dark';
}

export function onThemeChange(fn) {
  themeListeners.add(fn);
  return () => themeListeners.delete(fn);
}

function updateThemeButton(theme) {
  const label = document.getElementById('theme-label');
  const icon = document.getElementById('theme-icon');
  if (label) {
    label.textContent = theme === 'dark' ? 'Modo claro' : 'Modo escuro';
  }
  if (icon) {
    icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
    if (window.lucide?.createIcons) {
      window.lucide.createIcons({ root: icon.parentElement });
    }
  }
}

export function applyTheme(theme, persist = true) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // Ignora erro caso armazenamento esteja restrito
    }
  }
  updateThemeButton(normalized);
  for (const fn of themeListeners) fn(normalized);
}

export function toggleTheme() {
  applyTheme(isDarkTheme() ? 'light' : 'dark');
}

export function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }

  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved, false);
  } else {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light', false);
  }
}
