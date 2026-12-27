import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,newEdits,record,styleFrom} from '../lib/settings.js'
import {packProject,readProject} from '../lib/project.js'
import {frameToSensor,opticsBounds,radiusScale,sensorToFrame} from '../lib/optics.js'
import {maxPatchPoints,movePatch,patchBounds,patchPins,patchWindow,simplifyPath,validPatch} from '../lib/patch.js'
import {geometry} from '../render/geometry.js'

const width=7200,height=4800
const point=(x,y)=>[x/width,y/height]
const repair=(points,mode='auto',r=10)=>({
  ...patchPins(points,width,height,r),mode,radius:r/radiusScale/height,enabled:true,feather:24,opacity:100,match:85,
})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' differs from '+b)

test('A straight wire takes one segment and a loop keeps its turns within a fixed budget',()=>{
  const line=Array.from({length:2400},(_,i)=>point(i,i*1.8))
  assert.deepEqual(simplifyPath(line,width,height,10),[line[0],line.at(-1)])
  const loop=[[.25,.25],[.75,.25],[.75,.75],[.25,.75],[.25,.25]]
  assert.deepEqual(repair(loop).path,loop)
  const dense=line.map(([x],i)=>[x,.5+.12*Math.sin(i*.38)])
  const path=simplifyPath(dense,width,height,.5)
  assert.equal(path.length,maxPatchPoints)
  assert.deepEqual(path[0],dense[0])
  assert.deepEqual(path.at(-1),dense.at(-1))
  for(let i=1;i<path.length;i++) assert.ok(path[i][0]>path[i-1][0])
})

test('Target follows arc length and the suggested source clears the wire near either image edge',()=>{
  const arc=repair([[.3,.1],[.3,.8],[.7,.8],[.7,.1]])
  near(arc.x,.5)
  near(arc.y,.8)
  near(arc.sx,.5)
  near(arc.sy-arc.y,26/height)
  for(const y of [.005,.02,.98,.995]) {
    const s=repair([[0,y],[1,y]])
    assert.ok(Math.abs(.5-s.sy)<Math.abs(.5-y))
    near(Math.abs(s.sy-y),26/height)
  }
  for(const x of [.01,.99]) {
    const s=repair([[x,.5]])
    near(Math.abs(s.sx-x),26/width)
    near(s.sy,s.y)
  }
})

test('Moving a patch translates its entire path rigidly and preserves a manual source',()=>{
  for(const mode of ['auto','heal','clone']) {
    const s=repair([[.15,.1],[.4,.4],[.8,.7]],mode)
    const old=structuredClone(s)
    const moved={...s,...movePatch(s,1,-1)}
    assert.deepEqual(patchBounds(moved.path),[.35,0,1,.6])
    for(const [i,[x,y]] of moved.path.entries()) {
      near(x-s.path[i][0],.2)
      near(y-s.path[i][1],-.1)
    }
    near(moved.sx,s.sx+(mode==='auto'?.2:0))
    near(moved.sy,s.sy-(mode==='auto'?.1:0))
    assert.deepEqual(old,s)
  }
})

test('Only the intersecting part of a long patch expands the source tile',()=>{
  const s=repair([[0,0],[1,1]],'auto',10)
  const bounds={left:.44,right:.56,top:.44,bottom:.56}
  const window=patchWindow(s,bounds,width,height,10)
  assert.ok(window.right-window.left<.15 && window.bottom-window.top<.15)
  const far={left:.1,right:.2,top:.8,bottom:.9}
  assert.equal(patchWindow(s,far,width,height,10),null)
  const max=patchWindow({...s,mode:'heal',sx:.88,sy:.22},bounds,width,height,10)
  assert.ok(max.right>=.94 && max.top<=.16)
  const dot=repair([[.4,.4]])
  assert.ok(patchWindow(dot,{...bounds,left:.401,top:.401},width,height,10))
  assert.equal(patchWindow(dot,bounds,width,height,10),null)
})

test('Tiled bounds retain the automatic neighborhood and displaced manual donor through optics and crop',()=>{
  const tile={x:850,y:1050,w:540,h:460}
  const inside=(box,x,y)=>x>=box.x && y>=box.y && x<=box.x+box.w && y<=box.y+box.h
  for(const rotation of [0,90,180,270])for(const flipX of [false,true])for(const mode of ['auto','heal','clone']){
    const view=geometry(width,height,{rotation,flipX,flipY:true,straighten:-7,crop:{x:.1,y:.2,w:.75,h:.62},
      optics:{distortion:-18,vertical:20,horizontal:-30,redCA:38,blueCA:-53}})
    const targets=[0,.5,1].map(t=>[(tile.x+t*tile.w)/view.width,(tile.y+t*tile.h)/view.height])
    const path=targets.map(p=>frameToSensor(view,...p))
    const s=repair(path,mode,19)
    s.sx=s.x+(s.x<.5?.23:-.23)
    s.sy=s.y+(s.y<.5?.23:-.23)
    const rect=opticsBounds({...view,heals:[s]},tile,width,height,8)
    for(const [i,p] of path.entries()) {
      const frame=sensorToFrame(view,...p)
      near(frame[0],targets[i][0])
      near(frame[1],targets[i][1])
      const dx=mode==='auto'?0:s.sx-s.x,dy=mode==='auto'?0:s.sy-s.y
      const pad=19*(mode==='auto'?4:mode==='heal'?2:1)
      for(const sign of [-1,1])assert.ok(inside(rect,(p[0]+dx)*width+sign*pad,(p[1]+dy)*height-sign*pad))
    }
    const disabled=opticsBounds({...view,heals:[{...s,enabled:false}]},tile,width,height,8)
    assert.deepEqual(disabled,opticsBounds(view,tile,width,height,8))
  }
})

test('Projects keep patch history distinct from spot repairs and synchronized color styles',async()=>{
  const item={id:'photo',name:'Bridge.jpg',width,height,rating:3,data:newEdits('photo')}
  const file=new File(['photo bytes'],item.name,{type:'image/jpeg'})
  const patch=repair([[.1,.3],[.35,.45],[.9,.3]])
  const {path,mode,...spot}=patch
  const s={...defaults(),heals:[spot,patch]}
  record(item.data,s,'Add patch')
  patch.mode='clone'
  record(item.data,s,'Patch · Clone')
  item.data.cursor=1
  assert.equal(styleFrom(s).heals,undefined)
  for(const sidecar of [true,false]) {
    const project=await readProject(await packProject(item,file,sidecar))
    assert.deepEqual(project.data,item.data)
    assert.equal(project.data.history[1].settings.heals[1].mode,'auto')
    assert.equal(project.data.history[2].settings.heals[1].mode,'clone')
  }
  for(const bad of [{path:null},{path:[]},{path:[[-.1,.8]]},{path:[[.3,.7,1]]},{path:[[NaN,.2]]},
    {path:Array(maxPatchPoints+1).fill([.5,.5])},{mode:'other'},{mode:undefined},{path:undefined},{radius:0}]) {
    const invalid={...patch,...bad}
    assert.equal(validPatch(invalid),false)
    item.data.history[1].settings.heals[1]=invalid
    await assert.rejects(packProject(item,file),/settings/)
  }
})
