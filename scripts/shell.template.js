// Cache only versioned app files. Never cache personal data or Google responses.
const root = new URL('./', self.location.href)
const name='road40-shell-__VERSION__'
const files=__FILES__
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(name)
 await cache.addAll(files.map(path=>new Request(new URL(path,root),{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate', event=>event.waitUntil((async()=>{
 await self.clients.claim()
 for(const k of await caches.keys())if(k.startsWith('road40-shell-')&&k!==name)await caches.delete(k)
})()))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==root.origin||!files.some(f=>new URL(f,root).pathname===url.pathname))return
 event.respondWith((async()=>{
 const cached=await (await caches.open(name)).match(event.request,{ignoreSearch:true})
 if(event.request.mode==='navigate'){
 try{
 const response=await fetch(event.request,{cache:'no-store'})
 if(response.ok)return response
 }catch{}
 }
 return cached||fetch(event.request)
 })())
})
