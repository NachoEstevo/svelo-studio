import test from 'node:test'
import assert from 'node:assert/strict'
import {refinement} from '../lib/refine.js'

test('RAF export joins the current development and can never receive a preview',async()=>{
  const master={scene:{}},published=[],labels=[]
  let calls=0
  const job=refinement(async()=>++calls===1?{scene:{},rawPreview:true}:master,
    image=>published.push(image),label=>labels.push(label))
  await assert.rejects(job.full(),/quality/)
  const [one,two]=await Promise.all([job.full(),job.full()])
  assert.equal(one,master)
  assert.equal(one,two)
  assert.equal(calls,2)
  assert.deepEqual(published,[master])
  assert.deepEqual(labels,['Refining…','Preview only','Refining…',''])
})

test('a stale RAW cannot replace a newly selected image even if its decoder finishes',async()=>{
  const job=refinement(async()=>({scene:{}}),()=>assert.fail('stale preview'),label=>assert.equal(label,'Refining…'))
  job.cancel()
  await assert.rejects(job.full(),{name:'AbortError'})
})

test('stopping a batch does not cancel the active RAF development',async()=>{
  const {runBatch,batchJobs}=await import('../lib/project-batch.js')
  const photo={name:'Luma.RAF',id:'one'}
  const master={scene:{}}
  const {promise,resolve}=Promise.withResolvers()
  const job=refinement(async()=>promise,()=>{},()=>{})
  const queue=batchJobs([photo],'{name}','png16')
  let renders=0
  const ctx={photo,scene:{},fullSource:job.full,exportImage:async source=>{
    assert.equal(source,master)
    renders++
    return new Blob(['png16'])
  }}
  const controller=new AbortController()
  const batch=runBatch(ctx,queue,{},controller.signal,()=>{})
  controller.abort()
  await batch
  assert.equal(queue[0].status,'Stopped')
  assert.equal(renders,0)
  resolve(master)
  await runBatch(ctx,queue,{},new AbortController().signal,()=>{})
  assert.equal(queue[0].status,'Ready')
  assert.equal(renders,1)
})
