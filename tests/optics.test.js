import test from 'node:test'
import assert from 'node:assert/strict'
import {geometry} from '../render/geometry.js'
import {guide,frameToSensor,sensorToFrame,opticsBounds} from '../lib/optics.js'

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' differs from '+y)
const viewFor = (width,height,settings) => ({...geometry(width,height,settings),optics:settings.optics,heals:settings.heals})

test('Lens and perspective transforms keep pins on cropped, rotated and flipped subjects',()=>{
  for(const rotation of [0,90,180,270]) for(const flipX of [true,false]) for(const distortion of [-100,0,100]) {
    const view=viewFor(4000,3000,{rotation,flipX,straighten:11,crop:{x:.1,y:.28,w:.78,h:.52},
      optics:{vertical:83,horizontal:-17,distortion,redCA:-36,blueCA:89}})
    for(const [x,y] of [[0,0],[1,1],[.12,.31],[.49,.86],[.94,.15],[0,1],[1,0]]) {
      const point=frameToSensor(view,x,y)
      const [u,v]=sensorToFrame(view,...point)
      close(x,u);close(y,v)
      assert.ok(point.every(c=>c>=0&&c<=1))
    }
  }
})

test('Perspective guide makes the traced line parallel to its chosen axis',()=>{
  for(const axis of ['vertical','horizontal']) {
    const view=viewFor(3000,4000,{optics:{vertical:-6,horizontal:9,distortion:63}})
    const a=axis==='vertical'?[.27,.08]:[.08,.27], b=axis==='vertical'?[.33,.91]:[.91,.33]
    const correction=guide(view,axis,a,b)
    const result={...view,optics:{...view.optics,[axis]:correction}}
    const [p,q]=[a,b].map(point=>sensorToFrame(result,...frameToSensor(view,...point)))
    const i=axis==='vertical'?0:1
    close(p[i],q[i])
    assert.ok(Math.abs(correction)<100)
    assert.equal(guide(view,axis,a,a),null)
  }
})

test('Bounds include curved tile edges, CA and a distant source only where needed',()=>{
  const width=7200,height=4800
  const tile={x:2000,y:1800,w:1000,h:1600}
  const settings={optics:{vertical:35,horizontal:10,distortion:-80,redCA:100,blueCA:-100}}
  const view=viewFor(width,height,settings)
  const bounds=opticsBounds(view,tile,width,height,7)
  const inside=(box,x,y)=>x>=box.x && y>=box.y && x<=box.x+box.w && y<=box.y+box.h
  for(let dx=0;dx<=tile.w;dx+=10) for(let dy=0;dy<=tile.h;dy+=10) {
    const [u,v]=frameToSensor(view,(tile.x+dx)/width,(tile.y+dy)/height)
    for(const shift of [-.005,0,.005]) {
      const gain=shift*2*((u-.5)**2+(v-.5)**2)
      assert.ok(inside(bounds,(u+(u-.5)*gain)*width,(v+(v-.5)*gain)*height))
    }
  }
  const [x,y]=frameToSensor(view,.35,.5)
  const spot={x,y,sx:.93,sy:.1,radius:30,opacity:100,enabled:true}
  const expanded=opticsBounds({...view,heals:[spot]},tile,width,height,7)
  assert.ok(inside(expanded,.93*width,.1*height))
  assert.ok(!inside(bounds,.93*width,.1*height))
  assert.deepEqual(opticsBounds({...view,heals:[{...spot,enabled:false}]},tile,width,height,7),bounds)
})
