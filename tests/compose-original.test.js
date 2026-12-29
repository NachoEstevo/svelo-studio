import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {createDocument,createLayer,duplicateLayer,packComposition,readComposition} from '../lib/compose/document.js'
import {originalAsset,developingAsset,originalDocument} from '../lib/compose/original.js'

const png=new Blob([await readFile(new URL('../assets/seta.png',import.meta.url))],{type:'image/png'})
const documentFor=asset=>createDocument(createLayer('image',{width:192,height:192,asset,id:'develop'}))

test('Early edits and concurrent archive and save requests use a single full-resolution rendering',async()=>{
  const lifetime=new AbortController()
  const {promise,resolve}=Promise.withResolvers()
  let attempts=0
  const job=developingAsset(()=>{attempts++;return promise},lifetime.signal)
  const doc=duplicateLayer(documentFor(job),'develop')
  assert.equal(job.size,0)
  assert.equal(attempts,0)
  const archive=packComposition(doc)
  const writing=originalDocument(doc)
  const stop=new AbortController()
  const extra=originalAsset(job,stop.signal)
  stop.abort()
  await assert.rejects(extra,{name:'AbortError'})
  assert.equal(attempts,1)
  const saving=await Promise.race([writing.then(()=>false),Promise.resolve(true)])
  assert.ok(saving)
  resolve(png)
  const stable=await writing
  assert.equal(stable.layers[0].asset,png)
  assert.equal(stable.layers[1].asset,png)
  assert.equal(await originalDocument(stable),stable)
  assert.equal(job.size,png.size)
  assert.equal(doc.layers[0].asset,job)
  const restored=await readComposition(await archive,{reuse:doc})
  assert.equal(restored.layers[0].asset,png)
  assert.equal(restored.layers[0].asset,restored.layers[1].asset)
  assert.deepEqual(await restored.layers[0].asset.arrayBuffer(),await png.arrayBuffer())
  assert.equal(attempts,1)
})

test('A failed master never becomes a placeholder in the archive and can be retried',async()=>{
  let attempts=0
  const job=developingAsset(()=>++attempts===1?new Blob([]):png,new AbortController().signal)
  await assert.rejects(packComposition(documentFor(job)),/full-resolution/)
  assert.equal(job.size,0)
  assert.equal(await originalAsset(job),png)
  assert.equal(attempts,2)
  assert.throws(()=>documentFor({...job}))
  assert.throws(()=>createLayer('image',{asset:job,paint:true}))
})

test('Closing the workspace rejects late completions and prevents another decode',async()=>{
  const controller=new AbortController()
  const job=developingAsset(signal=>{
    assert.equal(signal,controller.signal)
    controller.abort()
    return png
  },controller.signal)
  await assert.rejects(originalAsset(job),{name:'AbortError'})
  await assert.rejects(packComposition(documentFor(job)),{name:'AbortError'})
  assert.equal(job.size,0)
})
