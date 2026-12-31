// Compare the same synthetic marks, including damage outside their edges.
// FIND_WIRES=1 also measures automatic detection on the real Shinjuku wires.
// WIRE_PRESET=1 tests straight drags between the ends of those three spans.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {prepareGestures} from './wire-gestures.mjs'
import {scoreCables} from './wire-cases.mjs'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage()
    page.on('console',message=>{if(message.type()==='log')console.log(message.text())})
    await page.goto(origin+'/credits/')
    await page.evaluate(checkSamples)
    if(process.env.WIRE_PRESET==='1'){
      await page.evaluate(prepareGestures)
      await page.addScriptTag({content:'window.scoreCables='+scoreCables.toString()})
      await page.evaluate(checkPreset)
    }
    const totals=await page.evaluate(async detect=>{
      const {createRenderer}=await import('/render/index.js')
      const {measureRepairs,tokyoWires}=await import('/tests/patch-scenes.js')
      const canvas=document.createElement('canvas'),renderer=await createRenderer(canvas)
      const totals=[]
      try{
        await tokyoWires(renderer,canvas,(message,ok)=>{
          if(!ok)throw Error(message)
          console.log(message)
        },true,async(image,wires,contrast,before)=>{
          if(detect)await measureWires(image,wires,contrast,before)
          window.testDrags?.(image,wires,contrast,before)
        })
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

      async function measureWires(image,wires,contrast,before){
        const {findWires}=await import('/lib/find-wires.js')
        const marks=await findWires(image)
        // Count each reference column once, even where candidate paths overlap.
        // A fixed 2 px tolerance makes this independent of the repair radius.
        const path=new Path2D()
        for(const {path:points} of marks){
          const [[x,y],...rest]=points
          path.moveTo(x*image.width,y*image.height)
          for(const [u,v] of rest)path.lineTo(u*image.width,v*image.height)
        }
        const ctx=document.createElement('canvas').getContext('2d')
        ctx.lineWidth=4
        ctx.lineCap=ctx.lineJoin='round'
        const coverage=wires.map(points=>{
          let hits=0,total=0
          for(let i=1;i<points.length;i++){
            const [a,b]=points[i-1],[u,v]=points[i]
            for(let x=a;x<u;x++){
              if(ctx.isPointInStroke(path,x,b+(v-b)*(x-a)/(u-a)))hits++
              total++
            }
          }
          return hits/total
        })
        const after=contrast(marks)
        console.log('Shinjuku '+JSON.stringify({marks:marks.length,coverage,before,after}))
        for(const [i,ratio] of coverage.entries()){
          if(!(ratio>=.95&&after[i]<.2*before[i]))throw Error('Missed Shinjuku wire '+(i+1))
        }
      }
    },process.env.FIND_WIRES==='1')
    console.log(name,totals)
    for(const row of totals.slice(0,2))assert.ok(row.after<=1.005*row.before)
    assert.ok(totals[2].wins>=8&&totals[2].after<.8*totals[2].before)
  }finally{await browser.close()}
}

async function checkPreset(){
  window.testDrags=(image,wires,contrast,before)=>{
    const ctx=document.createElement('canvas').getContext('2d')
    ctx.canvas.width=image.width
    ctx.canvas.height=image.height
    const spans=wires.map(line=>{
      const points=[]
      for(let i=1;i<line.length;i++){
        const [a,b]=line[i-1],[u,v]=line[i]
        for(let x=a;x<u;x++)points.push([x,b+(v-b)*(x-a)/(u-a)])
      }
      points.push(line.at(-1))
      return {points}
    })
    for(const shift of [0,-2,2]){
      const marks=window.guidedWires(image,spans,0,shift)
      const coverage=window.scoreCables(ctx,spans,marks,2)
      const after=contrast(marks)
      console.log('Preset on Shinjuku '+JSON.stringify({shift,coverage,after}))
      if(coverage.some((r,i)=>r<.95||after[i]>=.2*before[i]))throw Error('Missed a guided wire')
    }
  }
  // A large diagonal uses sparse reads. A smaller sensor crop should
  // produce the same path as sampling the full RGBA buffer directly.
  const {wireRegion}=await import('/lib/wire-guide.js')
  for(const [w,h] of [[1920,1080],[512,320]]){
    const canvas=document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#dedede'
    ctx.fillRect(0,0,w,h)
    ctx.beginPath()
    ctx.moveTo(.1*w,.25*h)
    ctx.quadraticCurveTo(.5*w,.5*h+24,.9*w,.75*h)
    ctx.lineWidth=1.2
    ctx.stroke()
    const gesture=[{points:[[.1*w,.25*h],[.9*w,.75*h]]}]
    const [mark]=window.guidedWires(canvas,gesture,0,2)
    const [ref]=window.guidedWires(ctx.getImageData(0,0,w,h),gesture,0,2)
    const source=wireRegion(canvas,{mode:'auto',path:[[.1,.25],[.9,.75]]})
    if((source===canvas)!==(w>512))throw Error('Unexpected guide surface')
    if(mark.path.length<3||JSON.stringify(mark)!==JSON.stringify(ref))throw Error('Guided stroke changed across pixel sources')
  }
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
