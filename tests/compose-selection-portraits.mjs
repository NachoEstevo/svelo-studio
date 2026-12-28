// Opt-in benchmark. Point COCO_PHOTOS to the local validation photos listed
// in docs/face-check/probes.js. No originals are stored or hosted by the app.
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import probes from '../docs/face-check/probes.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const folder=process.env.COCO_PHOTOS
if(!folder)throw Error('Set COCO_PHOTOS to the local val2017 JPEG folder. See docs/face-check/README.md.')
const photos=probes.filter(row=>row.id)

async function compare({row,url}){
  const {selectObject}=await import('/lib/compose/selection.js')
  const {autoMaskCanvas}=await import('/lib/subject.js')
  const decoded=await createImageBitmap(await (await fetch(url)).blob())
  // Compare exactly the same raster. Some decoders change the first resized
  // JPEG read by a few levels after the full-resolution decode completes.
  const source=document.createElement('canvas')
  source.width=decoded.width
  source.height=decoded.height
  source.getContext('2d',{willReadFrequently:true}).drawImage(decoded,0,0)
  decoded.close()
  const {width,height}=source
  if(width!==row.width||height!==row.height)throw Error('Unexpected photo size')
  const point={x:(row.cheek[0]+.5)/width,y:(row.cheek[1]+.5)/height}
  const read=c=>c.getContext('2d').getImageData(0,0,width,height).data
  const mean=(a,[x,y])=>{
    let sum=0
    for(let j=y-3;j<=y+3;j++)for(let i=x-3;i<=x+3;i++)sum+=a[4*(j*width+i)+3]
    return sum/49
  }
  async function check(kind,point){
    const measure=async task=>{
      const t=performance.now()
      try{
        const c=await task()
        return {time:performance.now()-t,pixels:read(c)}
      }catch(error){
        if(!/^(Click on a cheek|No clear selection)/.test(error.message))throw error
        return {miss:error.message}
      }
    }
    const alpha=await measure(()=>selectObject(source,kind,point))
    const gray=await measure(()=>autoMaskCanvas(source,kind,point,null,null,false))
    if(alpha.miss!==gray.miss)throw Error('Different rejection on '+row.id+' '+kind)
    if(alpha.miss)return null
    const a=alpha.pixels,b=gray.pixels
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i+3]-b[i])>1)throw Error('Mask mismatch on '+row.id+' '+kind+' at '+(i/4)+': '+a[i+3]+' vs '+b[i])
    }
    return {
      time:alpha.time,reference:gray.time,
      cheek:mean(a,row.cheek),control:mean(a,row.control),person:row.person&&mean(a,row.person)
    }
  }
  try{
    const face=await check('face',point)
    return {id:row.id,face,skin:face?await check('skin'):null}
  }finally{source.width=source.height=0}
}

function median(times){
  const sorted=times.toSorted((a,b)=>a-b)
  return Math.round(sorted[Math.floor(sorted.length/2)])
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage(),results=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  try{
    await page.goto(origin+'/tests/mask-corpus.html')
    for(const row of photos){
      const path=join(folder,String(row.id).padStart(12,'0')+'.jpg')
      const bytes=await readFile(path)
      assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256,path)
      results.push(await page.evaluate(compare,{row,url:'data:image/jpeg;base64,'+bytes.toString('base64')}))
    }
    const faces=results.filter(r=>r.face),skins=results.filter(r=>r.skin)
    const other=faces.filter(r=>r.face.person!==undefined)
    console.log(engine,browser.version(),{
      total:photos.length,accepted:faces.length,skin:skins.length,other:other.length,
      rejected:results.filter(r=>!r.face).map(r=>r.id),
      weakCheek:faces.filter(r=>r.face.cheek<128).map(r=>r.id),
      leakedControl:faces.filter(r=>r.face.control>=128).map(r=>r.id),
      leakedOther:other.filter(r=>r.face.person>=128).map(r=>r.id),
      faceMs:median(faces.map(r=>r.face.time)),cachedSkinMs:median(skins.map(r=>r.skin.time)),
      referenceSkinMs:median(skins.map(r=>r.skin.reference))
    })
    assert.ok(faces.length>=60&&skins.length>=60,'Many known portrait selections failed')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
