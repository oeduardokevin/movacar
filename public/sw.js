// Service worker: a página sempre busca a versão nova quando há internet
// (para quem testa ver as atualizações na hora) e abre do cache quando está offline.
const CACHE = 'movacar-v31'
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icons/icon-192.png'])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const isPage = e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')
  if (isPage) {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)) }
      return res
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html'))))
    return
  }
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)) }
      return res
    }))
  )
})

// ---------------------------------------------------------------- avisos (push)
// Chegam mesmo com o app fechado: "a caminho", "chegamos", "começamos", cada etapa da lavagem e "pronto".
// Lavagem em andamento (equipe): o mesmo aviso vai sendo atualizado (mesma etiqueta), sem tocar de novo
// a cada etapa ("silent"). "badge" é o número no ícone do app: lavagens que faltam hoje.
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Movacar', body: e.data ? e.data.text() : '' } }
  const title = d.title || 'Movacar'
  const quiet = Boolean(d.silent)
  const opts = {
    body: d.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    ...(d.image ? { image: d.image } : {}), // foto de antes/depois (aparece grande no Android)
    tag: d.tag || 'movacar-lavagem',
    renotify: !quiet,
    silent: quiet,
    ...(quiet ? {} : { vibrate: [120, 60, 120] }),
    ...(d.timestamp ? { timestamp: Date.parse(d.timestamp) || Date.now() } : {}), // Android mostra "há X min" desde o início
    data: { url: d.url || './#/app/inicio' },
  }
  const badge = typeof d.badge === 'number' && self.navigator && 'setAppBadge' in self.navigator
    ? (d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {})
    : Promise.resolve()
  e.waitUntil(Promise.all([self.registration.showNotification(title, opts).catch(() => self.registration.showNotification(title, { body: opts.body, icon: opts.icon, tag: opts.tag, data: opts.data })), badge]))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || './#/app/inicio', self.registration.scope).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate?.(url); return c.focus() } }
    return self.clients.openWindow(url)
  }))
})
