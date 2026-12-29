// Optional benchmark. Serve the reference and current revisions on local ports.
// REFERENCE_PORT=4174 PORT=4173 node tests/compose-remove-scale.mjs
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const ports=[Number(process.env.REFERENCE_PORT),Number(process.env.PORT||4173)]
assert.ok(ports.every(v=>Number.isInteger(v)&&v>0&&v<65536)&&ports[0]!==ports[1],
  'Set distinct REFERENCE_PORT and PORT values.')

// Build the source once, outside of timing. A person-shaped mask crosses a
// window grid and the ground plane, including narrow runs and leg gaps.
async function prepare({h,bits}){
  const {repair}=await import('/render/compose/heal-patch.js')
  const width=Math.min(1732,Math.round((h+10)*2.15)),height=width
  const max=bits===8?255:65535,unit=max/255
  const pixels=bits===8?new Uint8ClampedArray(width*height*4):new Uint16Array(width*height*4)
  const mask=new Uint8ClampedArray(width*height*4)
  let area=0
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=4*(y*width+x),dx=Math.abs(x-width/2)/h,v=(y-height/2)/h+.5
    const inside=(dx/.063)**2+((v-.082)/.082)**2<1||(v>.13&&v<.2&&dx<.043)||
      (v>=.18&&v<.55&&dx<.145-(v-.18)*.07)||(v>=.54&&v<1&&Math.abs(dx-.065)<.052)
    if(inside){area++;mask[p+3]=255}
    const n=(x*13+y*29+(x^y)*71)%27,shade=y<width*.57?((y%81<4||x%71<3)?105:160):80
    pixels[p]=inside?max:(shade+n)*unit
    pixels[p+1]=inside?0:(shade+n+8)*unit
    pixels[p+2]=inside?max:(shade+n+19)*unit
    pixels[p+3]=max
  }
  const source={width,height,max,pixels},selection={width,height,max:255,pixels:mask}
  window.measure=async()=>{
    const t=performance.now()
    const patch=await repair(source,selection,{margin:3,generate:true})
    const elapsed=performance.now()-t
    if(!patch.pixels.length)throw Error('Empty repair')
    return elapsed
  }
  await window.measure()
  return area
}

for(const engine of ['chrome','webkit']){
  const browser=await (engine==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch())
  try{
    const pages=[]
    for(const port of ports){
      const page=await browser.newPage()
      await page.goto('http://127.0.0.1:'+port+'/credits/')
      await page.addScriptTag({url:'/assets/subject/tflite_web_api_cc_simd.js'})
      pages.push(page)
    }
    for(const h of [300,600,1000])for(const bits of [8,16]){
      const area=await pages[0].evaluate(prepare,{h,bits})
      assert.equal(await pages[1].evaluate(prepare,{h,bits}),area)
      const runs=[[],[]]
      for(let trial=0;trial<9;trial++){
        for(const index of (trial%2?[1,0]:[0,1])){
          runs[index].push(await pages[index].evaluate(()=>window.measure()))
        }
      }
      const [previous,current]=runs.map(list=>+list.sort((a,b)=>a-b)[4].toFixed(2))
      console.log(JSON.stringify({engine,h,bits,area,previous,current}))
    }
  }finally{await browser.close()}
}
