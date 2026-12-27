import test from 'node:test'
import assert from 'node:assert/strict'
import {maskPlan,availableMasks} from '../lib/mask-links.js'
import {dropMask,newPoint} from '../lib/points.js'
import {newMask,transform} from '../lib/geo.js'
import {newSky} from '../lib/sky.js'
import {defaults,record,newEdits,styleFrom} from '../lib/settings.js'
import {packProject,readProject} from '../lib/project.js'

function example(){
  const s=defaults()
  s.masks=['brush','radial','linear','brush','radial','linear'].map(kind=>newMask(kind,s.crop))
  s.masks[0].links=[{index:4,op:'subtract'},{index:2,op:'add'}]
  s.masks[4].links=[{index:3,op:'intersect'}]
  s.masks[2].links=[{index:3,op:'subtract'}]
  s.sky=newSky(0,'blue')
  s.points=[{...newPoint([123,131,47]),mask:4}]
  return s
}

test('Resolve nested links once before using them, preserving operator order',()=>{
  const {masks}=example()
  assert.deepEqual(maskPlan(masks),{
    order:[3,0,0,4,0,1,2,1,1,0,2,2,1,4,0,5,4,0],
    links:[3,2,3,1,4,1,2,0],
  })
  assert.deepEqual(availableMasks(masks,0),[1,3,5])
  assert.deepEqual(availableMasks(masks,3),[1,5])
  for(let i=0;i<6;i++)masks[i].links=masks.slice(0,i).map((_,j)=>({index:j,op:'add'}))
  assert.equal(maskPlan(masks).links.length,30)
  assert.deepEqual(availableMasks(masks,2),[])
})

test('Deleting a helper disables all dependent edits while keeping other masks intact',()=>{
  const s=example()
  dropMask(s,1)
  assert.equal(s.masks[0].links[0].index,3)
  assert.equal(s.masks[3].links[0].index,2)
  assert.equal(s.points[0].mask,3)
  assert.equal(dropMask(s,2),3)
  assert.deepEqual(s.masks.map(m=>m.enabled),[false,false,false,true])
  assert.equal(s.masks[2].links,undefined)
  assert.equal(s.points[0].mask,2)
  assert.equal(s.sky.mask,0)
  assert.ok(maskPlan(s.masks))
})

test('Mask links, density, highlights and tint travel with edits through history and rotation',async()=>{
  const s=example()
  Object.assign(s.masks[4],{density:86,tint:33,highlights:-65})
  const data=newEdits('linked')
  record(data,s,'Link layers')
  const plan=maskPlan(s.masks)
  transform(s,'right')
  assert.deepEqual(maskPlan(s.masks),plan)
  record(data,s,'Rotate')
  assert.equal(styleFrom(s).masks,undefined)
  const photo={width:512,height:768,name:'frame.jpg',rating:2,data}
  const restored=await readProject(await packProject(photo,new Blob(['frame']),true))
  assert.deepEqual(restored.data,JSON.parse(JSON.stringify(data)))
})

test('Reject cycles, missing links, duplicate operands and invalid local controls on save',async()=>{
  for(const invalid of [
    {links:[{index:0,op:'add'}]}, {links:[{index:3,op:'intersect'}]},
    {links:[{index:6,op:'add'}]}, {links:[{index:1,op:'multiply'}]},
    {links:[{index:1,op:'subtract'},{index:1,op:'add'}]},
    {links:null},{density:-1},{density:'100'},{highlights:105},{tint:-110}
  ]){
    const s=example()
    Object.assign(s.masks[3],invalid)
    const data=newEdits('bad')
    record(data,s,'Malformed')
    await assert.rejects(packProject({width:512,height:768,name:'frame.jpg',rating:2,data},new Blob(['a'])),/settings/)
  }
})
