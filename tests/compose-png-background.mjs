// Browser-only. Measures main-thread timer gaps during compression separately
// from the GPU smoke test. Run with the local server and PLAYWRIGHT set.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)
for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin+'/lib/png16.js')
    const result=await page.evaluate(async()=>{
      const {createBackgroundPng}=await import('/render/png-background.js')
      const {createPng16}=await import('/lib/png16.js')
      const {exportImage}=await import('/render/export.js')
      const check=(ok,message)=>{if(!ok)throw Error(message)}
      async function equal(a,b){
        check(a.size===b.size&&a.type===b.type&&a.type==='image/png','PNG size or type changed')
        const [first,second]=await Promise.all([a.arrayBuffer(),b.arrayBuffer()])
        const f=new Uint8Array(first),s=new Uint8Array(second)
        for(let i=0;i<f.length;i++)if(f[i]!==s[i])throw Error('Different PNG byte '+i)
      }
      const tile={x:0,y:0,w:1,h:1}
      const controller=new AbortController()
      const cancelled=createBackgroundPng(1,1,'srgb',controller.signal)
      const pending=cancelled.write(tile,new Float32Array(4))
      controller.abort()
      await pending.then(()=>check(false,'Cancellation ignored'),error=>check(error.name==='AbortError','Lost abort reason'))
      const invalid=createBackgroundPng(1,1,'srgb')
      await invalid.write(tile,Float32Array.of(0,0,0,NaN)).then(()=>check(false,'NaN accepted'),
        error=>check(/floating-point/.test(error.message),error.message))
      const originals=new Uint16Array(64)
      const safe=createBackgroundPng(1,1,'srgb')
      try{
        for(const view of [originals.subarray(0,4),new Float32Array(8).subarray(0,4)]){
          let rejected=false
          try{await safe.write(tile,view)}catch{rejected=true}
          check(rejected&&view.byteLength,'Borrowed samples detached')
        }
      }finally{safe.abort()}

      const gl=document.createElement('canvas').getContext('webgl2')
      const gpu=!!gl?.getExtension('EXT_color_buffer_float')
      if(gpu){
        const source={width:1603,height:789,colorSpace:'srgb'}
        source.raw16=new Uint16Array(source.width*source.height*4)
        const draw=(_texture,_settings,_view,_input,t)=>{
          gl.clearColor(t.x/source.width,t.y/source.height,.27,.83)
          gl.clear(gl.COLOR_BUFFER_BIT)
        }
        const run=background=>exportImage(gl,{draw},source,{},{background,type:'image/png',bitDepth:16})
        await equal(await run(false),await run(true))
        check(source.raw16.length===source.width*source.height*4,'Original RAW detached')
      }

      const width=3072,height=1536,step=768,values=new Float32Array(step*step*4)
      let seed=77
      for(let i=0;i<values.length;i++){
        seed=(Math.imul(1664525,seed)+1013904223)>>>0
        values[i]=i%4===3?1:seed/4294967296
      }
      values.set([-1,.5,1.1,0])
      async function measure(background){
        const started=performance.now()
        let last=started,maxGap=0,ticks=0
        function beat(){
          const now=performance.now()
          maxGap=Math.max(maxGap,now-last)
          last=now
          ticks++
        }
        const timer=setInterval(beat,4)
        const encoder=(background?createBackgroundPng:createPng16)(width,height,'display-p3')
        try{
          for(let y=0;y<height;y+=step)for(let x=0;x<width;x+=step){
            const pixels=values.slice()
            await encoder.write({x,y,w:step,h:step},pixels)
            check(!!pixels.byteLength!==background,'Unexpected float buffer ownership')
            if(!background)await new Promise(resolve=>setTimeout(resolve,0))
          }
          const blob=await encoder.finish()
          beat()
          return {blob,stats:{ms:Math.round(last-started),maxGap:Math.round(maxGap),ticks}}
        }finally{clearInterval(timer);encoder.abort()}
      }
      const a=await measure(false),b=await measure(true)
      await equal(a.blob,b.blob)
      const preview=new Worker('/render/raw-preview-worker.js',{type:'module'})
      async function resize(blob){
        return new Promise((resolve,reject)=>{
          preview.onmessage=e=>resolve(e.data)
          preview.onerror=reject
          preview.postMessage({blob,width:640,height:320})
        })
      }
      try{
        const reference=await createImageBitmap(b.blob,{resizeWidth:640,resizeHeight:320,resizeQuality:'high'})
        const image=await resize(b.blob)
        check(image?.width===640&&image.height===320,'Missing worker preview')
        const canvas=document.createElement('canvas')
        canvas.width=640
        canvas.height=320
        const colorSpace='display-p3'
        const ctx=canvas.getContext('2d',{colorSpace,willReadFrequently:true})
        function samples(bitmap){
          ctx.globalCompositeOperation='copy'
          ctx.drawImage(bitmap,0,0)
          bitmap.close()
          return ctx.getImageData(0,0,640,320,{colorSpace}).data
        }
        const p=samples(reference),q=samples(image)
        let max=0,count=0,total=0
        for(let i=0;i<p.length;i++){
          const diff=Math.abs(p[i]-q[i])
          max=Math.max(max,diff)
          count+=diff>0
          total+=diff
        }
        check(total/p.length<.01,'Transferred preview differs from the reference P3 decode')
        check(await resize(new Blob())===null,'Invalid preview needs the quick frame fallback')
        return {gpu,bytes:b.blob.size,main:a.stats,worker:b.stats,preview:{max,count,mae:total/p.length}}
      }finally{preview.terminate()}
    })
    assert.deepEqual(errors,[])
    console.log(engine,result)
  }finally{await browser.close()}
}
