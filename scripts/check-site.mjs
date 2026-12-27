import {strict as assert} from 'node:assert'
import {access,readFile,readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {offlineAssets,workerSource} from './offline.mjs'
import {origin,pages} from '../site/metadata.mjs'
import {credits} from '../site/guide.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const dist=root+'dist'
const read=path=>readFile(dist+path,'utf8')
const preview=!!process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production'
const sitemap=await read('/sitemap.xml'),llms=await read('/llms.txt')
const titles=new Set(),descriptions=new Set()
for(const page of [...pages,credits]){
  const url=origin+page.path
  const html=await read(page.path+'index.html')
  const graph=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1])['@graph']
  assert.ok(graph.some(node=>node.url===url&&node.name===page.title))
  assert.equal(html.match(/<title>/g)?.length,1)
  assert.ok(html.includes('<link rel="canonical" href="'+url+'">'))
  assert.ok(html.includes('property="og:url" content="'+url+'"'))
  assert.ok(html.includes('property="og:image" content="'+origin+'/assets/social/svelo.jpg"'))
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'))
  assert.equal(html.includes('name="robots" content="noindex'),preview||!!page.private)
  assert.equal(sitemap.includes('<loc>'+url+'</loc>'),!page.private)
  assert.equal(llms.includes(']('+url+')'),!page.private)
  titles.add(page.title)
  descriptions.add(page.description)
  for(const [,href] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
    const link=new URL(href,url)
    if(link.origin!==origin)continue
    const target=link.pathname
    await access(dist+target+(target.endsWith('/')?'index.html':''))
  }
}
assert.equal(titles.size,pages.length+1)
assert.equal(descriptions.size,titles.size)
assert.equal((await read('/robots.txt')).includes('Sitemap: '+origin+'/sitemap.xml'),!preview)
const runtime=await offlineAssets(dist)
assert.deepEqual(Object.keys(runtime),Object.keys(await offlineAssets(root)))
assert.equal(await read('/sw.js'),await workerSource(dist))
for(const file of await readdir(dist,{recursive:true})){
  assert.doesNotMatch(file,/^(?:output|site|tests|scripts|node_modules|engine\/src)\/|^\.|\.mjs$|^server\.js|^package.*\.json$/)
}
console.log('Verified '+pages.length+' public pages, credits, internal links and '+Object.keys(runtime).length+' offline files')
