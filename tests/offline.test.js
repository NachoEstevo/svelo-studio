import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {offlineAssets,workerSource} from '../scripts/offline.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const assets=await offlineAssets(root)

test('offline package includes the editor, local decoders, models, workers and examples',async()=>{
  const expected=[
    '/','/app.js','/lib/offline.js','/ui/offline.css','/manifest.webmanifest','/docs/examples/','/LICENSE.txt',
    '/lib/raw-worker.js','/lib/raster-worker.js','/lib/proof-worker.js','/lib/subject-worker.js',
    '/lib/batch-file-worker.js','/lib/xtrans-worker.js',
    '/engine/color.wasm','/assets/raw/wlibraw.wasm','/assets/raw/xtrans/decoder.wasm',
    '/assets/proof/lcms.wasm','/assets/subject/tflite_web_api_cc_simd.wasm',
    ...['sky','magic_touch','landscape','people','reconstruct'].map(model=>'/assets/subject/'+model+'.tflite')
  ]
  for(const url of expected)assert.ok(assets[url]?.[1]>0,url)
  for(const path of Object.keys(assets)){
    assert.doesNotMatch(path,/^\/(tests|guide|output|scripts|assets\/social)\/|^\/sw\.js$|\.(md|zip|gz|c|cpp|sh|blood)$/)
  }
  const worker=await workerSource(root)
  assert.equal(worker,await workerSource(root))
  assert.ok(worker.includes(JSON.stringify(assets)))
})

test('installation icons are declared with their actual PNG sizes',async()=>{
  const manifest=JSON.parse(await readFile(root+'manifest.webmanifest'))
  assert.equal(manifest.scope,'/')
  assert.equal(manifest.start_url,'/')
  assert.equal(manifest.display,'standalone')
  assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'))
  for(const icon of [...manifest.icons,{src:'/assets/pwa/apple-touch-icon.png',sizes:'180x180'}]){
    assert.ok(assets[icon.src])
    const png=await readFile(root+icon.src)
    assert.equal(png.readUInt32BE(0),0x89504e47)
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes)
    if(icon.purpose==='maskable')assert.equal(png[25],2,'maskable icon should be opaque RGB')
  }
})
