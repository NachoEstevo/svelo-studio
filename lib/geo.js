import {clamp} from './settings.js'

export function orientedRatio(photo, settings) {
  return settings.rotation % 180 ? photo.height / photo.width : photo.width / photo.height
}

export function fitCrop(crop, ratio) {
  if (!ratio) return {...crop}
  const w = Math.min(1, ratio), h = Math.min(1, 1 / ratio)
  return {
    x:clamp(crop.x + (crop.w - w) / 2, 0, 1 - w),
    y:clamp(crop.y + (crop.h - h) / 2, 0, 1 - h),
    w, h,
  }
}

// A dragged side keeps the opposite edge fixed. With a locked proportion,
// the perpendicular sides grow symmetrically until they meet a boundary.
export function dragCrop(crop, handle, dx, dy, ratio, minW, minH) {
  const {x,y,w,h} = crop
  if (handle === 'move') {
    return {x:clamp(x + dx,0,1-w), y:clamp(y + dy,0,1-h), w,h}
  }
  const dirX = handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0
  const dirY = handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0
  const px = x + w * (1 - dirX) / 2
  const py = y + h * (1 - dirY) / 2
  const maxW = dirX ? dirX > 0 ? 1-px : px : 2*Math.min(px,1-px)
  const maxH = dirY ? dirY > 0 ? 1-py : py : 2*Math.min(py,1-py)
  let nextW = dirX ? clamp(w + dirX*dx,minW,maxW) : w
  let nextH = dirY ? clamp(h + dirY*dy,minH,maxH) : h
  if (ratio) {
    const useX = dirX && (!dirY || Math.abs(dx) >= Math.abs(dy)*ratio)
    nextW = clamp(useX ? nextW : nextH*ratio, Math.max(minW,minH*ratio), Math.min(maxW,maxH*ratio))
    nextH = nextW / ratio
  }
  return {
    x:clamp(px - nextW * (1 - dirX) / 2,0,1-nextW),
    y:clamp(py - nextH * (1 - dirY) / 2,0,1-nextH),
    w:nextW, h:nextH,
  }
}

// Transform the crop and masks in oriented coordinates along with the image.
// A mirror reverses the sense of the existing straighten correction.
export function transform(settings, action) {
  const {x,y,w,h} = settings.crop
  const flip = action === 'flipX' || action === 'flipY'
  const right = action === 'right'
  if(settings.optics){
    const {vertical:v,horizontal:h}=settings.optics
    Object.assign(settings.optics,flip
      ? {vertical:action==='flipY'?-v:v,horizontal:action==='flipX'?-h:h}
      : {vertical:right?h:-h,horizontal:right?-v:v})
  }
  if (flip) {
    settings[action] = !settings[action]
    settings.straighten = -settings.straighten
    settings.crop = action === 'flipX' ? {x:1-x-w,y,w,h} : {x,y:1-y-h,w,h}
  } else {
    settings.rotation = (settings.rotation + (right ? 90 : 270)) % 360
    const oldX = settings.flipX
    settings.flipX = settings.flipY
    settings.flipY = oldX
    settings.crop = right ? {x:1-y-h,y:x,w:h,h:w} : {x:y,y:1-x-w,w:h,h:w}
  }
  const [a,b,c,d,e,f]=flip
    ? action==='flipX'?[-1,0,0,1,1,0]:[1,0,0,-1,0,1]
    : right?[0,1,-1,0,1,0]:[0,-1,1,0,0,1]
  const orient=([i,j,k,l])=>[a*i+c*j,b*i+d*j,a*k+c*l,b*k+d*l]
  if(settings.sky)settings.sky.axis=orient(settings.sky.axis)
  for (const mask of settings.masks) {
    if(mask.type==='brush'){
      for(const stroke of mask.strokes||[]) {
        stroke.points=stroke.points.map(([x,y,p])=>[a*x+c*y+e,b*x+d*y+f,p])
      }
      if(mask.bitmap) {
        const map=mask.bitmapTransform||[1,0,0,1,0,0]
        const [,,,,x,y]=map
        mask.bitmapTransform=[...orient(map),a*x+c*y+e,b*x+d*y+f]
      }
    }
    const {x,y,dx,dy} = mask
    if (flip) {
      if (action === 'flipX') Object.assign(mask,{x:1-x,dx:-dx})
      else Object.assign(mask,{y:1-y,dy:-dy})
    } else {
      Object.assign(mask,right ? {x:1-y,y:x,dx:-dy,dy:dx} : {x:y,y:1-x,dx:dy,dy:-dx})
    }
    if (mask.type === 'radial') {
      mask.dx = Math.abs(mask.dx)
      mask.dy = Math.abs(mask.dy)
    }
  }
}

export function newMask(type, crop) {
  return {
    ...(type==='brush'?{strokes:[],anchor:'photo'}:{}),type, x:crop.x + crop.w/2, y:crop.y + crop.h/2,
    dx:type === 'radial' ? crop.w*0.27 : 0,
    dy:crop.h * (type === 'radial' ? 0.30 : -0.27),
    feather:type === 'radial' ? 60 : 100,
    enabled:true, invert:false,
    exposure:0, contrast:0, shadows:0, highlights:0, temperature:0, tint:0, saturation:0, density:100,
  }
}
