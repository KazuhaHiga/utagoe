// Abre sempre pelo que está guardado (funciona sem internet).
// Uma versão nova só entra inteira, quando o número de CACHE muda.
const CACHE = 'utagoe-v8';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('utagoe-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// O Android entrega aqui o arquivo compartilhado; o app.js importa ao abrir.
async function receive(request) {
  try {
    const files = (await request.formData()).getAll('musica').filter(f => typeof f !== 'string');
    const box = await caches.open('compartilhado');
    await Promise.all(files.map((f, i) => box.put(`compartilhado/${Date.now()}-${i}`, new Response(f))));
  } catch { /* abre o app mesmo assim */ }
  return Response.redirect('./', 303);
}

self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && new URL(e.request.url).pathname.endsWith('/compartilhar')) {
    e.respondWith(receive(e.request));
    return;
  }
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
