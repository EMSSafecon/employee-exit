// App ki screen phone me save rakhta hai: turant khulti hai aur bina net ke bhi. Data yahan save nahi hota.
const VERSION = '__VERSION__';
const CACHE = 'ems-' + VERSION;
const FILES = ['./', 'manifest.webmanifest', 'figtree.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.map(function (f) {
      // ?v= taki GitHub ki purani copy na mile
      return fetch(f + '?v=' + VERSION, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error(f + ' ' + r.status);
        return c.put(f, r);
      });
    }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('ems-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (e) { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;   // server ki baat seedhi jati hai
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
  }).then(function (hit) { return hit || fetch(e.request); }));
});

// ---------------- Admin notification: AlertJob.java jaisa ----------------
self.addEventListener('push', function (e) {
  e.waitUntil(latest().catch(function () { return null; }).then(function (n) {
    n = n || { title: 'New entry in EMS', body: 'Open the app to see it.', count: 0 };
    if (n.count && self.navigator.setAppBadge) self.navigator.setAppBadge(n.count).catch(function () {});
    return self.registration.showNotification(n.title, { body: n.body, icon: 'icon-192.png', tag: 'entries', renotify: true });
  }).then(function () { return self.clients.matchAll({ type: 'window' }); }).then(function (l) {
    l.forEach(function (c) { c.postMessage('new'); });
  }));
});

/** Kiski entry aayi, ye admin ke apne login se server se poochta hai */
async function latest() {
  const box = await caches.open('admin-login'), saved = await box.match('admin-login');
  if (!saved) return null;
  const me = await saved.json(), stop = new AbortController();
  const timer = setTimeout(function () { stop.abort(); }, 15000);
  const r = await fetch(me.url, { method: 'POST', body: JSON.stringify({ fn: 'adminAlerts', args: [me.token, me.seen || 0] }),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', cache: 'no-store', signal: stop.signal });
  const got = await r.json();
  clearTimeout(timer);
  if (!got.ok) return null;
  const seen = got.result.seen, fresh = got.result.items.filter(function (x) { return x.at > seen; });
  // Isi beech logout ho gaya ho to kuch wapas na likhe
  if (await box.match('admin-login') && await caches.has('admin-login')) {
    me.seen = seen;
    await box.put('admin-login', new Response(JSON.stringify(me)));
  }
  if (!fresh.length) return null;
  const x = fresh[0], exit = x.type === 'exit';
  const label = String(exit ? x.item.employee : x.item.name), parts = label.split(/\s*@\s*/);
  const line = (exit ? 'New exit: ' : 'New clearance: ') + (exit && parts.length > 1 ? parts[1] : label);
  return fresh.length > 1 ? { title: fresh.length + ' new entries', body: line, count: fresh.length }
    : { title: line, body: 'Filled by ' + x.item.email, count: 1 };
}

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    if (!l.length) return self.clients.openWindow('./?alerts=1');
    l[0].postMessage('open');
    return l[0].focus();
  }));
});
