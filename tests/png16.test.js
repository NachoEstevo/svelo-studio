import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inflateSync,crc32} from 'node:zlib'
import {createPng16} from '../lib/png16.js'
import {tagOutput} from '../render/metadata.js'

async function decode(blob){
  const bytes=Buffer.from(await blob.arrayBuffer())
  assert.equal(bytes.readUInt8(24),16)
  assert.equal(bytes.readUInt8(25),6)
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  const chunks=[]
  for(let i=8;i<bytes.length;){
    const length=bytes.readUInt32BE(i)
    const type=bytes.toString('ascii',i+4,i+8)
    const data=bytes.subarray(i+8,i+8+length)
    assert.equal(crc32(bytes.subarray(i+4,i+8+length)),bytes.readUInt32BE(i+8+length))
    if(type==='IDAT') chunks.push(data)
    i+=12+length
  }
  const rows=inflateSync(Buffer.concat(chunks))
  const stride=8*width+1
  const pixels=[]
  for(let i=0;i<height;i++){
    const row=rows.subarray(i*stride,(i+1)*stride)
    assert.equal(row[0],1)
    for(let j=9;j<row.length;j++) row[j]+=row[j-8]
    for(let j=1;j<row.length;j+=2) pixels.push(row.readUInt16BE(j))
  }
  return pixels
}

test('16-bit PNG preserves low bits, alpha and scanline continuity between tiles',async()=>{
  const png=createPng16(3,3)
  const rgba=Uint16Array.from({length:36},(_,i)=>(i*3719+1025)&65535)
  for(let y=0;y<3;y+=2){
    const h=Math.min(2,3-y)
    for (const [x,w] of [[0,2],[2,1]]){
      const pixels=new Uint16Array(w*h*4)
      for(let r=0;r<h;r++){
        const at=((y+r)*3+x)*4
        pixels.set(rgba.subarray(at,at+w*4),r*w*4)
      }
      await png.write({x,y,w,h},pixels)
    }
  }
  const blob=await tagOutput(await png.finish(),300)
  assert.deepEqual(await decode(blob),Array.from(rgba))
})

test('16-bit PNG rounds float output once and refuses incomplete frames',async()=>{
  const png=createPng16(1,1)
  await assert.rejects(png.finish(),/Incomplete/)
  await assert.rejects(png.write({x:1,y:0,w:1,h:1},new Uint16Array(4)),/order/)
  await png.write({x:0,y:0,w:1,h:1},Float32Array.of(-1,.5,1.05,.25))
  assert.deepEqual(await decode(await png.finish()),[0,32768,65535,16384])
})


async function headers(blob) {
  const bytes=Buffer.from(await blob.arrayBuffer()), tags=new Map()
  for (let i=8;i<bytes.length;) {
    const length=bytes.readUInt32BE(i)
    const name=bytes.toString('ascii',i+4,i+8)
    if(name==='IDAT') break
    assert.equal(tags.has(name),false)
    tags.set(name,bytes.subarray(i+8,i+8+length))
    i+=length+12
  }
  return tags
}

test('Display P3 PNG preserves the exact ICC profile and encoded samples through density changes',async()=>{
  const png=createPng16(2,1,'display-p3')
  const pixels=Uint16Array.of(61037,803,37,65535,201,41230,56000,32001)
  await png.write({x:0,y:0,w:2,h:1},pixels)
  const blob=await png.finish()
  const initial=await headers(blob)
  assert.deepEqual([...initial.keys()],['IHDR','iCCP'])
  const iccp=initial.get('iCCP')
  const end=iccp.indexOf(0)
  assert.equal(iccp.toString('ascii',0,end),'Display P3')
  assert.equal(iccp[end+1],0)
  const profile=inflateSync(iccp.subarray(end+2))
  assert.equal(profile.length,480)
  assert.equal(createHash('sha256').update(profile).digest('hex'),
    'cb51de38e482ee974c0c76b9689e16aad04bad16e226fed2f30c842d15ff3a3d')
  assert.equal(await tagOutput(blob,0),blob)
  const tagged=await tagOutput(await tagOutput(blob,300),360)
  const final=await headers(tagged)
  assert.deepEqual([...final.keys()],['IHDR','pHYs','iCCP'])
  assert.equal(final.get('pHYs').readUInt32BE(0),14173)
  assert.equal(final.get('pHYs').readUInt32BE(4),14173)
  assert.equal(final.get('pHYs')[8],1)
  assert.deepEqual(final.get('iCCP'),iccp)
  assert.deepEqual(await decode(tagged),[...pixels])
})

test('Default PNG uses sRGB and gamma with no simultaneous ICC profile',async()=>{
  const png=createPng16(1,1)
  await png.write({x:0,y:0,w:1,h:1},Uint16Array.of(1,2,3,4))
  assert.deepEqual([...(await headers(await png.finish())).keys()],['IHDR','sRGB','gAMA'])
  assert.throws(()=>createPng16(1,1,'DCI-P3'),/color space/)
})
