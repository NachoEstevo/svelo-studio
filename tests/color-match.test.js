import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {defaults} from '../lib/settings.js'
import {colorMatch,matchProfile,protectMatch} from '../lib/color-match.js'

const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const ramp=Array.from({length:181},(_,i)=>i+30)
const profile=fn=>matchProfile(new Uint8ClampedArray(ramp.flatMap(n=>[...fn(n),255])))
const source=profile(n=>[n,n,n])
const warm=profile(n=>[n+40,n+20,n+10])
const base=defaults(),samples=engine.curve(base.curves[0])

test('an identical reference leaves all edits unchanged and transparent pixels are excluded',()=>{
  assert.deepEqual({...base,...colorMatch(base,samples,source,source,100)},base)
  assert.deepEqual(colorMatch(base,samples,source,warm,0),{})
  assert.deepEqual(matchProfile([50,60,80,255,255,0,0,0]),matchProfile([50,60,80,255]))
  assert.throws(()=>matchProfile([0,0,0,0]),/opaque/)
})

test('the actual engine moves a neutral midtone toward a brighter, warmer reference',()=>{
  const middle=amount=>{
    const table=engine.lut({...base,...colorMatch(base,samples,source,warm,amount)})
    const index=3*(33*33+33+1)*16
    return table.slice(index,index+3)
  }
  const half=middle(50),full=middle(100)
  assert.ok(full[0]>full[1]&&full[1]>full[2])
  assert.ok(full[1]>half[1]&&half[1]>.5)
  assert.ok(full[0]-full[2]>half[0]-half[2])
})

test('palette-only resolves split hues, preserves previous luminance and leaves the curve alone',()=>{
  const split=profile(n=>n<120?[n-10,n,n+15]:[n+20,n,n-10])
  const settings=defaults()
  settings.grading[2]=[359,5,9]
  const patch=colorMatch(settings,samples,source,split,100,'palette')
  assert.equal(patch.curves,undefined)
  assert.ok(patch.grading[0][0]>180&&patch.grading[0][0]<270)
  assert.ok(patch.grading[2][0]<60)
  assert.equal(patch.grading[2][2],9)
  assert.deepEqual(settings.grading[2],[359,5,9])
})

test('tone-only preserves hand-placed knots, individual channels, endpoints and monotonicity',()=>{
  const settings=defaults()
  settings.curves[0].splice(1,0,[.32,.23])
  settings.curves[1][0][1]=.01
  const original=structuredClone(settings)
  for(const ref of [warm,profile(()=>[255,255,255]),profile(()=>[0,0,0])]){
    const patch=colorMatch(settings,engine.curve(settings.curves[0]),source,ref,100,'tone')
    assert.deepEqual(Object.keys(patch),['curves'])
    assert.deepEqual(patch.curves.slice(1),settings.curves.slice(1))
    assert.ok(patch.curves[0].some(([x])=>x===.32))
    const curve=engine.curve(patch.curves[0])
    assert.equal(curve[0],0)
    assert.equal(curve.at(-1),1)
    assert.ok(curve.every((v,i)=>!i||v>=curve[i-1]))
  }
  assert.deepEqual(settings,original)
})

test('headroom correction targets newly clipped ranges and respects chosen mode',()=>{
  const high={...source,highlights:.03}
  const match=colorMatch(base,samples,source,warm,100)
  assert.equal(protectMatch(match,high,high,100,'both'),null)
  const safe=protectMatch(match,source,high,100,'both')
  assert.equal(safe.curves[0][0][1],0)
  assert.ok(safe.curves[0].at(-1)[1]<1)
  assert.equal(match.curves[0].at(-1)[1],1)
  const palette=colorMatch(base,samples,source,warm,100,'palette')
  const fixed=protectMatch(palette,source,high,100,'palette')
  assert.equal(fixed.curves,undefined)
  assert.ok(fixed.grading[2][2]<0)
  assert.deepEqual(fixed.grading.slice(0,2),palette.grading.slice(0,2))
})
