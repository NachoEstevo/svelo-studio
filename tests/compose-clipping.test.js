import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createDocument,createLayer,clipToNewBase,clipping,toggleClip,addLayer,moveLayer,isolateLayer,addBackdrop,
  selectLayer,removeLayer,activeLayer,duplicateLayer,updateLayer,packComposition,readComposition,
  clippedPhoto,replaceClippedPhoto} from '../lib/compose/document.js'

const asset=new Blob([await readFile(new URL('../assets/photos/1-small.jpg',import.meta.url))],{type:'image/jpeg'})
const source=createDocument(createLayer('image',{asset,id:'mountain',width:350,height:233}))
const type=createLayer('text',{id:'type',text:'ALPS'})
const paper=createLayer('fill',{id:'paper'})
const doc=clipToNewBase(source,type,paper)
const ids=d=>d.layers.map(l=>l.id)
const assertPair=(d,i)=>assert.equal(d.layers[i+1].clipTo,d.layers[i].id)

test('Swapping a clipped image preserves the editable base and relative framing across orientations',async()=>{
  const moved=updateLayer(doc,'mountain',{x:94,y:60,rotation:15,flipX:true,scale:1.3,opacity:.6})
  const portrait=createLayer('image',{width:1600,height:2131,name:'Portrait',
    asset:new Blob([await readFile(new URL('../assets/photos/portrait.jpg',import.meta.url))],{type:'image/jpeg'})})
  const changed=replaceClippedPhoto(moved,portrait)
  const image=activeLayer(changed)
  assert.equal(changed.layers[1],moved.layers[1])
  assert.equal(image.id,'mountain')
  assert.equal(image.asset,portrait.asset)
  assert.equal(image.scale*image.width,350*1.3)
  assert.deepEqual([image.x,image.y,image.rotation,image.flipX,image.opacity],[94,60,15,true,.6])
  assertPair(changed,1)
  const restored=await readComposition(await packComposition(changed))
  assert.equal(clippedPhoto(restored).name,'Portrait')
  const back=replaceClippedPhoto(changed,activeLayer(source))
  assert.equal(activeLayer(back).scale,1.3)
  for(const patch of [{locked:true},{visible:false},{mask:new Blob(['x'],{type:'image/png'})}]){
    const skip=updateLayer(doc,'mountain',patch)
    assert.equal(replaceClippedPhoto(skip,portrait),skip)
  }
  assert.equal(clippedPhoto(source),undefined)
})

test('A backdrop goes below a masked photo and preserves the source, mask and neighboring layers',()=>{
  const mask=new Blob(['mask'],{type:'image/png'})
  const scene=updateLayer(selectLayer(addLayer(source,type),'mountain'),'mountain',{mask,x:78})
  const next=addBackdrop(scene)
  const fill=activeLayer(next)
  assert.deepEqual(ids(next),[fill.id,'mountain','type'])
  assert.equal(fill.width,source.width)
  assert.equal(fill.height,source.height)
  assert.equal(next.layers[1],activeLayer(scene))
  assert.equal(addBackdrop(source),source)
  const linked=updateLayer(selectLayer(doc,'mountain'),'mountain',{mask})
  assert.equal(addBackdrop(linked),linked)
})

test('Isolated exports preserve canvas coordinates and clipping without revealing hidden content',()=>{
  for(const id of ['type','mountain']){
    const original=selectLayer(doc,id),subset=isolateLayer(original)
    assert.deepEqual(ids(subset),['type','mountain'])
    assertPair(subset,0)
    assert.equal(subset.width,doc.width)
    assert.equal(subset.height,doc.height)
    assert.equal(activeLayer(subset),activeLayer(original))
    assert.equal(isolateLayer(updateLayer(original,id,{visible:false})),null)
    assert.equal(isolateLayer(updateLayer(original,id,{opacity:0})),null)
  }
  assert.equal(isolateLayer(addLayer(doc,createLayer('adjustment'))),null)
  assert.equal(isolateLayer(source),null)
  assert.equal(isolateLayer(clipToNewBase(source,type)),null)
  assert.deepEqual(ids(isolateLayer(selectLayer(doc,'paper'))),['paper'])
  assert.deepEqual(ids(doc),['paper','type','mountain'])
})

test('Photo in text keeps the asset and text editable as a portable pair',async()=>{
  assert.deepEqual(ids(doc),['paper','type','mountain'])
  assert.equal(clipping(doc).anchor,true)
  const edit=updateLayer(doc,'type',{text:'ANDES'})
  const archive=await packComposition(edit)
  const restored=await readComposition(archive)
  assert.equal(activeLayer(restored).text,'ANDES')
  assertPair(restored,1)
  assert.equal(restored.layers[2].asset.size,asset.size)
  assert.equal(activeLayer(source).asset,asset)
  assert.equal(activeLayer(source).clipTo,undefined)
  assert.equal(removeLayer(doc,'type'),doc)
  assert.deepEqual(ids(removeLayer(doc,'mountain')),['paper','type'])
  const released=toggleClip(doc)
  assert.equal(released.layers[2].clipTo,null)
  assert.deepEqual(ids(removeLayer(released,'type')),['paper','mountain'])
  assertPair(toggleClip(selectLayer(released,'mountain')),1)
})

test('Moving either part moves the pair, inserting above the base keeps the relationship intact',()=>{
  const extra=addLayer(doc,createLayer('fill',{id:'ink'}))
  assert.deepEqual(ids(extra),['paper','type','mountain','ink'])
  assert.deepEqual(ids(moveLayer(extra,'type',3)),['paper','ink','type','mountain'])
  assert.deepEqual(ids(moveLayer(extra,'mountain',0)),['type','mountain','paper','ink'])
  assert.deepEqual(ids(moveLayer(extra,'paper',1)),['type','mountain','paper','ink'])
  assert.deepEqual(ids(moveLayer(extra,'ink',2)),['paper','ink','type','mountain'])
  assert.equal(moveLayer(extra,'type',2),extra)
  const locked=updateLayer(extra,'mountain',{locked:true})
  assert.equal(moveLayer(locked,'type',0),locked)
  assert.equal(toggleClip(locked),locked)
})

test('Duplication remaps the clipped layer to the new base without copying media',()=>{
  const copy=duplicateLayer(doc,'mountain')
  assert.equal(copy.layers.length,5)
  assertPair(copy,1)
  assertPair(copy,3)
  assert.notEqual(copy.layers[1].id,copy.layers[3].id)
  assert.equal(activeLayer(copy),copy.layers[4])
  assert.equal(activeLayer(copy).asset,asset)
  assert.deepEqual(ids(moveLayer(copy,'mountain',4)),['paper',copy.layers[3].id,copy.layers[4].id,'type','mountain'])
})

test('Reject missing, nested or unrelated clipping targets and adjustments',()=>{
  assert.throws(()=>updateLayer(doc,'mountain',{clipTo:'paper'}))
  assert.throws(()=>updateLayer(doc,'type',{clipTo:'paper'}))
  assert.throws(()=>updateLayer(doc,'paper',{clipTo:'missing'}))
  assert.throws(()=>createLayer('adjustment',{clipTo:'paper'}))
  const stack=addLayer(source,createLayer('adjustment'))
  assert.equal(toggleClip(stack),stack)
  const top=addLayer(stack,type)
  assert.equal(toggleClip(top),top)
})
