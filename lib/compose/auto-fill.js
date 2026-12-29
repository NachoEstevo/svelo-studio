import {removalBounds} from './remove-limit.js'
import {removeAlpha} from '../../render/compose/remove-mask.js'

// Project only the mask bounds. The two native mattes below use Remove's
// exact coverage for fractional proxy cells, the margin and the feather.
function surroundings({width,height},mask,margin,bounds){
  const {sx,sy,threshold,w,h}=bounds
  const band=Math.max(16,Math.min(36,Math.round(Math.max(w,h)/5)))
  const left=Math.max(0,bounds.left-band),top=Math.max(0,bounds.top-band)
  const box={left,top,sx,sy,threshold,w:Math.min(width,bounds.left+w+band)-left,
    h:Math.min(height,bounds.top+h+band)-top}
  const blocked=removeAlpha(mask,box,margin)
  const ring=removeAlpha(mask,box,margin+band)
  for(let i=0;i<ring.length;i++)if(blocked[i])ring[i]=0
  return {ring,...box}
}

export function autoFill(source,mask,margin,bounds){
  if(!Number.isInteger(margin)||margin<0||margin>32)
    throw Error('Choose a whole-pixel margin from 0 to 32.')
  const {pixels,width,max}=source
  const {ring,left,top,w,h}=surroundings(source,mask,margin,bounds||removalBounds(source,mask,margin))
  // Keep contrast in 8-bit units, including for a 16-bit original.
  // A negative sample means unavailable. Never read masked source colors.
  const offsets=new Int32Array(w*h).fill(-1)
  const scale=255/max
  let count=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    if(!ring[i])continue
    const p=4*((y+top)*width+x+left)
    if(pixels[p+3]!==max)continue
    offsets[i]=p
    count++
  }
  if(count<32)return {fill:'smooth',reason:'There is little clear background to sample.'}

  // A coherent edge keeps its sign along the tangent. Test both diagonal
  // directions too. Short random gradients alone are typical of grain.
  let fine=0,coarse=0,pairs=0,lines=0
  const step=Math.max(1,Math.floor(count/24000))
  let seen=0
  for(let y=3;y<h-7;y++)for(let x=3;x<w-7;x++){
    const i=y*w+x
    if(offsets[i]<0||seen++%step)continue
    gradient(i,1,w)
    gradient(i,w,1)
  }
  function gradient(i,d,t){
    const a=offsets[i],b=offsets[i+d],c=offsets[i+4*d]
    if(b<0||c<0)return
    // Follow the strongest channel, including edges of equal luminance.
    let small=0,large=0,channel=0
    for(let k=0;k<3;k++){
      const delta=pixels[c+k]-pixels[a+k]
      small=Math.max(small,Math.abs(pixels[b+k]-pixels[a+k]))
      if(Math.abs(delta)>Math.abs(large)){large=delta;channel=k}
    }
    fine+=small*scale
    coarse+=Math.abs(large)*scale
    pairs++
    if(Math.abs(large)*scale<18)return
    const tolerance=Math.abs(large)*.48
    for(let slope=-1;slope<=1;slope++){
      const tangent=t+slope*d
      let supported=true
      for(let k=-3;k<=3;k++){
        if(!k)continue
        const p=offsets[i+k*tangent],q=offsets[i+k*tangent+4*d]
        if(p<0||q<0||Math.abs(pixels[q+channel]-pixels[p+channel]-large)>tolerance){
          supported=false
          break
        }
      }
      if(supported){lines++;break}
    }
  }
  if(lines>=Math.max(4,pairs*.004))
    return {fill:'generate',reason:'Nearby edges continue across several pixels.'}
  if(!pairs||fine<2.5*pairs&&coarse<7*pairs)
    return {fill:'smooth',reason:'The surrounding tones change gradually.'}
  if(coarse>fine*1.55&&coarse>11*pairs)
    return {fill:'generate',reason:'The surrounding pattern has strong changes at larger scales.'}
  return {fill:'texture',reason:'The surrounding area has fine, repeated detail.'}
}
