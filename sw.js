// scripts/offline.mjs prepends the version and the exact public file list.
const prefix='svelo-studio-'
const name=prefix+version
const paths=Object.keys(assets)
const size=paths.reduce((sum,path)=>sum+assets[path][1],0)
const types={js:['text/javascript','application/javascript'],css:['text/css'],wasm:['application/wasm'],html:['text/html']}

// Never promote a login screen, a redirect, or bytes from a different
// deployment into the cache. Workers and streaming Wasm also need valid MIME.
async function valid(path,response) {
  if(!response||response.status!==200||response.redirected)return false
  const allowed=types[path.endsWith('/')?'html':path.split('.').pop()]
  if(allowed&&!allowed.includes(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()))return false
  const bytes=await response.clone().arrayBuffer()
  if(bytes.byteLength!==assets[path][1])return false
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return btoa(String.fromCharCode(...new Uint8Array(hash)))===assets[path][0]
}

async function download(path) {
  const response=await fetch(path,{cache:'no-cache',mode:'same-origin',redirect:'error'})
  if(!await valid(path,response))throw Error('Offline file mismatch '+path)
  return response
}

async function fill(cache,missing,previous) {
  let done=size-missing.reduce((sum,path)=>sum+assets[path][1],0)
  let reported=0,failure
  // Keep the large model downloads bounded. Reuse verified data on updates.
  async function run() {
    while(missing.length&&!failure){
      const path=missing.shift()
      try{
        const old=await previous?.match(path,{ignoreVary:true})
        const response=old&&await valid(path,old)?old:await download(path)
        await cache.put(path,response)
        done+=assets[path][1]
        const progress=Math.floor(100*done/size)
        if(progress>=reported+5){
          reported=progress
          for(const client of await self.clients.matchAll({includeUncontrolled:true})){
            client.postMessage({type:'svelo-progress',progress})
          }
        }
      }catch(error){failure=error}
    }
  }
  await Promise.all(Array.from({length:4},run))
  if(failure)throw failure
}

async function install() {
  const previous=(await caches.keys()).find(key=>key.startsWith(prefix)&&key!==name)
  try{
    await fill(await caches.open(name),paths.slice(),previous&&await caches.open(previous))
  }catch(error){
    await caches.delete(name)
    throw error
  }
}

async function activate() {
  // Let updates wait for the last editing tab to close before retiring its files.
  for(const key of await caches.keys()){
    if(key.startsWith(prefix)&&key!==name)await caches.delete(key)
  }
  await self.clients.claim()
}

async function check(repair) {
  const cache=await caches.open(name)
  const saved=new Set((await cache.keys()).map(request=>new URL(request.url).pathname))
  const missing=paths.filter(path=>!saved.has(path))
  if(repair&&missing.length)await fill(cache,missing)
  return repair||!missing.length
}

self.addEventListener('install',event=>event.waitUntil(install()))
self.addEventListener('activate',event=>event.waitUntil(activate()))
self.addEventListener('message',event=>{
  if(!event.ports[0]||!['svelo-check','svelo-repair'].includes(event.data))return
  event.waitUntil(check(event.data==='svelo-repair').catch(()=>false).then(ok=>event.ports[0].postMessage(ok)))
})

function offlinePage() {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Offline · Svelo</title><link rel="stylesheet" href="/ui/studio.css">
    <link rel="stylesheet" href="/ui/offline.css">
    <main class="offline-page"><img src="/assets/seta.png" alt="Svelo" width="72" height="72">
    <h1>This page needs a connection.</h1><a href="/">Open the offline editor</a></main>`,{
    status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
  })
}

async function local(path) {
  const cache=await caches.open(name)
  const saved=await cache.match(path,{ignoreVary:true})
  if(saved)return saved
  const response=await download(path)
  await cache.put(path,response.clone())
  return response
}

self.addEventListener('fetch',event=>{
  const {request}=event
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin||request.headers.has('range'))return
  const navigation=request.mode==='navigate'
  if(url.search&&!navigation)return
  const path=url.pathname.replace(/\/index\.html$/,'/')
  if(Object.hasOwn(assets,path)){
    event.respondWith(local(path))
  }else if(navigation){
    // Leave guide pages, external links and unknown paths out of Cache Storage.
    event.respondWith(fetch(request).catch(offlinePage))
  }
})
