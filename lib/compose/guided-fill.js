// The generator estimates missing structure. Continue real edges and grain
// at camera resolution by matching patches to the prediction AND its intact
// border. Adjacent patches may share an offset, never sample a prior repair.
import {cells,donors} from './texture-fill.js'
import {continueEdges} from './structure.js'

export function guideTexture(rgba,mask,box,count,engine,scene) {
  const {width:w,height:h}=box
  // One proposal per request. Detail draws from smaller patches, Soft
  // preserves more of the low-frequency prediction on broad surfaces.
  const detail=scene.variation==='detail',soft=scene.variation==='soft'
  const spacing=Math.max(6,Math.round(Math.sqrt(count)/10),Math.ceil(Math.max(box.w,box.h)/36))
  const size=detail?Math.max(5,Math.round(.84*spacing)):soft?Math.ceil(1.24*spacing):spacing
  const r=Math.ceil(.92*size)
  const candidates=donors(w,h,mask,r,box)
  const unit=rgba.BYTES_PER_ELEMENT===1?1:257
  const confidence=continueEdges(rgba,mask,box,unit)
  const {matchAt,blend,finish}=engine.patches(rgba,mask,r,candidates,scene,box,size,confidence)
  const grid=new Map()
  // A thin crop may have no room for a whole donor square. Its intact
  // borders still constrain the network output and any visible lines.
  const todo=candidates.pool.length?cells(w,mask,box,size):[]
  for(const {x,y} of todo){
    const p=y*w+x,hints=new Set()
    for(const delta of [-1,1,-w,w]){
      const offset=grid.get(p+size*delta)
      if(offset!==undefined)hints.add(offset)
    }
    const {shift}=matchAt(p,hints)
    if(shift===undefined)continue
    grid.set(p,shift)
    // Even a good color match may belong to another object. Favor the
    // predicted shape over donor color if the material class differs.
    const target=scene.row[y]+scene.col[x]
    const qy=Math.floor((p+shift)/w)
    const donor=scene.labels[scene.row[qy]+scene.col[p+shift-qy*w]]
    const mismatch=donor===4?0:1-1/scene.affinity[4*target+donor]
    const structured=scene.prob[4*target+1]+scene.prob[4*target+2]
    const protect=.18*mismatch+.21*structured
    blend(p,soft?.35+.65*protect:detail?.7*protect:protect)
  }
  finish(engine.geometry)
}
