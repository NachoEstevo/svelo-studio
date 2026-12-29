import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {aligned,developLink,refreshLinked} from '../lib/compose/linked.js'
import {createLayer,createDocument,activeLayer,duplicateLayer,updateLayer,packComposition,readComposition,
  toggleClip,addLayer,replaceClippedPhoto} from '../lib/compose/document.js'

const bytes=await readFile(new URL('../assets/seta.png',import.meta.url))
const png=()=>new Blob([bytes],{type:'image/png'})
const link=developLink('source')
const image=options=>createLayer('image',{asset:png(),width:192,height:192,link,...options})
const first=image({mask:png(),rotation:32,opacity:.4,x:52,scale:2})
const doc=createDocument(first)
test('Updating linked Develop layers preserves masks, transforms, names and shared immutable assets',async()=>{
  const copies=await readComposition(await packComposition(duplicateLayer(doc,first.id)))
  const next=image({name:'Unrelated name',link:developLink('source',{temperature:5800,exposure:2})})
  const refreshed=refreshLinked(copies,next,true)
  assert.equal(refreshed.layers[0].asset,next.asset)
  assert.equal(activeLayer(refreshed).asset,next.asset)
  assert.deepEqual({...refreshed.layers[0],asset:copies.layers[0].asset},copies.layers[0])
  assert.equal(refreshed.layers[0].mask,copies.layers[0].mask)
  assert.notEqual(copies.layers[0].asset,refreshed.layers[0].asset)
  const locked=updateLayer(copies,first.id,{locked:true})
  assert.equal(refreshLinked(locked,next,true).layers[0],locked.layers[0])
  assert.equal(refreshLinked(copies,next).layers[0],copies.layers[0])
})

test('A mask blocks changed geometry even at identical dimensions, prior project remains unchanged',()=>{
  for(const settings of [{flipX:true},{rotation:2},{straighten:.5},{crop:{x:.1,w:.8}},{optics:{horizontal:3}}]){
    const candidate=image({link:developLink('source',settings)})
    assert.equal(aligned(first,candidate),false)
    assert.throws(()=>refreshLinked(doc,candidate),/framing/)
  }
  assert.throws(()=>refreshLinked(doc,image({width:150})))
  assert.throws(()=>refreshLinked(doc,image({link:developLink('other')})))
  assert.throws(()=>image({link:{id:'bad value',geometry:'[]'}}))
  assert.throws(()=>image({paint:true}))
  assert.throws(()=>createLayer('fill',{link}))
})

test('Refreshing a clipping child preserves the anchor and a disk replacement detaches the link',()=>{
  const stack=toggleClip(addLayer(createDocument(createLayer('text')),image()))
  const changed=refreshLinked(stack,image({width:384}))
  assert.equal(activeLayer(changed).scale,.5)
  assert.equal(activeLayer(changed).clipTo,stack.layers[0].id)
  assert.equal(activeLayer(replaceClippedPhoto(changed,image({link:null}))).link,null)
})
