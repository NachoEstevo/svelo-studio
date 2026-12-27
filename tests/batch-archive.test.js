import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32} from 'node:zlib'
import {checksum,zipChunkSize,zipDirectory,zipEntry,zipLength,zipPhotos} from '../lib/project-zip.js'
import {createBatchArchive,memoryZipLimit} from '../lib/batch-archive.js'
import {batchJobs,runBatch} from '../lib/project-batch.js'

const bytes=async blob=>Buffer.from(await blob.arrayBuffer())

test('A slow destination applies backpressure and cancellation stops reading the next ZIP block',async()=>{
  const payload=Buffer.alloc(2*zipChunkSize+103,73)
  let reads=0,pending=false
  const source={
    size:payload.length,
    slice(start,end) {
      assert.equal(pending,false)
      assert.ok(end-start<=zipChunkSize)
      reads++
      return new Blob([payload.subarray(start,end)])
    },
  }
  const sizes=[]
  const crc=await checksum(source,undefined,async (chunk,total)=>{
    pending=true
    sizes.push([chunk.length,total])
    await new Promise(resolve=>setImmediate(resolve))
    pending=false
  })
  assert.equal(crc,crc32(payload))
  assert.deepEqual(sizes,[[zipChunkSize,zipChunkSize],[zipChunkSize,zipChunkSize*2],[103,payload.length]])
  reads=0
  const controller=new AbortController()
  await assert.rejects(checksum(source,controller.signal,()=>controller.abort()),{name:'AbortError'})
  assert.equal(reads,1)
  await assert.rejects(checksum({size:20,slice:()=>new Blob(['short'])}),/completely/)
})

test('ZIP64 stores the 64-bit member offset and directory locator without allocating the payload',async()=>{
  const start=0x100000123
  const entry=zipEntry('旅.tiff',200,start,0xdeadc0de)
  const central=Buffer.from(entry.index)
  assert.equal(central.readUInt32LE(42),0xffffffff)
  assert.equal(central.readUInt16LE(30),12)
  assert.equal(central.readUInt16LE(central.length-12),1)
  assert.equal(central.readBigUInt64LE(central.length-8),BigInt(start))
  const directory=await bytes(zipDirectory([entry]))
  assert.equal(directory.length+entry.end,zipLength(entry.end,entry.index.length))
  const pos=entry.index.length
  assert.equal(directory.readUInt32LE(pos),0x06064b50)
  assert.equal(directory.readBigUInt64LE(pos+48),BigInt(entry.end))
  assert.equal(directory.readUInt32LE(pos+56),0x07064b50)
  assert.equal(directory.readBigUInt64LE(pos+64),BigInt(entry.end+pos))
  assert.equal(directory.readUInt32LE(pos+76),0x06054b50)
  assert.equal(directory.readUInt32LE(directory.length-6),0xffffffff)
  for (const name of ['../a.jpg','x\\bad.png','',String.fromCharCode(0),'a'.repeat(65536)])
    assert.throws(()=>zipEntry(name,1,0),/name/)
  assert.throws(()=>zipEntry('big.tiff',0xffffffff,0),/4 GiB/)
  assert.throws(()=>zipPhotos([]),/no completed/)
})

function setup(count,encode) {
  const photo={id:'test',name:'Día.tiff',rating:3,width:50,height:40}
  const jobs=batchJobs(Array(count).fill(photo),'{n}-{name}','tiff16')
  const ctx={photo,fullSource:()=>({}),exportImage:encode}
  const options={type:'image/tiff',bitDepth:16}
  return {jobs,run:(archive,signal=new AbortController().signal,update=()=>{})=>
    runBatch(ctx,jobs,options,signal,update,archive)}
}

test('Unavailable storage uses a bounded fallback, including directory bytes, before decoding the next TIFF',async()=>{
  assert.equal(memoryZipLimit,256*1048576)
  const denied={getDirectory:async()=>{throw Error('Private window')}}
  let calls=0
  const {jobs,run}=setup(3,async()=>new Blob([Buffer.alloc(12000,++calls)]))
  const archive=createBatchArchive(denied,24500)
  const {limit}=await run(archive)
  assert.match(limit,/MiB/)
  assert.equal(archive.streaming,false)
  assert.equal(calls,2)
  assert.equal(archive.count,2)
  assert.deepEqual(jobs.map(j=>j.status),['Ready','Ready','Waiting'])
  const first=archive.download()
  assert.ok(first.size<=archive.limit)
  const smaller=createBatchArchive(null,first.size-1)
  await smaller.begin()
  await smaller.add({name:jobs[0].name},jobs[0].blob,new AbortController().signal)
  assert.throws(()=>smaller.check(jobs[1].name,12000),{name:'BatchLimitError'})
  for (const job of jobs.slice(0,2)) {job.saved=true;delete job.blob}
  const next=createBatchArchive(null,24500)
  assert.equal((await run(next)).limit,'')
  assert.equal(next.count,1)
  assert.equal(calls,3)
  assert.equal((await bytes(next.download())).readUInt16LE(6),0x0800)
  await Promise.all([archive.remove(),next.remove(),smaller.remove()])
})

test('An oversized first photo explains the fallback cap without starting the renderer',async()=>{
  let calls=0
  const {jobs,run}=setup(1,async()=>{calls++})
  const archive=createBatchArchive(null,8000)
  await run(archive)
  assert.equal(calls,0)
  assert.equal(jobs[0].status,'Failed')
  assert.match(jobs[0].error,/individually/)
  assert.equal(archive.count,0)
})

test('Cancellation and render failure preserve completed images and retries never duplicate successes',async()=>{
  let calls=0
  const {jobs,run}=setup(4,async()=>{
    calls++
    if (calls===4) throw Error('Test source unavailable')
    return new Blob(['Image '+calls])
  })
  const archive=createBatchArchive(null)
  const stop=new AbortController()
  await run(archive,stop.signal,job=>{
    if (job===jobs[1]&&job.status==='Packing') stop.abort()
  })
  assert.deepEqual(jobs.map(j=>j.status),['Ready','Stopped','Waiting','Waiting'])
  assert.equal(archive.count,1)
  assert.equal(await jobs[0].blob.text(),'Image 1')
  await run(archive)
  assert.deepEqual(jobs.map(j=>j.status),['Ready','Ready','Failed','Ready'])
  assert.equal(archive.count,3)
  assert.equal(jobs[2].error,'Test source unavailable')
  await run(archive)
  assert.equal(archive.count,4)
  assert.equal(calls,6)
  assert.deepEqual(await Promise.all(jobs.map(j=>j.blob.text())),['Image 1','Image 3','Image 6','Image 5'])
  const zip=await bytes(archive.download())
  assert.equal(zip.readUInt16LE(zip.length-12),4)
  await archive.remove()
})
