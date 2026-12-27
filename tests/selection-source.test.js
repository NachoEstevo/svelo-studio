import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {skyExposure,selectionSource} from '../lib/selection-source.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
function frame(gain,level,clipped=200) {
  const raw16=new Uint16Array(100*100*4).fill(Math.round(level*65535))
  raw16.fill(65535,0,4*clipped)
  return {raw16,width:100,height:100,scene:{
    matrix:[gain,0,0,0,gain,0,0,0,gain],clipLevels:[.97,1,1],
  }}
}

test('Meter only a clipped camera sky with enough headroom for the correction',()=>{
  const bright=frame(3,.34)
  for(const kind of ['water','vegetation','fastSky','subject','people','face'])
    assert.equal(skyExposure(null,bright,kind),0)
  for(const source of [{},{scene:{}},{scene:{clipLevels:null}}])
    assert.equal(skyExposure(null,source,'sky'),0)
  assert.equal(skyExposure(engine,bright,'sky'),-1.5)
  assert.equal(skyExposure(engine,frame(2,.04),'sky'),.9)
  assert.equal(skyExposure(engine,frame(2,.34),'sky'),0)
  assert.equal(skyExposure(engine,frame(3,.08),'sky'),0)
  assert.equal(skyExposure(engine,frame(3,.34,80),'sky'),0)
})

test('A guide preserves orientation and excludes the current grade and optics',async t=>{
  const settings=Object.freeze({rotation:90,flipX:true,flipY:false,exposure:4,contrast:-12,
    straighten:3,optics:{vertical:5},masks:[],recovery:0})
  const upright={rotation:90,flipX:true,flipY:false}
  const calls=[],closed=[]
  const renderer={engine,async exportImage(source,state,options){
    assert.deepEqual(options,{maxEdge:1536,type:'image/png'})
    calls.push(state)
    return calls.length
  }}
  const prior=globalThis.createImageBitmap
  t.after(()=>{if(prior)globalThis.createImageBitmap=prior;else delete globalThis.createImageBitmap})
  globalThis.createImageBitmap=async id=>({close(){closed.push(id)}})
  const bright=frame(3,.34)
  const plain=await selectionSource(renderer,bright,settings,'face')
  const shadow=await selectionSource(renderer,frame(2,.04),settings,'sky')
  assert.deepEqual(calls,[upright,{...upright,exposure:.9,contrast:30,recovery:100}])
  assert.equal(shadow.skyContext,undefined)
  plain.image.close()
  shadow.image.close()
  const job=new AbortController()
  const interrupted={engine,async exportImage(...args){
    const id=await renderer.exportImage(...args)
    if(id===4)job.abort()
    return id
  }}
  await assert.rejects(selectionSource(interrupted,bright,settings,'sky',job.signal),{name:'AbortError'})
  assert.deepEqual(calls.slice(2),[{...upright,exposure:-1.5,contrast:30,recovery:100},upright])
  assert.deepEqual(closed,[1,2,3])
})
