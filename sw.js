/* Service Worker — دفتر الحضور والرواتب
   - الصفحة الرئيسية: تُفتح فورًا من الذاكرة ثم تُحدَّث في الخلفية (مهم مع الإنترنت البطيء).
   - المكتبات الخارجية (Firebase / Excel / PDF / الخطوط): تُخزَّن للعمل دون إنترنت.
   - اتصالات قاعدة البيانات (Firestore) لا يعترضها إطلاقًا.
   غيّر VERSION عند تعديل هذا الملف لضمان تحديث الذاكرة القديمة. */
const VERSION = 'v1';
const SHELL = 'shell-' + VERSION;
const LIBS = 'libs-v1';
const SHELL_FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-512-maskable.png'];
const LIB_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function notifyUpdate(){
  self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage({type: 'update-ready'})));
}
const sig = h => h.get('etag') || h.get('last-modified') || h.get('content-length') || '';

async function navigate(e){
  const cache = await caches.open(SHELL);
  const hit = await cache.match('./index.html');
  const netP = fetch(e.request).then(async r => {
    if (r && r.ok) {
      if (hit && sig(hit.headers) && sig(hit.headers) !== sig(r.headers)) notifyUpdate();
      await cache.put('./index.html', r.clone());
    }
    return r;
  }).catch(() => null);
  e.waitUntil(netP);
  if (hit) return hit;
  const r = await netP;
  return r || (await caches.match('./')) || new Response('لا يوجد اتصال بالإنترنت', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
}

async function staleWhileRevalidate(e, cacheName){
  const cache = await caches.open(cacheName);
  const hit = await cache.match(e.request);
  const netP = fetch(e.request).then(r => {
    if (r && (r.ok || r.type === 'opaque')) cache.put(e.request, r.clone());
    return r;
  }).catch(() => hit);
  e.waitUntil(netP);
  return hit || netP;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate') { e.respondWith(navigate(e)); return; }
    e.respondWith(staleWhileRevalidate(e, SHELL));
    return;
  }
  if (LIB_HOSTS.includes(url.hostname)) { e.respondWith(staleWhileRevalidate(e, LIBS)); return; }
  /* أي شيء آخر (Firestore وغيره) يمرّ مباشرة للشبكة */
});
