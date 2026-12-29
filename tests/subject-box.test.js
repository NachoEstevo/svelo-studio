import {test} from 'node:test'
import assert from 'node:assert/strict'
import {subjectWindow,limitSubject,boxedSubject,hasAlternateWindow} from '../lib/subject-box.js'
import {boxPrompt} from './mask-quality.js'

test('A boxed subject uses context on each axis and keeps its center near photo edges',()=>{
  const window=subjectWindow([.45,.4,.1,.2],1000,600)
  assert.deepEqual(window,{left:325,top:90,w:350,h:420,point:{x:.5,y:.5},bounds:[125,150,100,120]})
  for(const [x,y] of [[0,0],[.98,0],[0,.96],[.98,.96]]){
    const {left,top,w,h,point}=subjectWindow([x,y,.02,.04],639,411)
    assert.ok(left>=0&&top>=0&&left+w<=639&&top+h<=411)
    assert.ok(Math.abs((left+point.x*w)/639-x-.01)<1e-8)
    assert.ok(Math.abs((top+point.y*h)/411-y-.02)<1e-8)
  }
  const full=subjectWindow([0,0,1,1],97,121)
  assert.deepEqual([full.w,full.h],[97,121])
  const tiny=subjectWindow([.49,.49,.001,.001],300,160)
  assert.deepEqual([tiny.w,tiny.h],[24,24])
})

test('The optional square keeps the crop area and prompt center on the image grid',()=>{
  const box=[.45,.475,.1,.05]
  const usual=subjectWindow(box,1000,500)
  const alternate=subjectWindow(box,1000,500,true)
  assert.deepEqual([usual.w,usual.h],[350,88])
  assert.deepEqual([alternate.w,alternate.h],[175,175])
  assert.deepEqual(usual,subjectWindow(box,1000,500,false))
  assert.ok(hasAlternateWindow(box,1000,500))
  for(const {left,top,w,h,point,bounds} of [usual,alternate]){
    assert.equal(left+w*point.x,500)
    assert.equal(top+h*point.y,250)
    assert.deepEqual([left+bounds[0],top+bounds[1],bounds[2],bounds[3]],[450,237.5,100,25])
  }
})

test('Skip an identical crop after minimum size, pixel rounding or frame clipping',()=>{
  for(const box of [[0,0,1,1],[.45,.4,.1,.2],[.2,.3,.001,.003],[.4,.4,.1,.2001]]){
    assert.equal(hasAlternateWindow(box,1000,500),false)
    assert.deepEqual(subjectWindow(box,1000,500),subjectWindow(box,1000,500,true))
  }
  assert.equal(hasAlternateWindow([.4,.4,.1,.1],1000,500),true)
})

test('Square context contains edge boxes and long, thin subjects after clipping',()=>{
  for(const box of [[0,0,.04,.02],[.96,.98,.04,.02],[.08,.49,.83,.001],[.51,.02,.001,.96]]){
    const [x,y,bw,bh]=box
    const {left,top,w,h,bounds,point}=subjectWindow(box,639,411,true)
    assert.ok(left>=0&&top>=0&&left+w<=639&&top+h<=411)
    assert.ok(bounds[0]>=0&&bounds[1]>=0&&bounds[0]+bounds[2]<=w+1e-8&&bounds[1]+bounds[3]<=h+1e-8)
    assert.ok(Math.abs((left+point.x*w)/639-x-bw/2)<1e-8)
    assert.ok(Math.abs((top+point.y*h)/411-y-bh/2)<1e-8)
  }
})

test('Reject malformed subject rectangles before starting a worker',()=>{
  for(const box of [[0,0,1],null,[0,0,0,1],[0,0,1,-1],[-.01,0,.01,1],[1,0,1,1],[0,0,1,NaN]])
    assert.throws(()=>subjectWindow(box,32,32),/box/)
})

test('A nearby instance fades beyond the prompt while the mask stays fully opaque',()=>{
  const rgba=new Uint8ClampedArray(48*24*4).fill(255)
  const at=(i,j,channel=0)=>rgba[(j*48+i)*4+channel]
  limitSubject(rgba,48,24,[4,7,40,10])
  assert.equal(at(12,7),255)
  assert.equal(at(43,16),255)
  assert.equal(at(44,16),223)
  assert.equal(at(1,14),96)
  assert.equal(at(15,6),128)
  assert.equal(at(15,17),128)
  assert.equal(at(15,18),0)
  for(let i=0;i<rgba.length;i+=4){
    assert.ok(rgba[i]===rgba[i+1]&&rgba[i]===rgba[i+2])
    assert.equal(rgba[i+3],255)
  }
})

test('Reference boxes use deterministic padding, jitter and clipping, independent of the ideal click',()=>{
  const entry={id:'000000002353',box:[.85,.04,.15,.06]}
  const [x,y,w,h]=boxPrompt(entry)
  assert.ok(x<.85&&y<.04&&x+w===1&&h>.06)
  assert.deepEqual(boxPrompt({...entry,x:0,y:0}),[x,y,w,h])
})

const windowAtEdge={bounds:[0,10,20,40],w:50,h:100,edge:100,point:{x:.2,y:.3}}
function block(map,x,y,w,h){
  for(let j=y;j<y+h;j++)map.fill(1,j*100+x,j*100+x+w)
  return map
}

test('A sparse center retries once above it and recovers a larger, contained silhouette',()=>{
  const tensor=new Float32Array(10000),points=[]
  const mask=boxedSubject(windowAtEdge,point=>{
    points.push(point)
    return points.length===1?block(tensor,15,23,10,14):block(tensor.fill(0),3,12,28,32)
  })
  assert.equal(points.length,2)
  assert.deepEqual(points[0],windowAtEdge.point)
  assert.equal(points[1].x,.2)
  assert.ok(Math.abs(points[1].y-.22)<1e-8)
  assert.equal(mask[12*100+3],1)
  assert.equal(mask[44*100+3],0)
})

test('A usable subject has no second pass and a weak center can recover',()=>{
  const full=block(new Float32Array(10000),7,15,24,32)
  let calls=0
  assert.equal(boxedSubject(windowAtEdge,()=>{calls++;return full}),full)
  assert.equal(calls,1)
  assert.equal(boxedSubject(windowAtEdge,p=>p.y<.25?full:null),full)
  assert.ok(!boxedSubject(windowAtEdge,()=>null))
})

test('A rejected retry keeps the center mask even when inference overwrites its tensor',()=>{
  for(const retry of [
    tensor=>block(tensor,10,18,80,30),
    tensor=>block(tensor,14,17,12,14),
    ()=>null,
    ()=>{throw Error('Inference failed')}
  ]){
    const tensor=block(new Float32Array(10000),15,23,10,14)
    const snapshot=tensor.slice()
    const result=boxedSubject(windowAtEdge,p=>p.y<.25?retry(tensor.fill(0)):tensor)
    assert.deepEqual(result,snapshot)
  }
  assert.throws(()=>boxedSubject(windowAtEdge,()=>{throw Error('First inference failed')}),/First inference/)
})

test('A subpixel box cannot justify changing the prompt',()=>{
  let calls=0
  const data={...windowAtEdge,bounds:[0,0,.1,.1],point:{x:.001,y:.0005}}
  const prediction=new Float32Array(10000)
  assert.equal(boxedSubject(data,()=>{calls++;return prediction}),prediction)
  assert.equal(calls,1)
})
