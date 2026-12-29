import test from 'node:test'
import assert from 'node:assert/strict'
import {snapWire} from '../lib/wire-snap.js'
import {validPatch} from '../lib/patch.js'

const width=320,height=100
const trace={path:[[.06,.525],[.94,.525]],mode:'auto',radius:30}
function image(level){
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=level(x,y)
    data.set([v,v,v,255],(x+y*width)*4)
  }
  return {width,height,data}
}

test('Snap centers light and dark cables in sensor space and preserves manual input',()=>{
  for(const direction of [1,-1]){
    const source=image((x,y)=>100+x/8+(y===50?direction*40:0))
    const mark={...trace,path:direction>0?trace.path:[...trace.path].reverse()}
    const adjusted=snapWire(mark,source)
    assert.ok(validPatch({...mark,...adjusted}))
    assert.ok(adjusted.path.every(([x,y])=>Math.abs(y*height-50.5)<.01))
    assert.deepEqual(adjusted,snapWire(mark,{width,height,raw16:Uint16Array.from(source.data,v=>v*257)}))
    assert.equal(mark.path[0][1],.525)
  }
})

test('Snap ignores edges, sparse evidence, competing lines, transparency and weak contrast',()=>{
  const transparent=image((x,y)=>y===50?0:100)
  for(let i=3;i<transparent.data.length;i+=4)transparent.data[i]=0
  for(const source of [
    image((x,y)=>y<50?40:200), image((x,y)=>y), image((x,y)=>y===50&&x<100?0:100),
    image((x,y)=>y===50||y===54?0:100), image((x,y)=>y===50?95:100),transparent,
  ])assert.equal(snapWire(trace,source),undefined)
})

test('Snap skips short strokes, large brushes, manual sources and unfinished previews',()=>{
  const source=image((x,y)=>y===50?0:100)
  for(const change of [{path:[[.5,.525]]},{path:[[.5,.525],[.55,.525]]},
    {radius:90},{mode:'clone'},{mode:'heal'}]){
    assert.equal(snapWire({...trace,...change},source),undefined)
  }
  assert.equal(snapWire(trace,{...source,rawPreview:true}),undefined)
  assert.equal(snapWire(trace,null),undefined)
  const centered={...trace,path:[[.06,.51],[.94,.51]]}
  assert.equal(snapWire(centered,source),undefined)
})
