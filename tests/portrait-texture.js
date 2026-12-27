import {newMask} from '../lib/geo.js'
import {full} from '../lib/settings.js'
import {newPoint} from '../lib/points.js'

// Controlled illumination. The right half repeats the target, including
// its noise, to distinguish color selection from spatial isolation.
export function checkSampleTexture(r,draw,measure,check,settings,source,setReference) {
  const {width,height,scene}=source
  const make=()=>({width,height,scene,raw16:new Uint16Array(width*height*4)})
  const clean=make(),marked=make()
  const value=n=>Math.round(Math.max(0,Math.min(1,n))*65535)
  const half=width/2
  let seed=190013
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
  for(let y=0;y<height;y++)for(let x=0;x<half;x++){
    const signal=x<384?.012*Math.sin(.73*x+.27*y)+.007*Math.sin(1.16*y-.44*x):0
    const rgb=x<768?[.206,.042,.027]:[.055,.092,.25]
    const grain=.006*random()+(x%9===4&&y%9===4?.015*Math.sign(random()):0)
    for(let channel=0;channel<3;channel++){
      const v=rgb[channel]+signal
      const raw=v+grain+random()*.003
      for(const t of [x,x+half]){
        const i=(y*width+t)*4
        clean.raw16[i+channel]=value(v)
        marked.raw16[i+channel]=value(raw)
        clean.raw16[i+3]=marked.raw16[i+3]=65535
      }
    }
  }
  r.setSource(clean)
  setReference(draw({}))
  r.setSource(marked)
  const base=draw(settings)
  const p={...newPoint(r.sampleBase(.125,.5),true),space:'display-p3',recoverTexture:true,uniformHue:0,uniformChroma:0}
  const guided=draw({...settings,points:[p]})
  const [before,after]=[base,guided].map(a=>measure(a,0,384))
  const [flat,out]=[base,guided].map(a=>measure(a,384,768).gray)
  const side=(a,b,x1,x2)=>{
    for(let y=0;y<height;y++)for(let i=(y*width+x1)*4;i<(y*width+x2)*4;i++)if(a[i]!==b[i])return false
    return true
  }
  const pct=n=>(n*100).toFixed(2)+'%'
  check('Red stage light · texture contrast '+pct(before.gain)+' → '+pct(after.gain),after.gain>before.gain+.005&&after.gain<1.02)
  check('Flat red patch · error change '+pct(out/flat-1),out<flat*1.02)
  check('Blue control stays identical',side(base,guided,800,half-30))
  check('The matching color on the right also responds',!side(base,guided,half+20,half+364))
  const mask={...newMask('radial',full()),x:.1,y:.5,dx:.24,dy:1,feather:15}
  const local={...settings,points:[{...p,mask:0}],masks:[mask]}
  const limited=draw(local)
  check('A mask isolates the first target',side(guided,limited,16,364)&&side(base,limited,half,width))
  check('A hidden mask suspends recovery',side(base,draw({...local,masks:[{...mask,enabled:false}]}),0,width))
  check('Overlapping identical samples do not stack',side(guided,draw({...settings,points:[p,p]}),0,width))
  for(const patch of [{enabled:false},{amount:0},{skin:false}])
    check(Object.keys(patch)[0]+' bypass',side(base,draw({...settings,points:[{...p,...patch}]}),0,width))
}
