import test from 'node:test'
import assert from 'node:assert/strict'
import { persistenceStatus, requestPersistence, storageSpace } from '../lib/storage.js'

test('checking storage never requests persistent access', async () => {
  let requests=0
  const storage={
    persisted:async()=>false,
    estimate:async()=>({usage:25,quota:100}),
    persist:async()=>{requests++;return true},
  }
  assert.equal(await persistenceStatus(storage),'best-effort')
  assert.deepEqual(await storageSpace(storage),{usage:25,available:75})
  assert.equal(requests,0)
  const decision=requestPersistence(storage)
  assert.equal(requests,1,'call persist during the click, without awaiting a prior check')
  assert.equal(await decision,'persistent')
  storage.persisted=async()=>true
  assert.equal(await persistenceStatus(storage),'persistent')
  assert.equal(requests,1)
})

test('missing APIs, blocked checks, refusals and failed requests stay distinct', async () => {
  const blocked=()=>{throw new TypeError('Storage blocked')}
  assert.equal(await persistenceStatus(undefined),'unavailable')
  assert.equal(await requestPersistence({}),'unavailable')
  assert.equal(await persistenceStatus({persist:async()=>true}),'unknown')
  assert.equal(await persistenceStatus({persisted:blocked}),'unknown')
  assert.equal(await persistenceStatus({persisted:async()=>'true'}),'unknown')
  assert.equal(await requestPersistence({persist:async()=>false}),'declined')
  assert.equal(await requestPersistence({persist:blocked}),'failed')
  assert.equal(await requestPersistence({persist:async()=>blocked()}),'failed')
  assert.equal(await requestPersistence({persist:async()=>undefined}),'failed')
})

test('quota estimates report known usage, clamp overshoot and leave missing limits unknown', async () => {
  const read=(usage,quota)=>storageSpace({estimate:async()=>({usage,quota})})
  assert.deepEqual(await read(0,0),{usage:0,available:0})
  assert.deepEqual(await read(15,10),{usage:15,available:0})
  for (const quota of [undefined,-1,Infinity,NaN]) {
    assert.deepEqual(await read(20,quota),{usage:20,available:null})
  }
  for (const usage of [null,-1,'12',Infinity,NaN]) assert.equal(await read(usage,100),null)
  assert.equal(await storageSpace(null),null)
  assert.equal(await storageSpace({estimate:async()=>{throw Error('Storage blocked')}}),null)
})
