// Scope: offline-test/ only. The cache contains program files, never records or responses.
const CACHE='samuwan-c136-shell-0.9.6';
const base=new URL('./',self.location.href);
const page=new URL('index.html',base).href;
const assets=[
 'index.html','../core/v0.9.6/style.css','../core/v0.9.6/offline-page.mjs',
 '../core/v0.9.6/offline-rules.mjs','../core/v0.9.6/offline-auth.mjs',
 '../core/v0.9.6/event-store.mjs','../core/v0.9.6/event-rules.mjs',
 '../core/v0.9.6/event-transport.mjs','../core/v0.9.6/auth-connector.mjs',
 '../../payroll/staff/register/register-config.js'
].map(p=>new URL(p,base).href);
const allowed=new Set(assets);
async function fillShell(){
 const c=await caches.open(CACHE);
 // Fetch only fixed same-origin public files; readiness is atomic from the user's viewpoint.
 const rs=await Promise.all(assets.map(async url=>{const r=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'});if(!r.ok||r.type==='opaque')throw Error('asset '+url);return [url,r]}));
 await Promise.all(rs.map(([url,r])=>c.put(url,r)));
}
self.addEventListener('install',event=>event.waitUntil((async()=>{await fillShell();await self.skipWaiting()})()));
self.addEventListener('message',e=>{
 if(e.data?.type!=='REFRESH_SHELL'||!e.ports[0]||!e.source?.url)return;
 const u=new URL(e.source.url);if(u.origin!==base.origin||!(u.pathname===base.pathname||u.pathname===new URL(page).pathname))return;
 e.waitUntil(fillShell().then(()=>e.ports[0].postMessage({ok:true}),()=>e.ports[0].postMessage({ok:false})));
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('samuwan-c136-shell-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const r=event.request;if(r.method!=='GET')return;
 const u=new URL(r.url);if(u.origin!==base.origin)return;
 const navigation=r.mode==='navigate'&&(u.pathname===base.pathname||u.pathname===new URL(page).pathname);
 if(!navigation&&!allowed.has(u.href))return;
 event.respondWith((async()=>{
  const c=await caches.open(CACHE),key=navigation?page:u.href;
  const hit=await c.match(key);if(hit)return hit;
  return fetch(r); // no response or data cache on fallback
 })());
});
