import test from 'node:test'
import assert from 'node:assert/strict'
import {isRaw,releaseRawFrame} from '../lib/raw.js'
import {developRaw} from '../lib/raw-decode.js'
import {dngFixture} from './raw-fixture.js'

test('RAW detection covers original File names and persisted Blob types', () => {
  assert.equal(isRaw({name:'photo.NEF'}), true)
  assert.equal(isRaw('photo.Cr3'), true)
  assert.equal(isRaw({type:'image/x-luma-raw'}), true)
  assert.equal(isRaw({name:'test.arw.jpg',type:'image/jpeg'}), false)
  assert.equal(isRaw({type:'image/png'}), false)
})

test('Temporary frames can release both native and Fit buffers without touching preview or raster arrays',()=>{
  const fresh=()=>({rawInfo:{},width:32,raw16:new Uint16Array(32*4),sceneProxy:{raw16:new Uint16Array(8*4)}})
  const preview={...fresh(),rawPreview:true}, raster={...fresh(),rawInfo:undefined,raster16:true}
  for (const frame of [preview,raster]) {
    releaseRawFrame(frame)
    assert.deepEqual([frame.width,frame.raw16.length,frame.sceneProxy.raw16.length],[32,128,32])
  }
  for (const shared of [true,false]) {
    const frame=fresh()
    if (shared) frame.sceneProxy.raw16=frame.raw16
    releaseRawFrame(frame)
    releaseRawFrame(frame)
    assert.equal(frame.width,0)
    if (ArrayBuffer.prototype.transfer) {
      assert.equal(frame.raw16.length,0)
      assert.equal(frame.sceneProxy.raw16.length,0)
    }
  }
})

test('LibRaw develops a generated RGGB DNG with no preview and retains 16-bit detail', async () => {
  const {width, height, rgba, preview, info} = await developRaw(dngFixture())
  assert.deepEqual([width,height], [1024,128])
  assert.deepEqual([info.model,info.black,info.white],['Luma Generated RGGB',512,15871])
  assert.ok(rgba instanceof Uint16Array)
  assert.equal(rgba.length, width*height*4)
  const steps = new Set()
  for (let x=4; x<width-4; x++) {
    const j = (20*width+x)*4
    const y = x/(width-1)
    const reference = Math.round(65535*(1.055*y**(1/2.4)-.055))
    assert.ok(Math.abs(reference-rgba[j]) < 64, 'Neutral wedge must use the sRGB transfer.')
    assert.equal(preview[j], Math.round(rgba[j]/257))
    assert.equal(rgba[j+3], 65535)
    steps.add(rgba[j])
  }
  assert.ok(steps.size > 1000)
  for (const [channel,x] of [100,500,900].entries()) {
    const j = (100*width+x)*4
    const rgb = Array.from(preview.subarray(j,j+3))
    assert.deepEqual(rgb,[0,1,2].map(c => c===channel ? 231 : 89))
  }
})

test('LibRaw respects sensor orientation and rejects an invalid file', async () => {
  const rotated = await developRaw(dngFixture(6))
  assert.deepEqual([rotated.width,rotated.height],[128,1024])
  await assert.rejects(() => developRaw(new ArrayBuffer(512)))
})

function decodedRGB(data, x){
  const i = (100*1024 + x)*4
  return Array.from(data.subarray(i,i+3),v=>{
    const c=v/65535
    return c<=.04045?c/12.92:((c+.055)/1.055)**2.4
  })
}

test('Display P3 output agrees with independent D65 primary conversion for in-gamut patches', async()=>{
  const {rgba} = await developRaw(dngFixture(),'display-p3')
  // Linear sRGB → XYZ → Display P3 with the chromaticities from CSS Color 4.
  const matrix = [[.82246197,.17753803,0],[.0331942,.9668058,0],[.01708263,.07239744,.91051993]]
  for(const [index,x] of [100,500,900].entries()){
    const actual = decodedRGB(rgba,x)
    for(const [i,row] of matrix.entries()){
      const expected = .1 + .7*row[index]
      assert.ok(Math.abs(actual[i]-expected)<.00015)
    }
  }
})

test('Redeveloping the wide camera mosaic preserves colors lost in the sRGB rendition',async()=>{
  const camera=dngFixture(1,true)
  const narrow=await developRaw(camera)
  const wide=await developRaw(camera,'display-p3')
  assert.equal(decodedRGB(narrow.rgba,500)[0],0)
  const rgb=decodedRGB(wide.rgba,500)
  assert.ok(rgb.every((n,i)=>Math.abs(n-[.1,.8,.1][i])<.0001))
  const redInLinearSRGB=1.22494*rgb[0]-.22494*rgb[1]
  assert.ok(redInLinearSRGB < -.05)
  await assert.rejects(developRaw(camera,'unknown'),/color space/)
})
