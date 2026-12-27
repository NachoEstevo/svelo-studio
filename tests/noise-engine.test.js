import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'

const engine = await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))

function frame(pixel,width=293,height=279) {
  const raw16 = new Uint16Array(width*height*4)
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const rgb = pixel(x,y)
    const i = (y*width+x)*4
    for (let c=0; c<3; c++) raw16[i+c] = Math.round(rgb[c]*65535)
    raw16[i+3] = 65535
  }
  return {width,height,raw16,scene:{clipLevels:[.75,.5,1]}}
}

function gaussian() {
  let seed = 127
  const uniform = () => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  return () => Math.sqrt(-2*Math.log(1-uniform()))*Math.cos(2*Math.PI*uniform())
}

function near(actual,expected) {
  assert.ok(Math.abs(actual-expected) <= expected*.1+1/65535,actual+' vs '+expected)
}

test('Raw noise separates achromatic and constant-luma fluctuations',()=>{
  const random = gaussian()
  for (const strength of [.001,.007,.025]) {
    const gray = engine.rawNoise(frame(()=>{
      const y = .2+strength*random()
      return [y,y,y]
    }))
    assert.equal(gray.confidence,1)
    near(gray.luma,strength)
    assert.equal(gray.chroma,0)
    const color = engine.rawNoise(frame(()=>{
      const d = strength*random()
      return [.2+d,.2,.2-d]
    }))
    assert.equal(color.confidence,1)
    near(color.chroma,strength)
    near(color.luma,0)
  }
})

test('Independent RGB noise gives the expected camera luma and color RMS',()=>{
  const random = gaussian()
  const source = frame(()=>[.2+.01*random(),.28+.01*random(),.32+.01*random()])
  const measured = engine.rawNoise(source)
  // Y=(R+2G+B)/4 and R−Y=(3R−2G−B)/4 for independent equal variances.
  near(measured.luma,.01*Math.sqrt(6)/4)
  near(measured.chroma,.01*Math.sqrt(14)/4)
  assert.deepEqual(measured,engine.rawNoise({...source,naturalWidth:source.width,naturalHeight:source.height,width:10,height:9}))
})

test('Native patch selection excludes hard edges, aliased fabric and channel clipping',()=>{
  const random = gaussian()
  const measured = engine.rawNoise(frame((x,y)=>{
    if (x<100) return (x+y)%2?[.1,.1,.1]:[.3,.3,.3]
    if (x>214) return [.5,.5,.25]
    const shade = x<150?.15:.35
    const v = shade+.004*random()
    return [v,v,v]
  }))
  near(measured.luma,.004)
  near(measured.chroma,0)
  assert.equal(measured.confidence,1)
  const flat = engine.rawNoise(frame(()=>[.2,.2,.2]))
  assert.deepEqual(flat,{luma:0,chroma:0,confidence:1})
})

test('Each band needs enough independent evidence, even on flat synthetic regions',()=>{
  const random = gaussian()
  const isolated = frame(x=>{
    const v = x<32 ? .3+.01*random() : .3
    return [v,v,v]
  })
  assert.equal(engine.rawNoise(isolated).luma,0)
  const split = frame(x=>{
    const v = .008*random()
    return x<144 ? [.2+v,.2+v,.2+v] : [.2+v,.2,.2-v]
  },288,192)
  const {luma,chroma} = engine.rawNoise(split)
  near(luma,.008)
  near(chroma,.008)
})

test('Clipped, tiny and malformed frames do not manufacture measurements',()=>{
  for (const source of [
    frame(()=>[0,0,0]),frame(()=>[.2,.5,.3]),frame(()=>[.2,.2,.2],512,7),
    frame((x,y)=>(x+y)%2?[.1,.1,.1]:[.3,.3,.3]),
    frame((x,y)=>(x+y)%2?[.3,.2,.1]:[.1,.2,.3]),
    frame((x,y)=>{
      const v = .2+.01*Math.sin(Math.PI*(x+y*.5)/3)
      return [v,v,v]
    }),
  ]) assert.deepEqual(engine.rawNoise(source),{luma:0,chroma:0,confidence:0})
  const source = frame(()=>[.2,.2,.2],8,8)
  assert.equal(engine.rawNoise(source).confidence,1/128)
  assert.throws(()=>engine.rawNoise({...source,height:5}),/camera frame/)
  assert.throws(()=>engine.rawNoise({...source,raw16:new Uint8Array(source.raw16)}),/camera frame/)
})

test('Coarse noise tracks the RMS remaining after averaging white or correlated grain',()=>{
  // A unit-RMS square moving average followed by a 3×3 box produces
  // separable counts. For span 4 the one-dimensional counts are
  // [1,2,3,3,2,1], with squared sum 28. The 2-D RMS is 28/(4*9).
  for (const [span,energy] of [[1,3],[2,10],[3,19],[4,28]]) {
    const random = gaussian()
    const stride = 384+span
    const field = Float64Array.from({length:stride*stride},random)
    const source = frame((x,y)=>{
      let sum = 0
      for (let j=0;j<span;j++) for (let k=0;k<span;k++) sum += field[(y+j)*stride+x+k]
      const v = .01*sum/span
      return x<192 ? [.2+v,.2+v,.2+v] : [.2+v,.2,.2-v]
    },384,384)
    const fine = engine.rawNoise(source)
    const coarse = engine.rawNoiseScales(source)
    assert.equal(coarse.confidence,1)
    near(coarse.luma,.01*energy/(9*span))
    near(coarse.chroma,.01*energy/(9*span))
    if (span===4) assert.ok(coarse.luma>fine.luma && coarse.chroma>fine.chroma)
    assert.deepEqual(fine,engine.rawNoise(source))
    assert.deepEqual(coarse,engine.rawNoiseScales({...source,naturalWidth:384,naturalHeight:384,width:128,height:128}))
  }
})

test('Coarse noise rejects clipping, small inputs, edges and repeating fabric in either band',()=>{
  const none = {luma:0,chroma:0,confidence:0}
  for (const signal of [
    (x,y)=>.02*Math.sin(Math.PI*(x+y*.5)/3),
    (x,y)=>.02*Math.sin(x*Math.PI/5)*Math.sin(y*Math.PI/5),
    (x,y)=>(x+y)%2?.1:-.1,
    x=>x%24<12?.01:-.01,
  ]) {
    for (const color of [false,true]) {
      const source = frame((x,y)=>{
        const v = signal(x,y)
        return color ? [.2+v,.2,.2-v] : [.2+v,.2+v,.2+v]
      },96,96)
      assert.deepEqual(engine.rawNoiseScales(source),none)
    }
  }
  const clipped = frame((x,y)=>x%24===23&&y%24===23?[.25,.5,.2]:[.2,.2,.2],96,96)
  assert.deepEqual(engine.rawNoiseScales(clipped),none)
  assert.deepEqual(engine.rawNoiseScales(frame(()=>[.2,.2,.2],23,256)),none)
  assert.deepEqual(engine.rawNoiseScales(frame(()=>[.2,.2,.2],24,24)),{...none,confidence:1/128})
  assert.throws(()=>engine.rawNoiseScales({...clipped,height:24}),/camera frame/)
})
