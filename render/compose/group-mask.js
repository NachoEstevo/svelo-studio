// The mask is in document coordinates. Normalize both axes to [-1,1]
// after rotation, with the same origin for every preview and output tile.
export function maskGroup(ctx,mask,view){
  const {x,y,width,height,rotation,invert,shape,feather}=mask
  ctx.save()
  ctx.setTransform(view.sx,0,0,view.sy,-view.x,-view.y)
  ctx.translate(x,y)
  ctx.rotate(rotation*Math.PI/180)
  ctx.scale(width/2,height/2)
  ctx.globalCompositeOperation=invert?'destination-out':'destination-in'
  ctx.globalAlpha=1
  ctx.fillStyle='#fff'
  if(shape==='rectangle')ctx.fillRect(-1,-1,2,2)
  else if(feather){
    const gradient=ctx.createRadialGradient(0,0,1-feather,0,0,1)
    gradient.addColorStop(0,'white')
    gradient.addColorStop(1,'rgba(255,255,255,0)')
    ctx.fillStyle=gradient
    ctx.fillRect(-1,-1,2,2)
  }else{
    ctx.beginPath()
    ctx.arc(0,0,1,0,Math.PI*2)
    ctx.fill()
  }
  ctx.restore()
}

export function groupSampler(mask,{sx,sy}){
  const {x,y,width,height,rotation,invert,shape,feather}=mask
  const radians=rotation*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians)
  const ax=2*c/width,ay=2*s/width,bx=-2*s/height,by=2*c/height
  const rect=shape==='rectangle'
  const edge=(Math.abs(ax/sx)+Math.abs(ay/sy)+Math.abs(bx/sx)+Math.abs(by/sy))/2
  function distance(u,v){return rect?Math.max(Math.abs(u),Math.abs(v)):Math.sqrt(u*u+v*v)}
  return (col,row)=>{
    const dx=(col+.5)/sx-x,dy=(row+.5)/sy-y
    const u=ax*dx+ay*dy,v=bx*dx+by*dy
    const d=distance(u,v)
    let alpha=d<1?1:0
    if(feather)alpha=Math.max(0,Math.min(1,(1-d)/feather))
    else if(Math.abs(1-d)<edge){
      // Keep rotated edges antialiased without supersampling the interior.
      alpha=0
      for(let j=-3;j<=3;j+=2)for(let i=-3;i<=3;i+=2){
        const a=i/(8*sx),b=j/(8*sy)
        if(distance(u+ax*a+ay*b,v+bx*a+by*b)<1)alpha+=1/16
      }
    }
    return invert?1-alpha:alpha
  }
}
