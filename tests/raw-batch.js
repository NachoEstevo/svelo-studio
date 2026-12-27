import {batchJobs,runBatch} from '../lib/project-batch.js'
import {loadPhoto} from '../lib/library.js'

const released=image=>image.width===0 &&
  (!ArrayBuffer.prototype.transfer || (!image.raw16.length && !image.sceneProxy?.raw16.length))

export async function checkBatch(library,photo,selected,legacy,file,renderer,check) {
  const extra=await library.add(file,true)
  const options={type:'image/png',bitDepth:renderer.highPrecision?16:8}
  const sources=[]
  const ctx={
    library,photo,fullSource:()=>selected,
    async exportImage(source,settings,opts) {
      sources.push(source)
      if(source===selected)ctx.photo=null
      return renderer.exportImage(source,settings,opts)
    },
  }
  const run=(jobs,signal=new AbortController().signal,opts=options)=>
    runBatch(ctx,jobs,opts,signal,()=>{})
  const jobs=batchJobs([photo,extra],'{n}','png')
  await run(jobs)
  check('Batch PNG data survives releasing its temporary camera frame',
    jobs.every(job=>job.status==='Ready')&&jobs[0].crc===jobs[1].crc&&released(sources[1]))
  check('Changing selection during export preserves the borrowed frame',
    selected===sources[0]&&selected.width&&selected.raw16.length&&selected.sceneProxy.raw16.length)
  const cached=await loadPhoto(library,extra,{preview:true})
  check('Batch development leaves the selectable import preview intact',
    cached!==sources[1]&&cached.raw16.length===selected.raw16.length&&cached.width===selected.width)

  const retry=batchJobs([extra],'{n}','png')
  const controller=new AbortController()
  let temporary
  ctx.exportImage=async source=>{
    temporary=source
    controller.abort()
    return new Blob()
  }
  await run(retry,controller.signal)
  check('Cancellation frees a transient RAW',retry[0].status==='Stopped'&&released(temporary))
  ctx.exportImage=async source=>{
    temporary=source
    throw Error('Injected export failure')
  }
  await run(retry)
  check('A failed encoder frees its frame',retry[0].status==='Failed'&&released(temporary))
  ctx.exportImage=renderer.exportImage
  await run(retry)
  check('Retry develops the same original again',retry[0].status==='Ready'&&jobs[1].crc===retry[0].crc)

  ctx.photo=photo
  ctx.fullSource=()=>legacy
  ctx.exportImage=async (source,settings,opts)=>{
    temporary=source
    return renderer.exportImage(source,settings,opts)
  }
  const wide=batchJobs([photo],'{n}','png')
  await run(wide,undefined,{...options,colorSpace:'display-p3'})
  check('Legacy P3 development releases only the new wide frame',
    wide[0].status==='Ready'&&temporary!==legacy&&temporary.colorSpace==='display-p3'&&
    released(temporary)&&legacy.width&&legacy.raw16.length)
}
