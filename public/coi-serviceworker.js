/* Cross-Origin Isolation Service Worker for GitHub Pages (enables SharedArrayBuffer for PurrNet Cheetah WASM) */
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.status === 0) return res;
          const headers = new Headers(res.headers);
          headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
          headers.set('Cross-Origin-Opener-Policy', 'same-origin');
          headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
          return new Response(res.body, {
            status: res.status,
            statusText: res.statusText,
            headers,
          });
        })
        .catch(() => fetch(req))
    );
  });
} else if (
  !window.crossOriginIsolated &&
  window.isSecureContext &&
  'serviceWorker' in navigator &&
  !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
) {
  navigator.serviceWorker
    .register('./coi-serviceworker.js')
    .then((reg) => {
      if (reg.active && !navigator.serviceWorker.controller && !sessionStorage.getItem('az_coi_reloaded')) {
        sessionStorage.setItem('az_coi_reloaded', '1');
        window.location.reload();
      } else {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'activated' && !window.crossOriginIsolated && !sessionStorage.getItem('az_coi_reloaded')) {
              sessionStorage.setItem('az_coi_reloaded', '1');
              window.location.reload();
            }
          });
        });
      }
    })
    .catch(() => {
      // Service worker registration failed — solo mode still runs normally
    });
}
