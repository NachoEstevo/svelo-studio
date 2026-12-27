import test from 'node:test'
import assert from 'node:assert/strict'
import {inflateSync,deflateSync} from 'node:zlib'
import {createTiff16} from '../lib/tiff16.js'
import {decodeTiff16} from '../lib/tiff-input.js'
import {tiffRows} from '../lib/tiff-compression.js'
import {srgb} from '../assets/profiles/srgb.js'
import {compressedP3} from '../assets/profiles/p3.js'
import {readExif} from '../lib/exif.js'
import {exportNames} from '../lib/project-batch.js'

async function encode(data,w,h,space='srgb',options={}) {
  const writer=createTiff16(w,h,space,options)
  writer.write({x:0,y:0,w,h},data)
  return Buffer.from(await (await writer.finish()).arrayBuffer())
}

function fields(data) {
  assert.equal(data.toString('ascii',0,2),'II')
  const start=data.readUInt32LE(4), count=data.readUInt16LE(start)
  const tags=new Map()
  let previous=0
  for (let i=0;i<count;i++) {
    const p=start+2+i*12, tag=data.readUInt16LE(p)
    assert.ok(tag>previous)
    previous=tag
    const type=data.readUInt16LE(p+2)
    const size=data.readUInt32LE(p+4)*({2:1,3:2,4:4,5:8,7:1})[type]
    const offset=size>4?data.readUInt32LE(p+8):p+8
    assert.equal(offset%2,0)
    assert.ok(offset+size<=data.length)
    tags.set(tag,{p,offset,size,type})
  }
  return tags
}

test('TIFF joins tiles across GPU bands, embeds the unchanged ICC, stores straight alpha and print density',async()=>{
  for (const space of ['srgb','display-p3']) {
    const w=911,h=227
    const samples=Uint16Array.from({length:w*h*4},(_,i)=>i*2309+27)
    const writer=createTiff16(w,h,space,{alpha:true,ppi:360})
    for (let y=0;y<h;y+=128) for (let x=0;x<w;x+=768) {
      const tile={x,y,w:Math.min(w-x,768),h:Math.min(h-y,128)}
      const data=new Uint16Array(tile.w*tile.h*4)
      for (let i=0;i<tile.h;i++) {
        const start=((y+i)*w+x)*4
        data.set(samples.subarray(start,start+tile.w*4),i*tile.w*4)
      }
      writer.write(tile,data)
    }
    const blob=await writer.finish()
    assert.equal(blob.type,'image/tiff')
    const bytes=Buffer.from(await blob.arrayBuffer()), tags=fields(bytes)
    assert.equal(bytes.readUInt16LE(tags.get(338).offset),2)
    assert.equal(bytes.readUInt16LE(tags.get(296).offset),2)
    for (const id of [282,283]) {
      const {offset}=tags.get(id)
      assert.equal(bytes.readUInt32LE(offset)/bytes.readUInt32LE(offset+4),360)
    }
    const {offset,size,type}=tags.get(34675)
    assert.equal(type,7)
    assert.deepEqual(bytes.subarray(offset,offset+size),space==='srgb'?Buffer.from(srgb):inflateSync(compressedP3))
    assert.equal(tags.get(273).size,8)
    const first=bytes.readUInt32LE(tags.get(273).offset)
    assert.equal(bytes.length-first,w*h*8)
    for (let i=0;i<samples.length;i++) assert.equal(bytes.readUInt16LE(first+i*2),samples[i])
    const result=await decodeTiff16(bytes)
    assert.equal(result.colorSpace,space)
    assert.equal(result.hasAlpha,true)
    assert.deepEqual(result.raw16,samples)
  }
})

test('RGB TIFF quantizes float output once and validates ordering, size, color space and alpha',async()=>{
  const bytes=await encode(Float32Array.of(-1,.5,1.02,1),1,1)
  assert.equal(fields(bytes).has(338),false)
  assert.deepEqual((await decodeTiff16(bytes)).raw16,Uint16Array.of(0,32768,65535,65535))
  const tile={x:0,y:0,w:1,h:1}, writer=createTiff16(1,1)
  assert.throws(()=>writer.write(tile,new Uint16Array(4)),/alpha|RGBA/)
  assert.throws(()=>writer.write({...tile,x:1},new Uint16Array(4)),/order/)
  assert.throws(()=>writer.write(tile,Float32Array.of(NaN,0,0,1)),/floating/)
  await assert.rejects(writer.finish(),/Incomplete/)
  writer.abort()
  assert.throws(()=>writer.write(tile,new Uint16Array(4)),/order/)
  assert.throws(()=>createTiff16(65535,65535),/dimensions/)
  assert.throws(()=>createTiff16(1,1,'DCI-P3'),/color space/)
  assert.throws(()=>createTiff16(1,1,'srgb',{ppi:NaN}),/resolution/)
  assert.deepEqual(exportNames([{name:'A.tif'},{name:'A.png'}],'{name}','tiff16'),['A.tiff','A (2).tiff'])
})

test('TIFF rejects non-integer data, associated alpha, bad offsets, unsupported profiles and incomplete files',async()=>{
  const original=await encode(Uint16Array.of(1,2,3,4),1,1,'srgb',{alpha:true})
  const tags=fields(original)
  for (const [id,value] of [[338,1],[339,3],[258,8],[259,7],[274,9],[262,5],[277,5],[284,9]]) {
    const bytes=Buffer.from(original)
    bytes.writeUInt16LE(value,tags.get(id).offset)
    await assert.rejects(decodeTiff16(bytes))
  }
  for (const id of [273,279,256,257]) {
    const bytes=Buffer.from(original)
    bytes.writeUInt32LE(0xffffffff,tags.get(id).offset)
    await assert.rejects(decodeTiff16(bytes))
  }
  const unsupported=Buffer.from(original)
  unsupported.fill(0,tags.get(34675).offset,tags.get(34675).offset+132)
  await assert.rejects(decodeTiff16(unsupported),/profile/)
  const truncated=original.subarray(0,-1)
  await assert.rejects(decodeTiff16(truncated),/TIFF/)
})

test('Orientation tags are baked once and metadata uses the TIFF directory',async()=>{
  const source=Uint16Array.from({length:24},(_,i)=>i%4===3?65535:(i>>2)+1)
  const data=await encode(source,3,2)
  const tags=fields(data)
  const ids=['123456','321654','654321','456123','142536','415263','635241','362514']
  for (let i=0;i<8;i++) {
    data.writeUInt16LE(i+1,tags.get(274).offset)
    const {width,height,raw16}=await decodeTiff16(data)
    assert.deepEqual([width,height],i<4?[3,2]:[2,3])
    assert.equal(raw16.filter((_,n)=>n%4===0).join(''),ids[i])
  }
  data.writeUInt16LE(315,tags.get(305).p) // Relabel Software as Artist.
  const info=await readExif(new Blob([data]))
  assert.equal(info.author,'Svelo')
})

test('TIFF Deflate, PackBits and MSB LZW respect row and strip limits',async()=>{
  const expected=Uint8Array.of(65,66,65,66,65,66,65,66)
  const packbits=Uint8Array.of(3,65,66,65,66,128,3,65,66,65,66)
  // CLEAR, A, B, AB, ABA (special next-code case), B, EOI.
  const codes=[256,65,66,258,260,66,257]
  const bits=codes.map(n=>n.toString(2).padStart(9,'0')).join('').padEnd(64,'0')
  const lzw=Uint8Array.from(bits.match(/.{8}/g),x=>parseInt(x,2))
  for (const [compression,bytes] of [[8,deflateSync(expected)],[32773,packbits],[5,lzw]]) {
    const result=[]
    await tiffRows(compression,bytes,4,2,row=>result.push(...row))
    assert.deepEqual(result,[...expected])
    await assert.rejects(tiffRows(compression,bytes,4,1,()=>{}))
    await assert.rejects(tiffRows(compression,bytes.subarray(0,-1),4,2,()=>{}))
  }
  const repeated=[]
  await tiffRows(32773,Uint8Array.of(253,99),4,1,row=>repeated.push(...row))
  assert.deepEqual(repeated,[99,99,99,99])
})

test('Independent big-endian TIFF uses separate planes, padded tiles and horizontal prediction',async()=>{
  // tifffile.imwrite on uint16 arange(36).reshape(3,4,3)*1877, moved to
  // planar RGB, big-endian with 16×16 LZW tiles and predictor 2.
  const bytes=Buffer.from([
    'TU0AKgAAAAgADwEAAAQAAAABAAAABAEBAAQAAAABAAAAAwECAAMAAAADAAAAwgEDAAMAAAABAAUAAAEGAAMAAAABAAIAAAEV',
    'AAMAAAABAAMAAAEaAAUAAAABAAAAyAEbAAUAAAABAAAA0AEcAAMAAAABAAIAAAEoAAMAAAABAAEAAAE9AAMAAAABAAIAAAFC',
    'AAQAAAABAAAAEAFDAAQAAAABAAAAEAFEAAQAAAADAAAA2AFFAAMAAAADAAAA5AAAAAAAEAAQABAAAAABAAAAAQAAAAEAAAAB',
    'AAAA8AAAAS4AAAFuAD4AQABAAAAAAAAAgAAAAVf8Egi+AcChULhkNgRXfkGgr/MwHh0XhyvfESggOBcYkEhkUjkklk0nlEpl',
    'Urlktl0vmExmUzmkYgKAAcqhV/wSCLZXACFQuGQ2HAAvlGDQV/l5ZQ+MQ9bk2JwQDLaMyGRSOSSWTSeUSmVSuWS2XS+YTGZT',
    'OaTWMwEAgAOVQVf8EgivLIAhULhkNhwAMymg0Ff5XLsPjEPXyiicEf5hjMhkUjkklk0nlEplUrlktl0vmExmUzmk1jMBAA==',
  ].join(''),'base64')
  const decoded=await decodeTiff16(bytes)
  assert.deepEqual([decoded.width,decoded.height,decoded.assumed],[4,3,true])
  assert.deepEqual(decoded.raw16.filter((_,i)=>i%4<3),Uint16Array.from({length:36},(_,i)=>i*1877))
})
