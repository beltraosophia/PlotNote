/**
 * Service Worker do PlotNote: mantém recursos locais e bibliotecas em cache
 * com caminhos relativos compatíveis com subdiretórios (ex.: /PlotNote/).
 */

const CACHE_NAME = 'plotnote-static-v1';

const LOCAL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/visualizer.css',
  './css/home.css',
  './css/analysis.css',
  './css/workspace-tools.css',
  './js/main.js',
  './js/core/state.js',
  './js/core/theme.js',
  './js/core/layout.js',
  './js/core/shortcuts.js',
  './js/core/commandPalette.js',
  './js/core/db.js',
  './js/core/exporter.js',
  './js/math/latexParser.js',
  './js/math/exprEvaluator.js',
  './js/math/nerdamerEngine.js',
  './js/math/criticalFinder.js',
  './js/math/criticalAnalyzer.js',
  './js/math/lagrangeSolver.js',
  './js/math/pyodideEngine.js',
  './js/plot/colorscales.js',
  './js/ui/icons.js',
  './js/ui/katexRender.js',
  './js/ui/toast.js',
  './js/ui/tooltips.js',
  './js/ui/infoPanel.js',
  './js/views/presets.js',
  './js/views/surfacePreview.js',
  './js/views/home.js',
  './js/views/visualizer.js',
  './js/views/analyzer.js',
  './js/views/lagrange.js',
  './js/views/calculator.js',
  './js/views/notebooks.js',
  './js/views/notes.js',
  './js/views/whiteboard.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(LOCAL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first com revalidação para recursos de CDN
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, copy));
        }
        return resp;
      });
    })
  );
});
