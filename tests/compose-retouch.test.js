import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {canRetouch,placeStroke} from '../lib/compose/repair.js'
import {retouchSession} from '../lib/compose/retouch.js'
import {activeLayer,createLayer,createDocument,selectLayer,updateLayer,packComposition,readComposition,
  addLayer,moveLayer,toggleClip,replaceClippedPhoto} from '../lib/compose/document.js'
import {groupLayers,copyGroup} from '../lib/compose/groups.js'
import {developLink,refreshLinked} from '../lib/compose/linked.js'

const sample=await readFile(new URL('../assets/seta.png',import.meta.url))
const blob=()=>new Blob([sample],{type:'image/png'})
const photo=createLayer('image',{asset:blob(),width:192,height:192,scale:2,flipX:true,rotation:90})
const doc=createDocument(photo)
const patch={asset:blob(),x:10,y:20,width:20,height:20,frameWidth:192,frameHeight:192}

test('Repeated strokes stay above earlier repairs and below other artwork after save and group copy',async()=>{
  let stack=groupLayers(doc,photo.id,photo.id,'Photo')
  stack=placeStroke(stack,patch,'Patch')
  const fix=stack.layers.at(-1)
  assert.equal(fix.repairOf,photo.id)
  assert.ok(Math.abs(fix.x-228)<1e-6&&Math.abs(fix.y-248)<1e-6)
  assert.equal(activeLayer(stack).id,photo.id)
  assert.equal(canRetouch(selectLayer(stack,fix.id)),false)
  stack=copyGroup(stack,fix.folders[0].id)
  const copy=activeLayer(stack)
  assert.notEqual(copy.id,photo.id)
  assert.equal(stack.layers.at(-1).repairOf,copy.id)
  const title=createLayer('text',{name:'Title'})
  stack=selectLayer(addLayer(selectLayer(stack,stack.layers.at(-1).id),title),copy.id)
  const saved=await readComposition(await packComposition(stack))
  const next=placeStroke(saved,patch,'Clone')
  assert.deepEqual(next.layers.map(l=>l.name),['Image','Patch','Image','Patch','Clone','Title'])
  assert.equal(next.activeId,copy.id)
  assert.equal(next.layers.at(-2).repairOf,copy.id)
})

test('Retouch rejects masked, clipped or hidden sources and never lifts a non-photo layer',()=>{
  for(const change of [{mask:blob()},{locked:true},{visible:false},{opacity:.5},{blend:'screen'},{blur:1}]){
    const next=updateLayer(doc,photo.id,change)
    assert.equal(canRetouch(next),false)
    assert.throws(()=>placeStroke(next,patch,'Patch'),/photo/)
  }
  for(const type of ['text','adjustment','fill'])assert.equal(canRetouch(addLayer(doc,createLayer(type))),false)
  const pair=toggleClip(addLayer(doc,createLayer('image',{asset:blob()})))
  assert.equal(canRetouch(pair),false)
  assert.equal(canRetouch(selectLayer(pair,photo.id)),false)
})

test('Replacing a retouch layer clears the old stacking hint',()=>{
  const next=placeStroke(doc,patch,'Heal')
  const onPatch=selectLayer(next,next.layers.at(-1).id)
  const image=createLayer('image',{asset:blob(),width:192,height:192,link:developLink('fresh')})
  assert.equal(canRetouch(refreshLinked(onPatch,image)),true)
  const clipped=replaceClippedPhoto(toggleClip(onPatch),image)
  assert.equal(activeLayer(clipped).repairOf,undefined)
  assert.equal(canRetouch(toggleClip(clipped)),true)
})

test('the guide sees only unchanged wire overlays still present above the same photo',async t=>{
  const prior=globalThis.Worker
  const calls=[]
  const wire={path:[[.1,.2],[.7,.2]],mode:'auto',radius:4,opacity:100,enabled:true,wireDetail:true}
  globalThis.Worker=class {
    postMessage({stroke}){
      calls.push(stroke.existing??[])
      this.onmessage({data:{...patch,asset:blob(),wire}})
    }
    terminate(){}
  }
  const abort=new AbortController()
  t.after(()=>{
    abort.abort()
    if(prior)globalThis.Worker=prior
    else delete globalThis.Worker
  })
  const session=retouchSession(abort.signal)
  const stroke=stack=>session.apply(stack,{preset:true},'Patch',abort.signal)
  const next=await stroke(doc)
  session.release()
  const overlay=next.layers.at(-1)
  await stroke(next)
  await stroke(doc)
  await stroke(updateLayer(next,overlay.id,{visible:false}))
  await stroke(updateLayer(next,overlay.id,{x:overlay.x+10}))
  await stroke(moveLayer(next,overlay.id,0))
  await stroke(updateLayer(next,next.activeId,{asset:blob()}))
  await stroke(next)
  assert.deepEqual(calls,[[],[wire],[],[],[],[],[],[wire]])
})
