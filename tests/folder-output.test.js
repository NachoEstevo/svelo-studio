import {test} from 'node:test'
import assert from 'node:assert/strict'
import {saveToFolder} from '../lib/folder-output.js'
import {batchJobs,runBatch,exportBase} from '../lib/project-batch.js'

function destination(entries) {
  return {async getFileHandle(name,{create}={}) {
    if (entries.get(name)==='folder') throw new DOMException('','TypeMismatchError')
    if (!create&&!entries.has(name)) throw new DOMException('','NotFoundError')
    if (create) entries.set(name,new Blob())
    return {
      async getFile() {return entries.get(name)},
      async createWritable(){
        let data
        return {
          async write(blob) {data=blob},
          async abort(){},
          async close() {entries.set(name,data)}
        }
      }
    }
  }}
}

test('Folder exports skip originals, empty files and directories, and sanitize single photo names',async()=>{
  const entries=new Map([['A.jpg',new Blob(['keep'])],['A (2).jpg',new Blob()],['A (3).jpg','folder']])
  const dir=destination(entries)
  assert.equal(await saveToFolder(dir,'A.jpg',new Blob(['new'])),'A (4).jpg')
  assert.equal(await entries.get('A.jpg').text(),'keep')
  assert.equal(entries.get('A (2).jpg').size,0)
  assert.equal(await entries.get('A (4).jpg').text(),'new')
  assert.equal(exportBase('../a:b'),'-a-b')
  await assert.rejects(saveToFolder(dir,'../a.jpg',new Blob()),/Invalid/)
  await assert.rejects(saveToFolder(dir,'drop.jpg',new Blob(),AbortSignal.abort()),{name:'AbortError'})
  assert.equal(entries.size,4)
})

test('An interrupted folder batch releases completed renders and resumes only failed files',async()=>{
  const photo={id:'a',name:'Sky.tif',width:50,height:40}
  const jobs=batchJobs([photo,photo],'{n}','tiff16')
  const entries=new Map([['001.tiff',new Blob(['keep'])]])
  const dir=destination(entries)
  const ctx={photo,fullSource:()=>({}),exportImage:async()=>new Blob(['export'])}
  const run=(signal,progress)=>runBatch(ctx,jobs,{type:'image/tiff'},signal,progress,null,dir)
  const controller=new AbortController()
  await run(controller.signal,job=>{if(job.saved) controller.abort()})
  assert.equal(jobs[0].name,'001 (2).tiff')
  assert.equal(jobs[0].blob,undefined)
  assert.equal(jobs[1].status,'Waiting')
  await run(new AbortController().signal,()=>{})
  assert.equal(entries.size,3)
  assert.equal(await entries.get('002.tiff').text(),'export')
})

test('Denied folder access never creates or replaces a file',async()=>{
  let attempted=false
  const dir={async getFileHandle(name,opts) {
    attempted||=!!opts?.create
    throw new DOMException('Denied','NotAllowedError')
  }}
  await assert.rejects(saveToFolder(dir,'a.jpg',new Blob()),/Denied/)
  assert.equal(attempted,false)
})
