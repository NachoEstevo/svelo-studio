// Compare the same synthetic marks, including damage outside their edges.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage()
    await page.goto(origin+'/credits/')
    const totals=await page.evaluate(async()=>{
      const {createRenderer}=await import('/render/index.js')
      const {measureRepairs}=await import('/tests/patch-scenes.js')
      const canvas=document.createElement('canvas'),renderer=await createRenderer(canvas)
      const totals=[]
      try{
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
