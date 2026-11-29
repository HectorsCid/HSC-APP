const CACHE_NAME = 'hsc-shell-v65';
const SAFE_ASSETS = [
  '/static/hsc_theme.css',
  '/static/hsc_theme.js',
  '/static/hsc_inputs.js',
  '/static/pwa.js',
  '/static/operations_offline.js',
  '/static/operations_refresh.js',
  '/static/report_collaboration.js',
  '/static/report_local_store.js',
  '/static/sync_recovery.js',
  '/static/sync_recovery.css',
  '/static/photo_preflight.js',
  '/static/operations_session.js',
  '/static/operations_technician_refresh.css',
  '/static/report_photo_grid.js',
  '/static/equipment_detail.css',
  '/static/nested_list_scroll.js',
  '/static/client_grid.js',
  '/static/receipt_queue.js',
  '/static/photo_memory_cache.js',
  '/static/operations_response.js',
  '/static/pending_actions_audit.js',
  '/static/client_grid.css',
  '/static/reports_dashboard.css',
  '/static/reports_dashboard.js',
  '/offline/technician',
  '/offline/partner',
  '/static/operations_worklists.js',
  '/static/operations_repairs.js',
  '/static/operations_repairs.css',
  '/static/operations_payments.js',
  '/static/operations_payments.css',
  '/static/operations_profile.css',
  '/static/img/hsc-app-192.png',
  '/static/img/hsc-app-512.png',
  '/static/img/hsc-notification-badge.png',
  '/manifest.webmanifest',
  '/manifest-hsc-tecnico.webmanifest',
  '/manifest-hsc-partner.webmanifest'
];
const SAFE_PATHS = new Set(SAFE_ASSETS);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SAFE_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('hsc-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method !== 'GET') return;
  const url = new URL(request.url);
  if(url.origin !== self.location.origin) return;
  const operationsShell = request.mode === 'navigate' && (
    url.pathname === '/hsc-tecnico/' || url.pathname === '/hsc-partner/'
  );
  if(operationsShell){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
    // Never cache personalized HTML. Fall back only to an identity-free shell.
    const unavailable=()=>new Response('Conéctate una vez para preparar HSC en este dispositivo.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
    const fallback=async()=>await caches.match(url.pathname==='/hsc-partner/'?'/offline/partner':'/offline/technician')||unavailable();
    event.respondWith(fetch(request,{signal:controller.signal}).then(response=>response.status>=500?fallback():response).catch(fallback).finally(()=>clearTimeout(timer)));
    return;
  }
  if(!SAFE_PATHS.has(url.pathname)) return;
  event.respondWith(
    caches.match(url.pathname).then(async cached => {
      try{
        // Keep the offline copy as a fallback, but refresh application code and
        // identity-free shells whenever the device has a connection.
        const response = await fetch(request);
        if(!response.ok) return cached || response;
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(url.pathname, copy)));
        return response;
      }catch(_){
        return cached || Response.error();
      }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/inicio-app',self.location.origin);
  if(target.origin!==self.location.origin)return;
  const targetUrl=target.href;
  event.waitUntil(
    self.clients.matchAll({type:'window', includeUncontrolled:true}).then(clients => {
      const openClient = clients.find(client => {const url=new URL(client.url);return url.origin===target.origin&&url.pathname===target.pathname;});
      if(openClient){
        return openClient.navigate(targetUrl).then(()=>openClient.focus());
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener('push', event => {
  let payload = {};
  try{ payload = event.data?.json() || {}; }catch(_){ payload = {body:event.data?.text() || ''}; }
  event.waitUntil(self.registration.showNotification(payload.title || 'HSC', {
    body: payload.body || 'Tienes un aviso pendiente.',
    icon: '/static/img/hsc-app-192.png',
    badge: '/static/img/hsc-notification-badge.png',
    tag: payload.tag || 'hsc-aviso',
    renotify: true,
    data: {url: payload.url || '/inicio-app'},
    actions: [{action:'open', title:'Abrir HSC'}]
  }));
});
