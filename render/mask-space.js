import {frameToSensor,sensorToFrame} from '../lib/optics.js'
import {orientedRatio} from '../lib/geo.js'
import {geometry} from './geometry.js'

// The rasterizer already rotates and mirrors the mask along with the photo.
// Map only the remaining warp, using the same optics as the photographed pixels.
export function maskView(ratio,settings) {
  const {straighten,optics}=settings
  if(!straighten&&(!optics||!Object.values(optics).some(Boolean)))return null
  return geometry(ratio,1,{straighten,optics},true)
}

export function maskPrompt(photo,settings,point) {
  if(!point)return
  const view=maskView(orientedRatio(photo,settings),settings)
  if(!view)return point
  if(!point.box){
    const [x,y]=frameToSensor(view,point.x,point.y)
    return {x,y}
  }
  // A dragged box can have bowed sides on the uncorrected image. Include
  // the middle of each side when finding its extent on the mask grid.
  const [x,y,w,h]=point.box
  let left=1,top=1,right=0,bottom=0
  for(let i=0;i<=8;i++)for(const edge of [0,1]){
    for(const [u,v] of [[i/8,edge],[edge,i/8]]){
      const [a,b]=frameToSensor(view,x+w*u,y+h*v)
      left=Math.min(left,a)
      right=Math.max(right,a)
      top=Math.min(top,b)
      bottom=Math.max(bottom,b)
    }
  }
  return {box:[left,top,right-left,bottom-top]}
}

// The brush radius is measured on the original short side. Project the two
// local axes to keep the cursor footprint aligned under perspective.
export function tipMatrix(view,x,y) {
  const {ratio}=view
  const [u,v]=frameToSensor(view,x,y)
  const d=.0001
  const [a,b]=sensorToFrame(view,u+d,v)
  const [c,e]=sensorToFrame(view,u,v+d)
  return [(a-x)/d,(b-y)/(d*ratio),(c-x)*ratio/d,(e-y)/d]
}
