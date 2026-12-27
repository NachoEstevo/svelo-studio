import test from 'node:test'
import assert from 'node:assert/strict'
import {linearSRGB,p3ThumbnailToSRGB} from '../lib/display-rgb.js'

test('P3 thumbnails convert primaries while preserving alpha and neutral grays',()=>{
  const pixels=Uint8ClampedArray.of(89,231,89,113,102,178,77,255,255,0,0,0,12,5,30,128)
  p3ThumbnailToSRGB(pixels)
  assert.deepEqual([...pixels],[0,235,60,113,71,180,59,255,255,0,0,0,13,5,31,128])
  const ramp=Uint8ClampedArray.from({length:1024},(_,i)=>i%4===3?255-(i>>2):i>>2)
  const before=ramp.slice()
  p3ThumbnailToSRGB(ramp)
  assert.deepEqual(ramp,before)
})

test('Point Color keeps wide values outside sRGB until presentation',()=>{
  const [r,g,b]=linearSRGB([255,0,0],'display-p3')
  assert.ok(r>1&&g<0&&b<0)
  assert.deepEqual(linearSRGB([255,0,0],'srgb'),[1,0,0])
})
