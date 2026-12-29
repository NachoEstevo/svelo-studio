import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot,layerTree} from '../lib/compose/document-layer.js'
import {createLayer,addLayer,moveLayer,toggleClip,selectLayer,clipping,createDocument,
  isolateLayer,packComposition,readComposition,activeLayer} from '../lib/compose/document.js'
import {copyGroup,editGroup,groupLayers,groupInfo,moveGroup} from '../lib/compose/groups.js'

const fill=id=>createLayer('fill',{id,width:100,height:60})
const initial=['b','c','d','e'].reduce((d,id)=>addLayer(d,fill(id)),createDocument(fill('a')))
const ids=doc=>doc.layers.map(l=>l.id).join('')
const grouped=groupLayers(initial,'d','b','Scene')
const scene=grouped.layers[2].folders[0].id

test('Groups wrap adjacent siblings, nested groups remain intact, storage keeps isolation',async()=>{
  const nested=groupLayers(grouped,'c','d','Letters')
  const inner=activeLayer(nested).folders[1].id
  assert.equal(groupInfo(nested,inner).up,null)
  assert.equal(ids(moveGroup(nested,inner,'down')),'acdbe')
  assert.equal(ids(moveGroup(nested,scene,'up')),'aebcd')
  assert.equal(ids(moveGroup(nested,scene,'down')),'bcdae')
  const next=groupLayers(nested,'c','e','Parent')
  assert.equal(next.layers[1].folders.length,2)
  assert.equal(next.layers[2].folders.length,3)
  const loaded=await readComposition(await packComposition(next))
  assert.deepEqual(next,loaded)
  const split=editGroup(loaded,scene,null)
  assert.equal(split.layers[3].folders.length,2)
  assert.equal(split.layers[3].folders[1].name,'Letters')
  assert.throws(()=>{split.layers[3].folders[1].name='Oops'})
})

test('Clipping pairs never split, even when copied, moved or hidden',()=>{
  const doc=toggleClip(selectLayer(initial,'c'))
  const next=groupLayers(doc,'c','d','Masked')
  const id=next.layers[1].folders[0].id
  assert.equal(clipping(selectLayer(next,'e')).allowed,false)
  const copy=copyGroup(next,id)
  assert.equal(copy.layers.length,8)
  assert.notEqual(copy.layers[4].folders[0].id,id)
  assert.equal(copy.layers[5].clipTo,copy.layers[4].id)
  assert.equal(layerTree(copy)[1].children[0].clip.layer.id,'c')
  const moved=moveLayer(next,'b',4)
  assert.equal(ids(moved),'adebc')
  assert.equal(moved.layers[4].folders,undefined)
  assert.equal(moved.layers[3].folders,undefined)
  const gone=editGroup(next,id,{visible:false})
  assert.equal(layerTree(gone).length,2)
  assert.equal(isolateLayer(gone),null)
  assert.equal(isolateLayer(editGroup(next,id,{opacity:0})),null)
  assert.equal(layerTree(editGroup(next,id,{opacity:.25}))[1].layer.opacity,.25)
})

test('Reject invalid group graphs and settings on import',()=>{
  const mutate=fn=>{
    const doc=structuredClone(grouped)
    fn(doc.layers)
    return ()=>snapshot(doc)
  }
  assert.throws(mutate(l=>delete l[2].folders))
  assert.throws(mutate(l=>l[1].folders=[{...l[1].folders[0],blend:'other'}]))
  assert.throws(mutate(l=>l[1].folders=[{...l[1].folders[0],opacity:.3}]))
  assert.throws(mutate(l=>l[1].folders[0].id='a'))
  assert.throws(mutate(l=>l[1].folders.push(l[1].folders[0])))
  assert.throws(mutate(l=>l[1].clipTo='a'))
  let doc=grouped
  for(let i=0;i<3;i++)doc=groupLayers(doc,'b','b','Within')
  assert.throws(()=>groupLayers(doc,'b','b','Too deep'),/four/)
})
