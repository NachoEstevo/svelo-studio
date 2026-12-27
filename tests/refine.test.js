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
