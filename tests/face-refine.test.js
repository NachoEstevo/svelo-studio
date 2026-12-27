import test from 'node:test'
import assert from 'node:assert/strict'
import {refineFace} from '../lib/face-refine.js'
import {newPoint} from '../lib/points.js'
import {comparePatch,comparePeople} from './face-measure.js'
import probes from '../docs/face-check/probes.js'

const edge=256
const click={x:.5,y:.5}
const guide=new Uint8ClampedArray(edge*edge*4).fill(255)

function runner(...frames){
  const input=new Float32Array(edge*edge*3)
  return {
    input:()=>input,
    calls:0,
    infer(){
      const frame=frames[this.calls++]
      if(!frame)throw Error('No second prediction')
      const {p,r,x=128,y=128}=frame
      const logits=new Float32Array(edge*edge*6)
      for(let v=y-r;v<y+r;v++)for(let u=x-r;u<x+r;u++){
        logits[(edge*v+u)*6+3]=Math.log(5*p/(1-p))
      }
      return logits
    },
  }
}

// The guide is uniform so resampling can be a constant. The browser
// benchmark exercises actual Canvas2D and TensorFlow Lite on photographs.
function canvas(t) {
  const previous=[globalThis.OffscreenCanvas,globalThis.ImageData]
  globalThis.OffscreenCanvas=class {
    getContext(){return {putImageData(){},drawImage(){},getImageData:()=>({data:guide})}}
  }
  globalThis.ImageData=class {}
  t.after(()=>{
    for(const [i,name] of ['OffscreenCanvas','ImageData'].entries()){
      if(previous[i])globalThis[name]=previous[i]
      else delete globalThis[name]
    }
  })
}
const weak={r:8,p:.62}
const render=net=>refineFace(net,guide,guide.slice(),edge,edge,click)
const center=(128*edge+128)*4

test('An uncertain small face can gain coverage from a second local inference',t=>{
  canvas(t)
  const net=runner(weak,{r:46,p:.95})
  const mask=render(net)
  assert.equal(net.calls,2)
  assert.equal(mask[center],255)
  assert.deepEqual([...mask.slice(0,4)],[0,0,0,255])
  assert.deepEqual([...mask.slice(-4)],[0,0,0,255])
})

test('Reproject a click at the photo boundary without fading the outer edge',t=>{
  canvas(t)
  const net=runner({r:5,p:.62,x:6},{r:60,p:.95,x:60,y:125})
  const rgba=new Uint8ClampedArray(512*256*4).fill(255)
  const mask=refineFace(net,guide,rgba,512,256,{x:.025,y:.5})
  assert.equal(net.calls,2)
  const at=x=>mask[(128*512+x)*4]
  assert.ok(at(0)>230)
  assert.equal(at(12),255)
  assert.equal(at(60),0)
})

test('Keep the first mask for uncertain, incompatible or unavailable crops',t=>{
  canvas(t)
  const original=render(runner(weak))
  assert.ok(original[center]>127&&original[center]<220)
  for(const second of [{r:46,p:.65},{r:115,p:.95},{r:10,p:.95}]){
    const net=runner(weak,second)
    assert.deepEqual(render(net),original)
    assert.equal(net.calls,2)
  }
  delete globalThis.OffscreenCanvas
  const fallback=runner(weak)
  assert.deepEqual(render(fallback),original)
  assert.equal(fallback.calls,1)
})

test('A confident or large selection requires one inference and a miss stays a miss',t=>{
  canvas(t)
  for(const frame of [{r:6,p:.95},{r:24,p:.64}]){
    const net=runner(frame)
    render(net)
    assert.equal(net.calls,1)
  }
  const miss=runner({r:5,p:.95,x:12,y:12})
  assert.throws(()=>render(miss),/cheek/)
  assert.equal(miss.calls,1)
})

test('A failed restriction warns only for a live, global adjustment',async t=>{
  // The editor shell reads the keyboard platform when the module loads.
  if(!globalThis.navigator){
    globalThis.navigator={platform:''}
    t.after(()=>delete globalThis.navigator)
  }
  const {addSample}=await import('../ui/points.js')
  async function message(patch,reason='Could not find a face.'){
    let text=''
    const ctx={mode:'point',sampling:'face',pointIndex:0,refresh(){},notify:value=>{text=value},
      s:{points:[{...newPoint([170,134,115],true),...patch}]},
      maskSource:async()=>{throw Error(reason)}}
    await addSample(ctx,.5,.5)
    assert.equal(ctx.findingSubject,false)
    return text
  }
  assert.match(await message({}),/The adjustment still applies across the photo\./)
  for(const patch of [{mask:1},{enabled:false},{amount:0},{uniformHue:0,uniformChroma:0}]){
    assert.equal(await message(patch),'Could not find a face.')
  }
  assert.equal(await message({},'Selection cancelled.'),'')
  assert.equal(await message({},'Selection canceled.'),'')
})

test('Spill totals separate other people from background and ignore unlabeled pixels',()=>{
  const labels=Uint8Array.of(0,1,2,255)
  const base=new Uint8Array(16)
  const global=base.slice(),limited=base.slice()
  global[0]=1
  global[4]=limited[4]=2
  global[9]=3
  global[12]=255
  const out=comparePeople(labels,{base,global,limited})
  assert.equal(out.global.background.changed,1)
  assert.equal(out.global.selected.over2,0)
  assert.equal(out.global.others.over2,1)
  assert.equal(out.limited.others.changed,0)
  assert.throws(()=>comparePeople(labels.slice(1),{base,global}),/reference size/)
  const bytes=Uint8Array.from({length:36},(_,i)=>i+60)
  const same=comparePatch({base:bytes,disabled:bytes},newPoint([185,148,112],true),3)
  assert.equal(same.disabled.changed,0)
  assert.equal(same.disabled.convergence,0)
})

test('Portrait fixtures are distinct, labeled and inside the uncropped original',()=>{
  assert.equal(new Set(probes.map(p=>p.sha256)).size,probes.length)
  for(const p of probes){
    assert.match(p.sha256,/^[a-f0-9]{64}$/)
    if(p.raw!==undefined)continue
    assert.ok([4,5].includes(p.license))
    assert.match(p.reference,/^[a-f0-9]{64}$/)
    for(const [x,y] of [p.cheek,p.check,p.control,...(p.person?[p.person]:[])]){
      assert.ok(x>=3&&x+3<p.width&&y>=3&&y+3<p.height)
    }
  }
})
