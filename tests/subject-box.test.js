import {test} from 'node:test'
import assert from 'node:assert/strict'
import {subjectWindow,limitSubject} from '../lib/subject-box.js'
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
