import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {offlineAssets,workerSource} from './offline.mjs'
import {studio,examples,guides,portrait} from '../site/content.mjs'
import {guideHtml,credits} from '../site/guide.mjs'
import {meta,discovery,origin} from '../site/metadata.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const dist=join(root,'dist')
const preview=!!process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production'

async function write(file,body) {
  const target=join(dist,file)
  await mkdir(dirname(target),{recursive:true})
  await writeFile(target,body)
}
async function copy(file,dest=file) {
  await cp(join(root,file),join(dist,dest),{
    recursive:true,filter:path=>!path.slice(root.length).split('/').some(part=>part.startsWith('.'))
  })
}
async function document(file,page) {
  const html=await readFile(join(root,file),'utf8')
  if(!/<title>[^<]+<\/title>/.test(html))throw Error('Missing title in '+file)
  await write(page.path+'index.html',html.replace(/<title>[^<]+<\/title>/,()=>meta(page,preview)))
}

// Use the same runtime list for deployment and offline coverage. Ship the
// accompanying licenses, sources and credits online alongside their binaries.
const files=Object.keys(await offlineAssets(root)).filter(path=>!path.endsWith('/')&&!path.startsWith('/assets/'))
await rm(dist,{recursive:true,force:true})
await mkdir(dist)
await copy('assets')
await Promise.all(files.map(path=>copy(path.slice(1))))
await document('index.html',studio)
await document('docs/examples/index.html',examples)
await document('tests/portrait.html',portrait)
for(const file of ['portrait.js','detail-crops.js'])await copy('tests/'+file,'portrait/'+file)
await copy('site/guide.css','guide/guide.css')
for(const guide of [...guides,credits]){
  if(guide.image)await copy('docs/images/'+guide.image+'.jpg')
  await write(guide.path+'index.html',await guideHtml(guide,preview))
}
for(const [file,content] of Object.entries(discovery(preview)))await write(file,content)
await write('sw.js',await workerSource(dist))
console.log('Built Svelo in dist/ for '+origin+(preview?' (preview, noindex)':''))
