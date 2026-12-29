// Compare the same synthetic marks, including damage outside their edges.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage()
    page.on('console',message=>{if(message.type()==='log')console.log(message.text())})
    await page.goto(origin+'/credits/')
    await page.evaluate(checkSamples)
    const totals=await page.evaluate(async()=>{
      const {createRenderer}=await import('/render/index.js')
      const {measureRepairs,tokyoWires}=await import('/tests/patch-scenes.js')
      const canvas=document.createElement('canvas'),renderer=await createRenderer(canvas)
      const totals=[]
      try{
        await tokyoWires(renderer,canvas,(message,ok)=>{
          if(!ok)throw Error(message)
          console.log(message)
        },true)
        for(const offset of [0,.9,2]){
          let before=0,after=0,wins=0
          for(const id of [1,2,3,4,5,6,7,8,'portrait']){
            const file=await fetch('/assets/photos/'+id+'.jpg').then(r=>r.blob())
            const normal=await measureRepairs(renderer,canvas,file,true,6,false,offset)
            const snap=await measureRepairs(renderer,canvas,file,true,6,true,offset)
            const a=normal.after+normal.rest,b=snap.after+snap.rest
            before+=a
            after+=b
            if(b<a)wins++
          }
          totals.push({offset,before,after,wins})
        }
      }finally{renderer.dispose()}
      return totals
    })
    console.log(name,totals)
    for(const row of totals.slice(0,2))assert.ok(row.after<=1.005*row.before)
    assert.ok(totals[2].wins>=8&&totals[2].after<.8*totals[2].before)
  }finally{await browser.close()}
}

// Check the batched canvas reads against direct pixel access, including
// subpixel interpolation, reversed rows, alpha and changes in brush size.
async function checkSamples(){
  const {wireSamples}=await import('/lib/wire-signal.js')
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const image=ctx.createImageData(64,64)
  for(let i=0;i<64*64;i++)image.data.set([i%251,i%241,i%199,i%101?255:0],i*4)
  ctx.putImageData(image,0,0)
  const native=ctx.getImageData(0,0,64,64)
  for(const reach of [10,3,7]){
    const points=[]
    for(let i=0;i<96;i++){
      const angle=i*Math.PI/48
      for(let j=-reach;j<=reach;j++){
        const x=32.5+j*Math.cos(angle),y=30.3+j*Math.sin(angle)
        points.push({x:Math.floor(x),y:Math.floor(y),fx:x%1,fy:y%1})
      }
    }
    const expected=wireSamples(native,64,64,points)
    const actual=wireSamples(canvas,64,64,points,undefined,reach*2+1)
    if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Batched wire samples differ')
  }
}
