// Deterministic native pixels for the pattern benchmark. Small illumination
// changes, grain and four subpixel samples prevent identical neighboring tiles.
export function patternFrame(kind,pose,bits){
  const width=192,height=192,max=bits===16?65535:255
  const pixels=bits===16?new Uint16Array(4*width*height):new Uint8ClampedArray(4*width*height)
  const mod=(x,n)=>x-n*Math.floor(x/n)
  const glyph=['01111','11000','11000','01110','00011','00011','11110']
  function tone(x,y){
    const scale=pose===3?1/(1+.0012*(y-96)):1
    const u=(x-96+(pose===1?.25:pose===3?.18:0)*(y-96))*scale
    const v=(y-96-(pose===2?.125:pose===3?.08:0)*(x-96))*scale
    if(kind==='brick'){
      const row=Math.floor(v/9),col=Math.floor(u/20+row*.5)
      if(mod(v,9)<1.4||mod(u+10*row,20)<1.5)return 193
      return 95+mod(row*53+col*73,23)
    }
    if(kind==='roof'){
      const t=mod(u,11)
      return t<2?56:194-11*(t-2)
    }
    if(kind==='windows'){
      const a=mod(u,14),b=mod(v,16)
      return a<2||b<2?195:a<3||b<3?150:49+b*3.7
    }
    if(kind==='sign'){
      const i=Math.floor(mod(u+4,16)/2)-1,j=Math.floor(mod(v+9,20)/2)-1
      return glyph[j]?.[i]==='1'?218:39
    }
    const t=mod(v,8)
    return t<3?183:t<5?97:125
  }
  let seed=97103+pose
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=4*(y*width+x)
    let value=0
    for(const a of [.25,.75])for(const b of [.25,.75])value+=tone(x+a,y+b)/4
    const grain=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    value+=(x-96)*.12+(y-96)*.06+(grain-.5)*7
    for(let c=0;c<3;c++)pixels[p+c]=Math.round((value+(kind==='brick'?20-c*18:c*9))*max/255)
    pixels[p+3]=max
  }
  return {pixels,width,height,max}
}

// A small tap or a short diagonal paint stroke. The image before masking
// supplies the reference. Cover the full foreground with a constant color.
export function obstruct(clean,cx,cy,stroke){
  const {width,height,max}=clean,pixels=clean.pixels.slice()
  const alpha=new Uint8ClampedArray(pixels.length)
  const radius=stroke?10:7,inside=[]
  for(let j=-22;j<=22;j++)for(let i=-15;i<=15;i++){
    const t=stroke?Math.max(-1,Math.min(1,(3*i+10*j)/109)):0
    if((i-3*t)**2+(j-10*t)**2>radius*radius)continue
    const k=4*((j+cy)*width+i+cx)
    inside.push(k)
    alpha[k+3]=255
    pixels[k]=max
    pixels[k+1]=0
    pixels[k+2]=max
  }
  return {source:{width,height,pixels,max},mask:{width,height,pixels:alpha,max:255},inside}
}
