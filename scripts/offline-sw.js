// Generated at build time with the version and complete compiled application shell.
const CACHE = '__ROMP_CACHE__';
const SHELL = __ROMP_SHELL__;
const PREFIX = 'romp-shell-';
const shellSet = new Set(SHELL);
self.addEventListener('install', event => {
  // No skipWaiting: existing games finish against their current version.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path,{cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||request.headers.has('range'))return;
  // Serve version-matched navigation and compiled files; query strings never become cache keys.
  if(request.mode==='navigate' && url.pathname==='/'){
    event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match('/index.html'))||fetch(request)));
    return;
  }
  if(shellSet.has(url.pathname)&&!url.search){
    event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(url.pathname))||fetch(request)));
    return;
  }
  // Cache optional on-demand resources only, never submissions, camera frames, or third-party URLs.
  if(url.search||!/^\/(?:wasm|models|assets|fonts)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)||url.pathname.endsWith('.map'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(request);
      if(response.ok && response.type==='basic' && !response.headers.get('content-type')?.includes('text/html')) {
        try{await cache.put(request,response.clone());}catch{/* quota or private browsing */}
      }
      return response;
    }catch(error){const cached=await cache.match(request);if(cached)return cached;throw error;}
  })());
});
