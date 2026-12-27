import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateSync,inflateSync} from 'node:zlib'
import {srgb} from '../assets/profiles/srgb.js'
import {compressedP3} from '../assets/profiles/p3.js'
import {iccSpace} from '../lib/p3-input.js'
import {pngChunk} from '../lib/png16.js'
import {decodePng16} from '../lib/png-input.js'
import {decodeTiff16} from '../lib/tiff-input.js'
import {isRaster16,rasterProxy} from '../lib/raster.js'
import {resampleRaw} from '../lib/raw-upload.js'
import {defaults} from '../lib/settings.js'
import {exportImage} from '../render/export.js'

function png({w=1,h=1,kind=6,adam7=false,rows=Buffer.alloc(9),tags=[]}={}) {
  const header=Buffer.alloc(13)
  header.writeUInt32BE(w)
  header.writeUInt32BE(h,4)
  header.set([16,kind,0,0,+adam7],8)
  const idat=deflateSync(rows)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),pngChunk('IHDR',header),...tags,
    pngChunk('IDAT',idat.subarray(0,3)),pngChunk('IDAT',idat.subarray(3)),pngChunk('IEND',[]),
  ])
}
const icc=profile=>pngChunk('iCCP',Buffer.concat([Buffer.from('RGB\0\0'),deflateSync(profile)]))
const p3=inflateSync(compressedP3)
const cicp=(gamut,trc=13)=>pngChunk('cICP',[gamut,trc,0,1])

test('PNG honors SDR cICP priority and actual ICC primaries and transfer curves',async()=>{
  for (const [tags,space] of [
    [[icc(srgb)],'srgb'],[[icc(p3)],'display-p3'],[[icc(p3),cicp(1)],'srgb'],
    [[cicp(12)],'display-p3'],[[pngChunk('sRGB',[0])],'srgb'],
  ]) {
    const photo=await decodePng16(png({tags}))
    assert.equal(photo.colorSpace,space)
    assert.equal(photo.assumed,false)
  }
  assert.equal((await decodePng16(png())).assumed,true)
  const bad=Buffer.from(srgb)
  bad.writeUInt16BE(65535,bad.readUInt32BE(bad.indexOf('rTRC')+4)+12+18)
  assert.equal(iccSpace(bad),false)
  const lut=Buffer.from(p3)
  lut.write('A2B0',lut.indexOf('desc'))
  for (const tags of [[icc(p3),cicp(12,16)],[cicp(9)],[icc(bad)],[icc(lut)],
    [pngChunk('gAMA',[0,1,134,160])],[icc(Buffer.alloc(524289))]]) {
    await assert.rejects(decodePng16(png({tags})))
  }
})

test('PNG handles all five byte filters, 16-bit grayscale transparency and EXIF rotation',async()=>{
  // Two gray samples per row, manually differenced. Filter 4 predicts
  // from the left or preceding row independently for each byte.
  const rows=Buffer.from([
    0,0,1,0,2,
    1,0,3,0,1,
    2,0,2,0,2,
    3,0,5,0,2,
    4,0,2,0,1,
  ])
  const key=pngChunk('tRNS',[0,7])
  const exif=pngChunk('eXIf',Buffer.from('49492a0008000000010012010300010000000600000000000000','hex'))
  const photo=await decodePng16(png({w:2,h:5,kind:0,rows,tags:[key,exif]}))
  assert.equal(photo.width,5)
  assert.equal(photo.height,2)
  const samples=[9,7,5,3,1,10,8,6,4,2]
  assert.deepEqual(photo.raw16,Uint16Array.from(samples.flatMap(n=>[n,n,n,n===7?0:65535])))
  const grayAlpha=await decodePng16(png({kind:4,rows:Buffer.from([0,1,2,3,4])}))
  assert.deepEqual([...grayAlpha.raw16],[258,258,258,772])
})

test('Adam7 reconstructs odd dimensions and narrow RGB passes retain both channel bytes',async()=>{
  const values=[0,4,2,1,3] // one 5×1 scanline in Adam7 pass order
  const rows=[]
  for (const x of values) {
    if (x!==3) rows.push(0)
    rows.push(x,5,x,6,x,7)
  }
  const photo=await decodePng16(png({w:5,adam7:true,kind:2,rows:Uint8Array.from(rows)}))
  assert.deepEqual([...photo.raw16],[0,1,2,3,4].flatMap(x=>[256*x+5,256*x+6,256*x+7,65535]))
})

test('PNG rejects corrupt chunks, overlong inflation, unknown filters, oversized frames and animations',async()=>{
  const damaged=png()
  damaged[20]^=1
  for (const bytes of [damaged,png().subarray(0,-1),png({rows:Buffer.alloc(8)}),png({rows:Buffer.alloc(250000)}),
    png({rows:Buffer.alloc(9,5)}),png({w:65535,h:65535}),png({tags:[pngChunk('acTL',[])]})]) {
    await assert.rejects(decodePng16(bytes))
  }
  assert.equal(await isRaster16(new Blob([png()])),true)
  assert.equal(await isRaster16(new Blob([Uint8Array.of(77,77,0,42)])),true)
  assert.equal(await isRaster16(new Blob([Uint8Array.of(255,216)])),false)
})

test('16-bit resizing averages light with straight alpha, and windowed uploads agree with the proxy',()=>{
  const photo={width:4,height:1,raster16:true,hasAlpha:true,raw16:Uint16Array.of(
    65535,65535,65535,65535, 0,0,0,65535, 65535,0,0,65535, 0,65535,65535,0,
  )}
  const proxy=rasterProxy(photo,2)
  assert.deepEqual([...proxy.raw16],[48192,48192,48192,65535,65535,0,0,32768])
  const tile=new Float32Array(4)
  resampleRaw(photo,2,1,1,0,1,1,tile)
  assert.deepEqual([...tile],[1,0,0,.5])
})

test('A same-space, full-size rewrap retains low bits, even under transparent pixels',async()=>{
  const raw16=Uint16Array.of(65535,65534,65533,0,3,2,1,4)
  for (const p3 of [false,true]) {
    const colorSpace=p3?'display-p3':'srgb',process=p3?'p3-16':'rgb16'
    const image={width:2,height:1,raw16,raster16:true,hasAlpha:true,p3,colorSpace,process}
    for (const type of ['image/png','image/tiff']) {
      const output=await exportImage(null,null,image,defaults(),{type,bitDepth:16,colorSpace})
      const decode=type==='image/png'?decodePng16:decodeTiff16
      const decoded=await decode(new Uint8Array(await output.arrayBuffer()))
      assert.deepEqual(decoded.raw16,raw16)
      assert.equal(decoded.colorSpace,colorSpace)
    }
  }
})

test('Adjustments, changed geometry and profiles cannot take the sample-copy shortcut',async()=>{
  const image={width:2,height:1,raw16:new Uint16Array(8),raster16:true,hasAlpha:true,
    p3:false,colorSpace:'srgb',process:'rgb16'}
  const options={type:'image/tiff',bitDepth:16}
  const gpu={getExtension(){throw Error('Rendering required')}}
  for (const edits of [{rotation:180},{flipX:true},{exposure:.01},{crop:{x:.1,y:0,w:.9,h:1}},
    {heals:[{}]},{points:[{}]},{masks:[{}]},{custom:true}]) {
    await assert.rejects(exportImage(gpu,null,image,edits,options),/Rendering required/)
  }
  await assert.rejects(exportImage(gpu,null,image,{sky:{}},options))
  await assert.rejects(exportImage(gpu,null,image,{},{...options,maxEdge:1}),/Rendering required/)
  await assert.rejects(exportImage(gpu,null,image,{},{...options,colorSpace:'display-p3'}),/Rendering required/)
  for (const changes of [{p3:true},{process:'p3-16'},{orientation:6},{raw16:new Uint16Array(4)}])
    await assert.rejects(exportImage(gpu,null,{...image,...changes},{},options),/Inconsistent/)
  await assert.rejects(exportImage(gpu,null,image,{},{...options,bitDepth:8}),/16-bit/)
  const controller=new AbortController()
  await assert.rejects(exportImage(gpu,null,image,{},{...options,signal:controller.signal,
    onProgress:()=>controller.abort()}),{name:'AbortError'})
})
