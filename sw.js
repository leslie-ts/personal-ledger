'use strict';
const CACHE='personal-ledger-shell-v3';
const FILES=['./','./index.html','./app.js?v=3','./backup.js?v=3','./sync.js?v=3'].map(x=>new URL(x,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('personal-ledger-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).catch(async()=>await caches.match(FILES[1])||Response.error()));return;
 }
 if(FILES.includes(req.url))event.respondWith(caches.match(req).then(c=>c||fetch(req)));
});
