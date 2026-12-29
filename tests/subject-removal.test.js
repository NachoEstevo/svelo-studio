import {test} from 'node:test'
import assert from 'node:assert/strict'
import {subjectWindow,boxedSubject,hasAlternateWindow} from '../lib/subject-box.js'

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
