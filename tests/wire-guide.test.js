import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createEngine} from '../engine/index.js'
import {fitWireStroke,snapWire} from '../lib/wire-snap.js'
import {wireRegion} from '../lib/wire-guide.js'
import {validPatch} from '../lib/patch.js'

const file=await readFile(new URL('../engine/color.wasm',import.meta.url))
const engine=await createEngine(file)
const width=704,height=320
const mark={path:[[64.5/width,99.5/height],[640.5/width,99.5/height]],mode:'auto',radius:4000/height}
const position=x=>102+4*15*(x-64)/576*(1-(x-64)/576)
function photo(pixel){
  const data=new Uint8ClampedArray(4*width*height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const value=pixel(x,y)
    const k=4*(x+y*width)
    data.fill(value,k,k+3)
    data[k+3]=value===null?0:255
  }
  return {width,height,data}
}
function cable(x,y){
  const bank=x>348&&x<403?40+(31*x+97*y)%182:193
  return bank+(30-bank)*Math.max(0,1-Math.abs(position(x)-y))
}

test('the preset fits a bowed wire across texture, in both directions and bit depths',()=>{
  const image=photo(cable)
  assert.equal(wireRegion(image,mark),image)
  const raw={width,height,raw16:Uint16Array.from(image.data,v=>257*v)}
  for(const source of [image,raw,photo((x,y)=>255-cable(x,y))]){
    for(const path of [mark.path,[...mark.path].reverse()]){
      const fit=snapWire({...mark,path},source,engine)
      assert.ok(fit&&fit.path.length>2)
      assert.ok(validPatch({...mark,...fit}))
      assert.ok(fit.radius<mark.radius)
      assert.ok(fit.path.every(([x,y])=>Math.abs(y*height-.5-position(x*width-.5))<.45))
    }
  }
  assert.equal(mark.path.length,2)
  assert.equal(snapWire(mark,image)?.radius,undefined)
  assert.equal(snapWire(mark,{...image,rawPreview:true},engine),undefined)
})

test('the preset leaves a centered line in place and keeps its measured width inside the brush',()=>{
  const source=photo((x,y)=>y===99?15:181)
  const fit=snapWire(mark,source,engine)
  assert.ok(fit.radius>0&&fit.radius<mark.radius)
  assert.equal(fit.path.length,2)
  assert.ok(fit.path.every(([,y])=>Math.abs(y*height-99.5)<.0001))
})

test('a second preset stroke resolves the faint strand of a touching pair',()=>{
  const weight=d=>Math.max(0,1-Math.abs(d))
  const pair=(x,y)=>193-163*weight(position(x)-y)-58*weight(position(x)+2.5-y)
  const source=photo(pair)
  const first={...mark,enabled:true,opacity:100,wireDetail:true}
  const pathAt=dy=>mark.path.map(([x,y])=>[x,y+(3+dy)/height])
  first.path=pathAt(0)
  fitWireStroke(first,source,true,engine)
  const before=structuredClone(first)
  const raw={width,height,raw16:Uint16Array.from(source.data,v=>257*v)}
  for(const image of [source,raw,photo((x,y)=>255-pair(x,y))]){
    for(const path of [pathAt(2.5),pathAt(2.5).reverse()]){
      const second={...mark,path,enabled:true,opacity:100,wireDetail:true}
      fitWireStroke(second,image,true,engine,[first])
      assert.ok(validPatch(second))
      assert.ok(second.path.every(([x,y])=>Math.abs(y*height-.5-position(x*width-.5)-2.5)<.35))
      assert.ok(second.radius<=mark.radius&&second.radius>first.radius)
      assert.ok(!('paired' in second)&&!('wireSignal' in second))
      assert.deepEqual(first,before)
      const request={...mark,path}
      const ordinary=snapWire(request,image,engine)
      assert.notDeepEqual(second.path,ordinary.path)
      for(const other of [{opacity:0},{enabled:false},{mode:'clone'},{wireDetail:false},
        {path:[[.5,0],[.5,1]]}]) {
        assert.deepEqual(snapWire(request,image,engine,[{...first,...other}]),ordinary)
      }
      assert.deepEqual(snapWire(request,image,engine,[first,second]),ordinary)
    }
  }
})

test('local crossings and a partial companion cannot trigger the paired repair',()=>{
  for(const source of [photo(cable),photo((x,y)=>{
    const v=position(x)-y,dist=x>215&&x<473?Math.abs(v+2.5):2
    return 193-163*Math.max(0,1-Math.abs(v))-58*Math.max(0,1-dist)
  })]){
    const prior={...mark,...snapWire(mark,source,engine),enabled:true,opacity:100,wireDetail:true}
    const request={...mark,path:mark.path.map(([x,y])=>[x,y+5.5/height])}
    assert.deepEqual(snapWire(request,source,engine,[prior]),snapWire(request,source,engine))
  }
})

test('a step edge, two equally close wires and an isolated fragment cannot pull a line onto an arc',()=>{
  for(const source of [
    photo((x,y)=>y>position(x)?80:180),
    photo((x,y)=>y===97||y===101?40:180),
    photo((x,y)=>x>206&&x<411?cable(x,y):193),
    photo((x,y)=>x>310&&x<368?null:cable(x,y)),
  ])assert.equal(snapWire(mark,source,engine)?.radius,undefined)
})

test('the guide rejects invalid strips, short workspaces and unsupported brush sizes',async()=>{
  const {instance}=await WebAssembly.instantiate(file)
  const wasm=instance.exports
  wasm.__wasm_call_ctors?.()
  const n=96*65,p=wasm.blood_alloc(20*n+16,16)>>>0
  const call=(stride,radius,slots=4*n,len=4)=>wasm.wire_guide(p,n,stride,radius,p+4*n,slots,p+20*n,len)
  for(const params of [[0,4],[66,4],[65,0],[65,9],[65,4,4*n-1],[65,4,4*n,3]])assert.equal(call(...params),-1)
  assert.equal(engine.wireGuide(new Float32Array(n+1),65,4),undefined)
})
