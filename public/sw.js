// Service worker: cachea el "app shell" para que el juego abra al instante
// y siga arrancando sin conexión. Las llamadas a /api/ nunca se cachean.

const CACHE = 'millonario-ins-v2';

const APP_SHELL = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/game.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch(err => console.warn('No se pudo precachear todo el app shell:', err))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Solo GET del mismo origen
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // La API siempre va a la red: el estado del juego nunca debe servirse de caché
  if (url.pathname.startsWith('/api/')) return;

  // /planta-3d/ es una página independiente (mapa 3D): no se cachea ni pasa
  // por el respaldo de navegación, para no sobrescribir el index.html del juego
  if (url.pathname.startsWith('/planta-3d')) return;

  // Navegaciones: red primero, caché como respaldo offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(res => {
          const copia = res.clone();
          caches.open(CACHE).then(c => c.put('/index.html', copia));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Estáticos: caché primero, y se refresca en segundo plano
  event.respondWith(
    caches.match(request).then(cacheado => {
      const red = fetch(request)
        .then(res => {
          if (res && res.status === 200) {
            const copia = res.clone();
            caches.open(CACHE).then(c => c.put(request, copia));
          }
          return res;
        })
        .catch(() => cacheado);
      return cacheado || red;
    })
  );
});
