import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot} from '../lib/compose/document-layer.js'
import {createLayer,createHistory,resizeDocument,packComposition,readComposition,updateLayer} from '../lib/compose/document.js'
import {groupGeometry,transformGroup,groupLayers,editGroup,copyGroup} from '../lib/compose/groups.js'
import {renderDeep} from '../render/compose/deep-render.js'
import {readRow} from './read-png.js'

const mask={shape:'rectangle',x:2,y:1.5,width:4,height:3,rotation:0,feather:0,invert:false}
const layer=(id,x,extra)=>createLayer('fill',{id,width:2,height:3,x,...extra})
const base={width:8,height:3,layers:[layer('a',1),layer('b',1,{clipTo:'a'}),layer('c',7)],activeId:'a'}
const doc=groupLayers(base,'a','c','Outer')
const outer=doc.layers[0].folders[0].id
const nested=groupLayers(doc,'a','b','Inner')
const inner=nested.layers[0].folders[1].id
const stack=editGroup(editGroup(nested,inner,{mask}),outer,{mask,opacity:.5})

test('Rotate and scale around a shared center, translate once and carry nested masks through undo and save',async()=>{
  assert.deepEqual(groupGeometry(stack,outer),{x:4,y:1.5,width:8,height:3,blocked:''})
  const history=createHistory(stack)
  const next=history.commit(transformGroup(stack,outer,{dx:3,dy:5,rotation:90,scale:2}))
  const [a,b,c]=next.layers
  assert.equal(a.x,7)
  assert.equal(a.y,.5)
  assert.equal(a.rotation,90)
  assert.equal(b.clipTo,a.id)
  assert.equal(b.scale,2)
  assert.equal(c.y,12.5)
  const moved={...mask,x:7,y:2.5,width:8,height:6,rotation:90}
  for(const f of a.folders)assert.deepEqual(f.mask,moved)
  assert.deepEqual(history.undo(),stack)
  assert.deepEqual(history.redo(),next)
  const restored=await readComposition(await packComposition(next))
  assert.deepEqual(restored,next)
  assert.ok(Object.isFrozen(restored.layers[0].folders[0].mask))
  const larger=resizeDocument(restored,12,7)
  assert.deepEqual(larger.layers[0].folders[1].mask,{...moved,x:9,y:4.5})
  const shifted=transformGroup(larger,inner,{dx:5})
  assert.equal(shifted.layers[0].folders[0].mask.x,9)
  assert.equal(shifted.layers[0].folders[1].mask.x,14)
  assert.deepEqual(copyGroup(shifted,outer).layers[3].folders[1].mask,shifted.layers[0].folders[1].mask)
})

test('Reject partial transforms, malformed masks and mismatched sibling settings',()=>{
  const locked=updateLayer(stack,'b',{locked:true})
  assert.throws(()=>transformGroup(locked,outer,{dx:1}),/Unlock/)
  assert.equal(transformGroup(locked,outer,{}),locked)
  assert.throws(()=>transformGroup(stack,outer,{scale:-1}))
  for(const patch of [{width:0},{shape:'other'},{feather:1},{x:NaN},{invert:1},{asset:4}]){
    assert.throws(()=>editGroup(stack,outer,{mask:{...mask,...patch}}),/Invalid group mask/)
  }
  const broken=structuredClone(stack)
  broken.layers[1].folders[0].mask.y=2
  assert.throws(()=>snapshot(broken),/order/)
})

test('16-bit alpha is masked once after group compositing, including inverted feather and rotated crops',async()=>{
  const fill=id=>createLayer('fill',{id,width:8,height:3})
  const full=groupLayers({...base,layers:[fill('a'),fill('b')]},'a','b','Together')
  const id=full.layers[0].folders[0].id
  async function alpha(patch){
    const next=editGroup(full,id,{mask:{...mask,...patch},opacity:.5})
    const pixels=await readRow(await renderDeep(next),8,1)
    return pixels.filter((_,i)=>i%4===3)
  }
  assert.deepEqual(await alpha({}),[32768,32768,32768,32768,0,0,0,0])
  assert.deepEqual(await alpha({rotation:90,height:2}),[0,32768,32768,0,0,0,0,0])
  assert.deepEqual(await alpha({shape:'ellipse',feather:1,invert:true}),[24576,8192,8192,24576,32768,32768,32768,32768])
})
