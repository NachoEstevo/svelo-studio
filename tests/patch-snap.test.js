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

test('Snap follows a cable over a gradual gradient and short crossings in either direction',()=>{
  for(const direction of [1,-1]){
    // Several short occlusions hide nearly half the wire. The endpoints
    // still describe the sloping background at the visible sections.
    const source=image((x,y)=>2*y+(y===50&&(x+35)%46<25?direction*30:0))
    const mark={...trace,path:direction>0?trace.path:[...trace.path].reverse()}
    const result=snapWire(mark,source)
    assert.ok(result)
    assert.ok(result.path.every(([,y])=>Math.abs(y*height-50.5)<.01))
  }
})

test('Snap preserves long gaps and transparency and rejects isolated patches of evidence',()=>{
  const isolated=image((x,y)=>y===50&&x>80&&x<220?0:100)
  assert.equal(snapWire(trace,isolated),undefined)
  for(const transparent of [true,false]){
    const source=image((x,y)=>y===50&&(transparent||Math.abs(x-160)>35)?0:100)
    if(transparent){
      for(let x=150;x<170;x++)source.data[4*(x+50*width)+3]=0
    }
    const {path}=snapWire(trace,source)
    assert.ok(path.some(([x,y])=>Math.abs(x-.5)<.13&&y===.525))
    assert.ok(path.some(([,y])=>Math.abs(y*height-50.5)<.01))
  }
})

test('An off-axis feature on a minority of sections cannot move a centered trace',()=>{
  const source=image((x,y)=>y===(x<110?50:52)?60:120)
  assert.equal(snapWire(trace,source),undefined)
})
