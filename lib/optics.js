import {patchWindow} from './patch.js'

// Work in normalized frame coordinates. The perspective denominator stays
// positive and the radial polynomial stays monotone across the entire sensor.
export const radiusScale = .001
const perspectiveScale = .004

export function lensValues(optics={}) {
  const {distortion=0,redCA=0,blueCA=0,horizontal=0,vertical=0} = optics
  const dx = horizontal * perspectiveScale
  const dy = vertical * perspectiveScale
  const k = distortion * .0024
  const red = redCA * .00005, blue = blueCA * .00005
  const ca = Math.max(Math.abs(red),Math.abs(blue))
  return {dx, dy, k, red, blue, ca, fit:1+Math.abs(dx)+Math.abs(dy), guard:1+Math.max(k,0)+ca}
}

function perspective(view,x,y,lens) {
  const {crop} = view
  const u = 2*(crop.x+x*crop.w)-1, v = 2*(crop.y+y*crop.h)-1
  const divisor = lens.fit+lens.dx*u+lens.dy*v
  return [u/divisor,v/divisor]
}

function ideal(view,x,y,lens) {
  const [u,v] = perspective(view,x,y,lens)
  const [a,b,c,d] = view.matrix
  return [a*u+c*v,b*u+d*v]
}

export function frameToSensor(view,x,y) {
  const lens = lensValues(view.optics)
  const [u,v] = ideal(view,x,y,lens)
  const gain = .5 * (1+lens.k*.5*(u*u+v*v))/lens.guard
  return [.5+gain*u,.5+gain*v]
}

export function sensorToFrame(view,x,y) {
  const lens = lensValues(view.optics)
  const [a,b,c,d] = view.matrix
  const determinant = a*d-b*c
  const u = (2*x-1)*lens.guard, v = (2*y-1)*lens.guard
  // Solve the scalar radial cubic with Newton steps. The lower derivative
  // bound is 0.28 on the visible sensor image.
  const k = lens.k*.5*(u*u+v*v)
  let gain = 1
  for(let i=0;i<7;i++) {
    const n = k*gain*gain
    gain -= (gain*(1+n)-1)/Math.max(.28,1+3*n)
  }
  const m = gain*(d*u-c*v)/determinant, n = gain*(a*v-b*u)/determinant
  const scale = .5*lens.fit/Math.max(.01,1-lens.dx*m-lens.dy*n)
  return [(.5+m*scale-view.crop.x)/view.crop.w,(.5+n*scale-view.crop.y)/view.crop.h]
}

// A vertical line x=c maps to X = c(1 - dy*Y)/(fit + dx*c).
// The ratio of slope to intercept recovers the missing perspective term.
export function guide(view,type,from,to) {
  const lens = lensValues(view.optics)
  let [x,y] = perspective(view,...from,lens)
  let [u,v] = perspective(view,...to,lens)
  if(type==='horizontal') [x,y,u,v] = [y,x,v,u]
  if(Math.abs(y-v)<.015) return null
  const slope = (x-u)/(y-v)
  const intercept = x-slope*y
  if(Math.abs(intercept)<.025) return null
  return -slope/intercept/perspectiveScale
}

// All extrema of the initial projective mapping occur at a tile corner.
// Bound the radial multiplier separately to cover bowed tile edges too.
export function opticsBounds(view,tile,w,h,halo) {
  const lens = lensValues(view.optics)
  const xs=[], ys=[]
  for (const x of [tile.x,tile.x+tile.w]) for (const y of [tile.y,tile.y+tile.h]) {
    const [u,v] = ideal(view,x/view.width,y/view.height,lens)
    xs.push(u)
    ys.push(v)
  }
  const lo = Math.min(1,1+lens.k)/lens.guard
  const hi = Math.max(1,1+lens.k)/lens.guard
  const expand = values => values.flatMap(k=>[.5+k*.5*lo,.5+k*.5*hi])
  const x = expand(xs), y = expand(ys)
  let left = Math.min(...x), right = Math.max(...x)
  let top = Math.min(...y), bottom = Math.max(...y)
  // The source pin can lie outside the destination tile. Include both
  // matching rings only in tiles where the destination can contribute.
  const box = {left,top,right,bottom}
  for (const spot of view.heals || []) {
    if (!spot.enabled || !spot.opacity) continue
    if(spot.path) {
      const rect=patchWindow(spot,box,w,h,spot.radius*radiusScale*Math.min(w,h))
      if(!rect) continue
      left=Math.min(left,rect.left)
      top=Math.min(top,rect.top)
      right=Math.max(right,rect.right)
      bottom=Math.max(bottom,rect.bottom)
      continue
    }
    const radius = spot.radius * radiusScale * Math.min(w,h) * 1.2
    const rx = radius/w, ry = radius/h
    if(spot.x-rx>box.right || spot.x+rx<box.left || spot.y-ry>box.bottom || spot.y+ry<box.top) continue
    left = Math.min(left,spot.x-rx,spot.sx-rx)
    top = Math.min(top,spot.y-ry,spot.sy-ry)
    right = Math.max(right,spot.x+rx,spot.sx+rx)
    bottom = Math.max(bottom,spot.y+ry,spot.sy+ry)
  }
  const pad = halo + Math.ceil(lens.ca * Math.max(w,h) * .5) + 1
  const x0 = Math.max(0,Math.floor(left*w)-pad), y0 = Math.max(0,Math.floor(top*h)-pad)
  return {x:x0,y:y0,w:Math.min(w,Math.ceil(right*w)+pad)-x0,h:Math.min(h,Math.ceil(bottom*h)+pad)-y0}
}
