/**
 * iPhone wali copy. Android me jo kaam MainActivity.java karta hai, yahan wahi kaam ye file karti hai.
 * Isliye Index.html dono phone ke liye ek hi rehta hai.
 */
(function () {
  'use strict';
  var BUILT = '__SERVER_URL__', VERSION = '__VERSION__';
  var LINK = /^https:\/\/script\.google\.com\/.+\/exec$/;
  var installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  var apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var waiting = null, reg = null, lastCheck = 0, reloading = false;
  var admin = '', opened = /[?&]alerts/.test(location.search);
  if (opened) history.replaceState(null, '', './');

  // App khulte hi atak jaye to khaali page ki jagah wajah dikhe
  var started = false;
  window.addEventListener('error', function (e) {
    if (started || !e.message || document.querySelector('.x-fail')) return;
    var box = document.createElement('div');
    box.className = 'x-fail';
    box.textContent = 'EMS could not start. Send a screenshot of this to your admin: ' + e.message + ' (' + (e.lineno || 0) + ') ' + navigator.userAgent;
    (document.body || document.documentElement).appendChild(box);
  });

  function serverUrl() {
    if (BUILT) return BUILT;
    try { return localStorage.getItem('serverUrl') || ''; } catch (e) { return ''; }
  }
  function offline(m) { return JSON.stringify({ ok: false, offline: true, error: m }); }
  function failed(m) { return JSON.stringify({ ok: false, error: m }); }

  /** Api.java jaisa: ek POST, jawab JSON me. text/plain zaroori hai, warna Google browser se aayi request rok deta hai. */
  function post(body) {
    var url = serverUrl();
    if (!LINK.test(url)) return Promise.resolve(failed('Server link is not set up correctly.'));
    var stop = window.AbortController ? new AbortController() : null;   // iOS 11.3 se purane me nahi hota
    var timer = setTimeout(function () { if (stop) stop.abort(); }, 90000);
    return fetch(url, {
      method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop ? stop.signal : undefined
    }).then(function (r) {
      if (!r.ok) return offline('Server is not responding (' + r.status + '). Please try again.');
      return r.text().then(function (t) { return t.trim().charAt(0) === '{' ? t : failed('Server link is not set up correctly.'); });
    }).catch(function () {
      return offline('Could not connect. Check your internet and try again.');
    }).then(function (text) { clearTimeout(timer); return text; });
  }

  window.AndroidApp = {
    hasUrl: function () { return !!serverUrl(); },
    setUrl: function (u) { try { u ? localStorage.setItem('serverUrl', u) : localStorage.removeItem('serverUrl'); } catch (e) {} },
    version: function () { return VERSION; },
    checkUpdate: function () { check(true); },
    setAdmin: function (t) { admin = t || ''; admin ? alertsStart(admin) : alertsStop(); },
    takeOpen: function () { var was = opened; opened = false; return was; },
    haptic: function () { if (navigator.vibrate) navigator.vibrate(8); },
    call: function (id, body) { post(body).then(function (text) { window.__reply(id, text); }); }
  };

  // ---------------- Update ----------------
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function say(m) {
    var n = document.getElementById('snack'); n.textContent = m; n.classList.add('open');
    setTimeout(function () { if (n.textContent === m) n.classList.remove('open'); }, 4000);
  }
  function offer(worker) {
    waiting = worker;
    if (document.querySelector('.x-update')) return;
    var box = el('div', 'x-update'), later = el('button', '', 'Later'), go = el('button', 'go', 'Update');
    box.setAttribute('role', 'alert');
    box.appendChild(el('span', '', 'Update available')); box.appendChild(later); box.appendChild(go);
    later.onclick = function () { box.remove(); };
    go.onclick = function () { go.textContent = 'Updating…'; reloading = true; waiting.postMessage('update'); };
    document.getElementById('app').appendChild(box);
  }
  function watch(worker) {
    if (!worker) return;
    var ready = function () { if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker); };
    ready(); worker.addEventListener('statechange', ready);
  }
  function check(manual) {
    if (!reg) { if (manual) say('Could not check for updates. Check your internet.'); return; }
    if (!manual && Date.now() - lastCheck < 15 * 60000) return;
    lastCheck = Date.now();
    reg.update().then(function () {
      if (reg.waiting) offer(reg.waiting);
      else if (manual && !reg.installing) say('You already have the latest version.');
    }).catch(function () { if (manual) say('Could not check for updates. Check your internet.'); });
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloading) location.reload(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) {
      reg = r; lastCheck = Date.now();
      r.addEventListener('updatefound', function () { watch(r.installing); });
      if (r.waiting) watch(r.waiting); else watch(r.installing);
    }).catch(function () {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  // ---------------- Admin: nayi exit/clearance ka notification ----------------
  var canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function ask(fn, args) {
    return post(JSON.stringify({ fn: fn, args: args })).then(function (t) {
      var r = JSON.parse(t); if (!r.ok) throw new Error(r.error); return r.result;
    });
  }
  function keyBytes(k) {
    return Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); });
  }
  function alertsStart(token) {
    if (!canPush) return;
    if (Notification.permission === 'granted') return void join(token).catch(function () {});   // agli baar kholne par phir koshish
    if (Notification.permission === 'default') invite();
  }
  /** iPhone sirf button dabne par hi permission poochne deta hai */
  function invite() {
    if (document.querySelector('.x-bell')) return;
    var box = el('div', 'x-update x-bell'), later = el('button', '', 'Later'), go = el('button', 'go', 'Turn on');
    box.appendChild(el('span', '', 'Get notified of new exits and clearances')); box.appendChild(later); box.appendChild(go);
    later.onclick = function () { box.remove(); };
    go.onclick = function () {
      Notification.requestPermission().then(function (p) {
        box.remove();
        if (p !== 'granted') return say('Notifications are off. Turn them on in iPhone Settings > Notifications > EMS.');
        if (!admin) return;
        return join(admin).then(function () { say('Notifications are on.'); });
      }).catch(function () { say('Could not turn on notifications. Close the app and open it again.'); });
    };
    document.getElementById('app').appendChild(box);
  }
  function join(token) {
    return Promise.all([navigator.serviceWorker.ready, ask('pushKey', [token])]).then(function (x) {
      var push = x[0].pushManager, how = { userVisibleOnly: true, applicationServerKey: keyBytes(x[1]) };
      return push.subscribe(how).catch(function () {
        // Purani key se juda ho to hata kar dobara
        return push.getSubscription().then(function (s) { return s && s.unsubscribe(); }).then(function () { return push.subscribe(how); });
      });
    }).then(function (sub) {
      if (token !== admin) return;
      return remember({ token: token, url: serverUrl() }).then(function () { return ask('pushOn', [token, sub.endpoint]); });
    });
  }
  /** Service worker localStorage nahi padh sakta, isliye login ki copy yahan */
  function remember(data) {
    return caches.open('admin-login').then(function (c) { return c.put('admin-login', new Response(JSON.stringify(data))); });
  }
  function alertsStop() {
    var b = document.querySelector('.x-bell'); if (b) b.remove();
    if (!canPush) return;
    caches.delete('admin-login').catch(function () {});
    clearShown();
    navigator.serviceWorker.getRegistration().then(function (r) { return r && r.pushManager.getSubscription(); })
      .then(function (s) { if (s && !admin) return s.unsubscribe(); }).catch(function () {});
  }
  function clearShown() {
    if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {});
    if (canPush) navigator.serviceWorker.getRegistration().then(function (r) { return r ? r.getNotifications() : []; })
      .then(function (l) { l.forEach(function (n) { n.close(); }); }).catch(function () {});
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
    if (e.data === 'open') opened = true;
    if (window.appResume && (e.data === 'open' || !document.hidden)) window.appResume();
  });

  // ---------------- App wapas khuli ----------------
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    clearShown();
    if (window.appResume) window.appResume();
    check(false);
  });

  // iPhone me button dabne ka rang isi se chalta hai
  document.addEventListener('touchstart', function () {}, { passive: true });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  // ---------------- Keyboard: page ko bachi hui jagah me fit karo ----------------
  function fit() {
    var v = window.visualViewport, app = document.getElementById('app');
    if (!v || !app) return;
    var f = document.activeElement, typing = f && /^(INPUT|TEXTAREA)$/.test(f.tagName) && f.type !== 'file';
    var open = !!typing && v.scale < 1.05 && document.documentElement.clientHeight - v.height > 120;
    app.classList.toggle('kb', open);
    app.style.height = open ? v.height + 'px' : '';
    app.style.top = open ? v.offsetTop + 'px' : '';
    if (open) f.scrollIntoView({ block: 'nearest' });
    else if (!typing && window.scrollY) window.scrollTo(0, 0);
  }

  // ---------------- Safari me khula ho to install ka tareeka dikhao ----------------
  var SHARE = '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 15V3.500M8 7l4-3.500L16 7M8 10.500H6.500a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H16"/></svg>';
  var ADD = '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.500v7M8.500 12h7"/></svg>';
  function guide() {
    var box = el('div', 'x-install');
    box.innerHTML = '<img src="icon-180.png" alt=""><h1>Install EMS on your iPhone</h1><p>Open this page in Safari. It takes less than a minute.</p><ol>' +
      '<li><i>1</i><span>Tap <b>Share</b>. If you do not see it, tap <b>•••</b> first.</span>' + SHARE + '</li>' +
      '<li><i>2</i><span>Scroll down and tap <b>Add to Home Screen</b>.</span>' + ADD + '</li>' +
      '<li><i>3</i><span>Keep <b>Open as Web App</b> on if you see it, then tap <b>Add</b>.</span></li>' +
      '<li><i>4</i><span>Open <b>EMS</b> from your Home Screen and login there.</span></li></ol>';
    var skip = el('button', 'btn skip', 'Open EMS without installing');
    skip.onclick = function () { box.remove(); };
    box.appendChild(skip);
    document.getElementById('app').appendChild(box);
  }

  /** iOS 14 aur purane Safari me flex ka gap nahi chalta: app.css me .nogap uski jagah margin deta hai */
  function oldGap() {
    var t = document.createElement('div');
    t.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    t.appendChild(document.createElement('i')); t.appendChild(document.createElement('i'));
    document.body.appendChild(t);
    if (t.scrollHeight !== 1) document.documentElement.classList.add('nogap');
    document.body.removeChild(t);
  }

  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () { started = true; }, 3000);
    oldGap();
    clearShown();
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
    document.addEventListener('focusout', function () { setTimeout(fit, 60); });
    if (apple && !installed) guide();
  });
})();
