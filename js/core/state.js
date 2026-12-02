/**
 * Gerenciador de estado reativo das abas do visualizador e seleção ativa.
 */

import { findPresetById } from '../views/presets.js';

let tabSeq = 1;

function createTabFromPreset(preset) {
  const id = `tab-${tabSeq++}`;
  return {
    id,
    title: preset.title,
    presetId: preset.id,
    exprAscii: preset.exprAscii,
    exprLatex: preset.exprLatex,
    xMin: preset.xMin,
    xMax: preset.xMax,
    yMin: preset.yMin,
    yMax: preset.yMax,
    contourCount: preset.contourCount ?? 18,
    resolution: 55,
    colorscale: 'pastel',
    showCritical: true,
    showGradient: true,
    showProjection3D: false,
    viewMode: 'split',
    analysis: null,
    criticalPoints: [],
    selectedPointId: null,
    inspectedPoint: null,
    clamped3D: false,
  };
}

const initialPreset = findPresetById('sela-cubica');

const state = {
  activeView: 'home', // 'home' | 'visualizer' | 'analyzer' | 'lagrange'
  tabs: [createTabFromPreset(initialPreset)],
  activeTabId: 'tab-1',
  pyodideStatus: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
};

const listeners = new Set();

export function subscribeState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyState(reason = 'update') {
  for (const fn of listeners) {
    fn(state, reason);
  }
}

export function getState() {
  return state;
}

export function getActiveView() {
  return state.activeView;
}

export function setActiveView(view) {
  const allowed = new Set([
    'home',
    'visualizer',
    'analyzer',
    'lagrange',
    'calculator',
    'notebooks',
    'note',
    'whiteboard',
  ]);
  const normalized = allowed.has(view) ? view : 'home';
  if (state.activeView !== normalized) {
    state.activeView = normalized;
    notifyState('view-change');
  }
}

export function getActiveTab() {
  return state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0];
}

export function updateActiveTab(patch, reason = 'tab-update') {
  const tab = getActiveTab();
  if (!tab) return null;
  Object.assign(tab, patch);
  notifyState(reason);
  return tab;
}

export function setActiveTab(tabId) {
  if (state.tabs.some((t) => t.id === tabId)) {
    state.activeTabId = tabId;
    notifyState('tab-switch');
  }
}

export function addNewTab(preset) {
  const basePreset = preset || {
    id: null,
    title: `Função ${tabSeq}`,
    exprAscii: '-(x^2 + y^2) + 4',
    exprLatex: '-(x^2 + y^2) + 4',
    xMin: -3, xMax: 3, yMin: -3, yMax: 3,
    contourCount: 16,
  };
  const newTab = createTabFromPreset(basePreset);
  state.tabs.push(newTab);
  state.activeTabId = newTab.id;
  notifyState('tab-create');
  return newTab;
}

export function closeTab(tabId) {
  if (state.tabs.length <= 1) return;
  const idx = state.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return;
  state.tabs.splice(idx, 1);
  if (state.activeTabId === tabId) {
    const fallback = state.tabs[Math.min(idx, state.tabs.length - 1)];
    state.activeTabId = fallback.id;
  }
  notifyState('tab-close');
}
