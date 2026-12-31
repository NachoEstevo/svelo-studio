import {test} from 'node:test'
import assert from 'node:assert/strict'
import {removalBoxPlan} from '../lib/compose/remove-limit.js'
import {subjectWindow,boxedSubject,hasAlternateWindow,needsContext,preferContext,refineRemovalBox} from '../lib/subject-box.js'

const removal={removal:true}

test('Upright removal boxes keep the sides and aim above the waist even at a photo edge',()=>{
  for(const box of [[0,0,.05,.25],[.95,.75,.05,.25],[.4,.4,.05,.25]]){
    const usual=subjectWindow(box,1000,600)
    const {point,w,h,left,top,bounds}=subjectWindow(box,1000,600,false,removal)
    assert.equal(left,usual.left)
    assert.equal(w,usual.w)
    assert.ok(h<usual.h)
    assert.ok(Math.abs(left+point.x*w-box[0]*1000-25)<1e-8)
    assert.ok(Math.abs(top+point.y*h-box[1]*600-52.5)<1e-8)
    assert.deepEqual(bounds,[box[0]*1000-left,box[1]*600-top,50,150])
    assert.deepEqual(subjectWindow(box,1000,600,true,removal),subjectWindow(box,1000,600,true))
  }
})

test('Wide, tiny and very thin removal targets retain the original prompt',()=>{
  for(const box of [[0,0,.3,.3],[.45,.42,.01,.035],[.4,.1,.02,.8]]){
    assert.deepEqual(subjectWindow(box,1000,600,false,removal),subjectWindow(box,1000,600))
  }
})

test('Two clicks can differ even when both crops fill the frame',()=>{
  assert.ok(hasAlternateWindow([0,0,1,1],300,600))
  assert.equal(hasAlternateWindow([0,0,1,1],600,600),false)
})

test('Only a sparse torso prediction retries, at the box center',()=>{
  const region=subjectWindow([.4,.3,.2,.4],100,100,false,removal)
  const points=[],mask=new Float32Array(10000)
  for(let y=30;y<70;y++)mask.fill(1,y*100+40,y*100+60)
  const input={...region,edge:100}
  assert.equal(boxedSubject(input,p=>{points.push(p);return mask}),mask)
  assert.deepEqual(points,[region.point])
  points.length=0
  assert.equal(boxedSubject(input,p=>{points.push(p);return points.length===1?null:mask}),mask)
  assert.deepEqual(points,[region.point,{x:.5,y:.5}])
})

test('The context retry keeps the original box and the manual alternate independent',()=>{
  const box=[.4,.3,.1,.4],context={...removal,context:true}
  const primary=subjectWindow(box,1000,600,false,removal)
  const retry=subjectWindow(box,1000,600,false,context)
  const {left,top,w,h,point,bounds}=retry
  assert.ok(w>primary.w&&h>primary.h)
  assert.equal(left+point.x*w,450)
  assert.equal(top+point.y*h,240)
  assert.deepEqual(bounds,[400-left,180-top,100,240])
  assert.deepEqual(subjectWindow(box,1000,600,true,context),subjectWindow(box,1000,600,true))
})

test('A dense silhouette only retries on overflow and keeps a tall matching figure',()=>{
  const fused={fill:.8,span:1,spill:.04}
  const figure={fill:.5,span:.93,spill:.005,overlap:.49}
  assert.ok(needsContext(fused))
  assert.ok(!needsContext({...fused,spill:.01}))
  assert.ok(!needsContext(figure))
  assert.ok(preferContext(fused,figure))
  for(const change of [{span:.6},{overlap:.3},{spill:.03},{fill:.25},{fill:.8,overlap:.78},{fill:.85,overlap:.79}]){
    assert.ok(!preferContext(fused,{...figure,...change}))
  }
})

test('An incomplete silhouette can grow without losing its original subject',()=>{
  const partial={fill:.3,span:.65,spill:0}
  const figure={fill:.5,span:.94,spill:.005,overlap:.29}
  assert.ok(needsContext(partial))
  assert.ok(!needsContext({...partial,span:.95}))
  assert.ok(preferContext(partial,figure))
  for(const change of [{span:.68},{overlap:.14},{spill:.08},{fill:.8}]){
    assert.ok(!preferContext(partial,{...figure,...change}))
  }
})

test('The context retry checks the native span and untrimmed sides before reading any pixels',async()=>{
  const frame={width:2000,height:2000}
  const mask={width:500,height:500,getContext(){throw Error('Unexpected canvas read')}}
  const box=[.4,.25,.2,.49]
  // 980 native pixels plus 196 of expansion and 12 of padding on each end.
  assert.equal(removalBoxPlan(frame,box,10).retryContext,true)
  for(const b of [box,[0,.2,.1,.3],[.2,.001,.1,.3],[.9,.2,.1,.3],[.2,.697,.1,.3]]){
    const {retryContext}=removalBoxPlan(frame,b,11)
    assert.equal(retryContext,false)
    assert.equal(await refineRemovalBox(mask,{box:b,retryContext},()=>assert.fail()),mask)
  }
})

test('The context retry releases the unused canvas and propagates cancellation',async()=>{
  const prompt={box:[.4,.3,.2,.4],removal:true,retryContext:true}
  function canvas(rows){
    return {width:100,height:100,getContext:()=>({
      getImageData(x,y,w,h){
        const data=new Uint8ClampedArray(w*h*4)
        for(let j=30;j<30+rows;j++)for(let i=45;i<55;i++)data[((j-y)*w+i-x)*4+3]=255
        return {data}
      }
    })}
  }
  const partial=canvas(20),rejected=canvas(22),whole=canvas(40)
  assert.equal(await refineRemovalBox(partial,prompt,async()=>rejected),partial)
  assert.equal(rejected.width,0)
  assert.equal(await refineRemovalBox(partial,prompt,async()=>{throw Error('Unavailable')}),partial)
  const controller=new AbortController()
  await assert.rejects(refineRemovalBox(partial,prompt,async()=>{
    controller.abort()
    throw Error('Cancelled')
  },controller.signal),{name:'AbortError'})
  const mask=await refineRemovalBox(partial,prompt,async p=>{
    assert.deepEqual(p,{...prompt,context:true})
    return whole
  })
  assert.equal(mask,whole)
  assert.equal(partial.width,0)
  assert.equal(whole.width,100)
  let calls=0
  await refineRemovalBox(whole,prompt,async()=>{calls++})
  assert.equal(calls,0)
})
