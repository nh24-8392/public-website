/* Protected pages of the NH24-8392 website.
   The files of this folder are stored encrypted in d/. Once the password has been entered on the lock page,
   this service worker decrypts them in the browser and serves them at their usual addresses.
   Without the password it does nothing, and the browser shows the lock page. */
'use strict';
var CFG = {"salt": "WDIJ7c4D0RWr3CGPymlSkQ==", "iter": 600000, "db": "nh24-protected-pages"};
var cache = { at: 0, keys: null };

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

function openDb() {
  return new Promise(function (resolve, reject) {
    var rq = indexedDB.open(CFG.db, 1);
    rq.onupgradeneeded = function () { rq.result.createObjectStore('keys', { keyPath: 'id' }); };
    rq.onsuccess = function () { resolve(rq.result); };
    rq.onerror = function () { reject(rq.error); };
  });
}

function readKeys() {
  var now = Date.now();
  if (now - cache.at < 20000) return Promise.resolve(cache.keys);
  return openDb().then(function (db) {
    return new Promise(function (resolve) {
      var rq = db.transaction('keys', 'readonly').objectStore('keys').get('main');
      rq.onsuccess = function () {
        var r = rq.result;
        db.close();
        resolve(r && r.salt === CFG.salt && r.exp > Date.now() ? r : null);
      };
      rq.onerror = function () { db.close(); resolve(null); };
    });
  }).catch(function () { return null; }).then(function (k) { cache = { at: Date.now(), keys: k }; return k; });
}

// The label under which this folder's files were encrypted, itself encrypted.
var label = null;
function readLabel(k, scope) {
  if (label !== null) return Promise.resolve(label);
  return fetch(scope + 'd/label.bin').then(function (r) {
    if (!r.ok) throw new Error('network');
    return r.arrayBuffer();
  }).then(function (buf) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12), additionalData: new TextEncoder().encode('label') }, k.aes, buf.slice(12));
  }).then(function (plain) { label = new TextDecoder().decode(plain); return label; });
}

function hex(buf) {
  var b = new Uint8Array(buf), s = '';
  for (var i = 0; i < 16; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
  return s;
}

var TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', csv: 'text/csv; charset=utf-8', json: 'application/json' };

function serve(request, rel, scope) {
  return readKeys().then(function (k) {
    if (!k) return fetch(request);
    var path;
    return readLabel(k, scope).then(function (section) {
      path = new TextEncoder().encode(section + '/' + rel);
      return crypto.subtle.sign('HMAC', k.mac, path);
    }).then(function (sig) {
      // Pages, scripts, styles and maps are checked for a newer version at every load; the many station pictures are not.
      return fetch(scope + 'd/' + hex(sig) + '.bin', { cache: /^(fig|thumb|attr)\//.test(rel) ? 'default' : 'no-cache' });
    }).then(function (r) {
      if (!r.ok) return fetch(request);
      return r.arrayBuffer().then(function (buf) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12), additionalData: path }, k.aes, buf.slice(12));
      }).then(function (plain) {
        var ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase();
        return new Response(plain, { status: 200, headers: {
          'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
      });
    });
  }).catch(function () { return fetch(request); });
}

self.addEventListener('fetch', function (e) {
  var rq = e.request;
  if (rq.method !== 'GET') return;
  if (rq.cache === 'only-if-cached' && rq.mode !== 'same-origin') return;
  var url = new URL(rq.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || url.pathname.indexOf(scope.pathname) !== 0) return;
  var rel;
  try { rel = decodeURIComponent(url.pathname.slice(scope.pathname.length)); } catch (err) { return; }
  if (rel === '' || rel.charAt(rel.length - 1) === '/') rel += 'index.html';
  if (rel === 'sw.js' || rel.indexOf('d/') === 0) return;
  e.respondWith(serve(rq, rel, scope.href));
});
