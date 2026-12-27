import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateSync,inflateSync} from 'node:zlib'
import {compressedP3} from '../assets/profiles/p3.js'
import {srgb} from '../assets/profiles/srgb.js'
import {createPng16,pngChunk} from '../lib/png16.js'
import {hasP3Profile} from '../lib/p3-input.js'

const p3=inflateSync(compressedP3)
const png=(...chunks)=>new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),...chunks,pngChunk('IEND',[])])
const iccp=bytes=>pngChunk('iCCP',Buffer.concat([Buffer.from('Display P3\0\0'),deflateSync(bytes)]))

function webp(bytes){
  const header=Buffer.from('RIFF....WEBPVP8X....          ICCP....')
  header.writeUInt32LE(header.length-8+bytes.length,4)
  header.writeUInt32LE(10,16)
  header.writeUInt32LE(bytes.length,34)
  return new Blob([header,bytes])
}

function jpegPart(data,index,count){
  const header=Buffer.from('\xff\xe2..ICC_PROFILE\0..','latin1')
  header.writeUInt16BE(data.length+16,2)
  header[16]=index
  header[17]=count
  return Buffer.concat([header,data])
}

test('A tagged 16-bit export is recognized without relying on file extension',async()=>{
  for(const color of ['display-p3','srgb']){
    const image=createPng16(3,2,color)
    await image.write({x:0,y:0,w:3,h:2},new Uint16Array(24))
    assert.equal(await hasP3Profile(await image.finish()),color==='display-p3')
  }
})

test('PNG respects cICP priority, the SDR transfer and metadata checksums',async()=>{
  const tag=trc=>pngChunk('cICP',Uint8Array.of(12,trc,0,1))
  assert.equal(await hasP3Profile(png(tag(13))),true)
  assert.equal(await hasP3Profile(png(iccp(p3),tag(16))),false)
  assert.equal(await hasP3Profile(png(iccp(srgb))),false)
  const corrupt=tag(13)
  corrupt[8]^=1
  assert.equal(await hasP3Profile(png(corrupt)),false)
})

test('Split JPEG ICC profiles accept arbitrary segment order, reject duplicate or missing pieces',async()=>{
  const first=jpegPart(p3.subarray(0,100),1,2)
  const last=jpegPart(p3.subarray(100),2,2)
  const jpeg=(...parts)=>new Blob([Uint8Array.of(255,216),...parts,Uint8Array.of(255,217)])
  assert.equal(await hasP3Profile(jpeg(last,first)),true)
  assert.equal(await hasP3Profile(jpeg(first)),false)
  assert.equal(await hasP3Profile(jpeg(first,first,last)),false)
  const exif=Buffer.alloc(24000)
  exif.writeUInt16BE(0xffe1)
  exif.writeUInt16BE(exif.length-2,2)
  assert.equal(await hasP3Profile(jpeg(exif,first,last)),true)
})

test('WebP ICC recognition verifies the matrix and curves even if the name still says P3',async()=>{
  assert.equal(await hasP3Profile(webp(p3)),true)
  assert.equal(await hasP3Profile(webp(srgb)),false)
  for(const tag of ['rXYZ','bTRC']){
    const changed=Buffer.from(p3)
    const offset=changed.readUInt32BE(changed.indexOf(tag)+4)
    changed.writeInt32BE(0,offset+(tag==='rXYZ'?8:12))
    assert.equal(await hasP3Profile(webp(changed)),false)
  }
})

test('Oversized or damaged profiles fail closed and ordinary photos only read a prefix',async()=>{
  assert.equal(await hasP3Profile(png(iccp(Buffer.concat([p3,Buffer.alloc(600000)])))),false)
  assert.equal(await hasP3Profile(new Blob([Uint8Array.of(255,216,255,226,255,255)])),false)
  const file=new Blob([webp(p3),Buffer.alloc(1024*1024)])
  let read=0
  assert.equal(await hasP3Profile({size:file.size,slice(a,b){read+=b-a;return file.slice(a,b)}}),true)
  assert.equal(read,16384)
})
