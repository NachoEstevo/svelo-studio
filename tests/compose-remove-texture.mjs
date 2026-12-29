// Optional paired benchmark. Run with a local server and Playwright.
// Run node tests/compose-remove-texture.mjs [chrome|webkit]. When set,
// REPAIR_COCO adds 40 reserved validation photos from a COCO JPEG folder.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const bundled=[1,2,3,4,5,6,7,8,'portrait'].map(id=>'/assets/photos/'+id+'.jpg')
const dir=process.env.REPAIR_COCO
const heldOut=[
  350148,351530,352491,353518,354307,356248,356387,356424,357742,361142,
  361919,362682,363840,365655,366884,369812,372819,374545,375469,377368,
  377723,378116,378244,379332,382125,389451,395633,398742,399764,405279,
  410712,411953,413552,415536,418062,421757,423617,425227,426836,429109
]
const files=dir?heldOut.map(id=>String(id).padStart(12,'0')+'.jpg'):[]

async function measure(path){
  const {repair}=await import('/render/compose/heal-patch.js')
  const image=await createImageBitmap(await (await fetch(path)).blob())
  const {width,height}=image,canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0)
  image.close()
  const clean=ctx.getImageData(0,0,width,height).data
  const rows=[]
  // Repeat both sizes at each location so changing size doesn't also
  // switch to a different background. Each trial starts from clean pixels.
  for(const size of [32,72])for(const [u,v] of [[.31,.29],[.66,.64]]){
    const r=Math.min(size,Math.floor(Math.min(width,height)*.23))
    const cx=Math.round(u*width),cy=Math.round(v*height)
    const pixels=clean.slice(),mask=new Uint8ClampedArray(clean.length)
    const inside=[]
    for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
      if((x+.25*y)**2+(1.2*y)**2>=r*r)continue
      const i=4*((cy+y)*width+cx+x)
      mask[i+3]=255
      pixels[i]=pixels[i+2]=255
      pixels[i+1]=0
      inside.push(i)
    }
    const frame={width,height,max:255,pixels}
    const matte={...frame,pixels:mask}
    function score(texture){
      const patch=repair(frame,matte,{margin:3,texture})
      const reconstructed=new Float32Array(patch.width*patch.height)
      let rgb=0,outside=0,covered=0
      for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
        const q=y*patch.width+x,i=4*((y+patch.y)*width+patch.x+x)
        const a=patch.pixels[4*q+3]/65535
        if(mask[i+3]&&a===1)covered++
        for(let c=0;c<3;c++){
          const value=a*patch.pixels[4*q+c]/257+(1-a)*pixels[i+c]
          const error=Math.abs(value-clean[i+c])
          if(mask[i+3])rgb+=error
          else outside+=error
          reconstructed[q]+=value*(c===1?.5:.25)
        }
      }
      if(covered!==inside.length)throw Error('Patch does not cover the entire occlusion')
      const luma=i=>(clean[i]+2*clean[i+1]+clean[i+2])/4
      // Mean absolute luma differences within the occlusion only. Exclude
      // every pair that would sample the visible border or the feather.
      function gradient(step){
        let reference=0,actual=0,n=0
        for(const i of inside){
          const q=(Math.floor(i/4/width)-patch.y)*patch.width+i/4%width-patch.x
          for(const vertical of [false,true]){
            const j=i+4*step*(vertical?width:1)
            if(!mask[j+3])continue
            reference+=Math.abs(luma(i)-luma(j))
            actual+=Math.abs(reconstructed[q]-reconstructed[q+step*(vertical?patch.width:1)])
            n++
          }
        }
        return {reference:reference/n,actual:actual/n}
      }
      // Normalize collateral error by the same area as the RGB error.
      // Adding these two values gives the cost over the whole frame.
      return {rgb:rgb/(3*inside.length),outside:outside/(3*inside.length),g1:gradient(1),g4:gradient(4)}
    }
    rows.push({size,off:score(false),on:score(true)})
  }
  return rows
}

// Equal weight per occlusion. Report absolute gaps as well as pooled
// contrast, so over-sharpening one hole cannot cancel smoothing another.
function summary(rows){
  const mean=f=>rows.reduce((s,row)=>s+f(row),0)/rows.length
  const number=x=>{assert.ok(Number.isFinite(x));return +x.toFixed(3)}
  function metrics(mode){
    function gradient(key){
      const ref=mean(r=>r[mode][key].reference)
      const actual=mean(r=>r[mode][key].actual)
      const gap=mean(r=>Math.abs(r[mode][key].actual-r[mode][key].reference))
      return {reference:number(ref),actual:number(actual),gap:number(gap)}
    }
    return {rgb:number(mean(r=>r[mode].rgb)),outside:number(mean(r=>r[mode].outside)),
      g1:gradient('g1'),g4:gradient('g4')}
  }
  return {n:rows.length,off:metrics('off'),on:metrics('on'),
    rgbBetter:rows.filter(r=>r.on.rgb<r.off.rgb).length,rgbWorse:rows.filter(r=>r.on.rgb>r.off.rgb).length}
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  assert.ok(['chrome','webkit'].includes(engine))
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    await page.goto(origin+'/credits/')
    if(dir)await page.route(origin+'/remove-texture/*',route=>{
      const i=Number(new URL(route.request().url()).pathname.split('/').at(-1))
      return route.fulfill({path:join(dir,files[i])})
    })
    const coco=files.map((_,i)=>'/remove-texture/'+i)
    for(const [name,paths] of [['bundled',bundled],['coco',coco]]){
      if(!paths.length)continue
      const rows=[]
      for(const path of paths)rows.push(...await page.evaluate(measure,path))
      const bySize=size=>summary(rows.filter(r=>r.size===size))
      console.log(JSON.stringify({engine,name,all:summary(rows),medium:bySize(32),large:bySize(72)}))
    }
  }finally{await browser.close()}
}
