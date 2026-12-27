import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,styleFrom,applyStyle} from '../lib/settings.js'
import {newPoint,dropMask,oklch} from '../lib/points.js'

test('A mask deletion never reassigns a local skin adjustment to an unrelated mask',()=>{
  const settings=defaults()
  settings.masks=[{},{},{}]
  settings.points=[1,2,-1].map(mask=>({...newPoint([168,130,100],true),mask}))
  dropMask(settings,1)
  assert.deepEqual(settings.points.map(p=>[p.enabled,p.mask]),[[false,-1],[true,1],[true,-1]])
})

test('Preset and sync keep the target’s localized samples and isolate mutable arrays',()=>{
  const [a,b]=[defaults(),defaults()]
  const p=newPoint([150,80,70])
  a.points=[p,{...p,mask:0}]
  b.points=[{...p,mask:1}]
  applyStyle(b,styleFrom(a))
  assert.deepEqual(b.points.map(p=>p.mask),[-1,1])
  b.points[0].rgb[0]=0
  assert.equal(a.points[0].rgb[0],150)
})

test('CSS OKLCH reference and neutral axis',()=>{
  const [l,c,h]=oklch([255,0,0])
  assert(Math.abs(l-.62796)<.00001&&Math.abs(c-.25768)<.00001&&Math.abs(h*180/Math.PI-29.2339)<.001)
  assert(oklch([243,243,243])[1]<1e-6)
})
