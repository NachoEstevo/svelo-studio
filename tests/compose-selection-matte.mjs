// Local, opt-in portrait edge evaluation. Keep the PPM-100 originals and
// reference mattes outside the studio. See docs/compose-matte.md.
import {createRequire} from 'node:module'
import {readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const root=process.env.PPM100
if(!root)throw Error('Set PPM100 to the unpacked PPM-100 folder.')
const names=(await readdir(join(root,'image'))).filter(name=>name.endsWith('.jpg')).sort()
assert.equal(createHash('sha256').update(names.join('\n')).digest('hex'),
  'ba1c4b02b6947f72afc4532afd0cea237b542612ef20b6ee57193ff6925ffce8','Unexpected PPM-100 files')

// Coarse windows marked by eye on a source contact sheet before scoring.
// These include every silhouette edge in the window, including hats or skin.
const windows={
  0:[0,0,.58,.50],2:[.46,.15,.91,.43],4:[.17,.02,.62,.7],5:[0,0,.6,.72],9:[.02,0,.94,.76],
  10:[.25,0,.62,.41],13:[.39,0,.91,.68],18:[.58,0,1,.45],19:[.31,0,.92,.56],20:[.19,0,.92,.61],
  21:[.48,0,.88,.48],23:[.16,0,.74,.76],26:[.07,.03,.54,.52],28:[0,.04,.94,.60],
  30:[.16,0,.84,.5],34:[.2,0,.76,.6],35:[.2,.14,1,.84],39:[.12,0,.69,.52],
  40:[.27,.06,.7,.57],41:[0,0,.91,.8],45:[.08,0,.7,.48],48:[.43,0,.97,.46],
  51:[.3,.01,.76,.48],55:[0,0,.61,.45],56:[.42,.01,.88,.43],62:[.18,0,.94,.48],68:[.2,.03,.93,.48],
  71:[.12,0,.9,.7],73:[.1,0,.93,1],75:[.06,0,1,.66],77:[.31,0,.97,.56],
  86:[.17,.03,1,.7],87:[0,.06,.99,.66],88:[.2,0,.87,.48],89:[.12,0,.88,.74],
  92:[.04,0,.87,.88],98:[.33,.23,.81,.8],99:[.06,.2,.73,.58]
}

async function install(){
  const {selectObject}=await import('/lib/compose/selection.js')
  const {autoMaskCanvas}=await import('/lib/subject.js')
  const {selectionPixels}=await import('/lib/selection-source.js')
  const load=url=>fetch(url).then(r=>r.blob()).then(blob=>createImageBitmap(blob))
  let photo,target
  window.prepare=async(id,negative)=>{
    photo?.close()
    target?.close()
    if(negative){
      target=null
      photo=await load('/assets/photos/'+id+'.jpg')
    }else [photo,target]=await Promise.all([load('/fixture/image/'+id),load('/fixture/matte/'+id)])
  }
  window.score=async({region,control})=>{
    const start=performance.now()
    let mask,advice=false
    const showAdvice=()=>{advice=true}
    try{
      mask=control?await autoMaskCanvas(photo,'people',null,null,null,false,showAdvice):
        await selectObject(photo,'people',null,null,showAdvice)
    }catch(error){
      if(!error.message.startsWith('No clear selection'))throw error
      return null
    }
    const ms=performance.now()-start
    const {width:w,height:h}=mask
    const pixels=mask.getContext('2d').getImageData(0,0,w,h).data
    if(!target){
      let active=0
      for(let k=control?0:3;k<pixels.length;k+=4)if(pixels[k]>=128)active++
      return {percent:Number((100*active/(w*h)).toFixed(3)),advice}
    }
    const reference=selectionPixels(target,w,h)
    const rect=region?.map((v,i)=>Math.round(v*(i%2?h:w)))
    let mae=0,intersection=0,union=0,partial=0,missing=0,added=0,spill=0,cut=0,inside=0
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(y*w+x)*4
      const value=pixels[k+(control?0:3)],truth=reference[k]
      mae+=Math.abs(value-truth)
      if(truth>=128&&value>=128)intersection++
      if(truth>=128||value>=128)union++
      if(!rect||x<rect[0]||y<rect[1]||x>=rect[2]||y>=rect[3])continue
      inside++
      if(truth>=24&&truth<=231){
        partial++
        missing+=Math.max(0,truth-value)
        added+=Math.max(0,value-truth)
      }
      if(truth<=8)spill+=Math.max(0,value-truth)
      if(truth>=247)cut+=Math.max(0,truth-value)
    }
    const whole={iou:intersection/union,mae:mae/(w*h*255),ms,advice}
    if(!inside)return whole
    if(partial<25)throw Error('Too few soft boundary samples')
    return {...whole,partial,missing:missing/(partial*255),added:added/(partial*255),
      edge:(added+missing)/(partial*255),spill:spill/(inside*255),cut:cut/(inside*255)}
  }
}

function summary(rows,key){
  const results=rows.map(r=>r[key])
  const edges=results.filter(r=>r.partial)
  const times=results.map(r=>r.ms).sort((a,b)=>a-b)
  const mean=(k,items=results)=>Number((100*items.reduce((a,r)=>a+r[k],0)/items.length).toFixed(4))
  return {
    count:rows.length,windows:edges.length,mae:mean('mae'),iou:mean('iou'),
    edge:mean('edge',edges),missing:mean('missing',edges),added:mean('added',edges),
    spill:mean('spill',edges),cut:mean('cut',edges),medianMs:Math.round(times[Math.floor(times.length/2)]),
    p95Ms:Math.round(times[Math.ceil(times.length*.95)-1])
  }
}

for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  const page=await browser.newPage(),rows=[],errors=[]
  const tuning=!!process.env.TUNE
  page.on('pageerror',error=>errors.push(error.message))
  try{
    let control=false
    // Simulate an installation missing the optional guided fit. The control
    // uses Develop's uncached, opaque grayscale path. Compose reads alpha.
    await page.route('**/engine/matte.js',route=>control?
      route.fulfill({contentType:'text/javascript',body:'export function fitMatte(){throw Error("Unavailable")}'}):
      route.continue())
    await page.route('**/fixture/**',route=>{
      const [folder,id]=route.request().url().split('/').slice(-2)
      if(!['image','matte'].includes(folder)||!names[Number(id)])return route.abort()
      return route.fulfill({path:join(root,folder,names[Number(id)])})
    })
    await page.goto(origin+'/tests/mask-corpus.html')
    await page.evaluate(install)
    async function compare(id,negative){
      await page.evaluate(args=>window.prepare(...args),[id,negative])
      const row={id}
      for(const mode of (id%4<2?['control','people']:['people','control'])){
        control=mode==='control'
        row[mode]=await page.evaluate(args=>window.score(args),{region:windows[id],control})
      }
      return row
    }
    const falsePositives=[]
    for(const id of [1,2,3,6,7]){
      const row=await compare(id,true)
      assert.equal(!!row.people,!!row.control,'Different decision on sample '+id)
      if(row.people){
        assert.ok(row.control.advice&&row.people.advice,'No warning for landscape '+id)
        falsePositives.push([id,row.control.percent,row.people.percent])
      }
    }
    for(let id=tuning?0:1;id<100;id+=2){
      const row=await compare(id,false)
      assert.ok(row.control&&row.people,'Rejected portrait '+names[id])
      assert.ok(!row.control.advice&&!row.people.advice,'Unexpected warning for '+names[id])
      if(process.env.VERBOSE)console.log(JSON.stringify(row))
      rows.push(row)
    }
    const baseline=summary(rows,'control'),people=summary(rows,'people')
    const improved=k=>rows.filter(row=>row.people[k]<row.control[k]).length
    console.log(engine,browser.version(),tuning?'Development':'Evaluation',
      {lowerError:improved('mae'),lowerEdgeError:improved('edge'),falsePositives})
    console.table({baseline,people})
    assert.ok(people.edge<baseline.edge&&people.mae<baseline.mae,'Portrait accuracy regression')
    assert.ok(people.missing<baseline.missing&&people.added<baseline.added,'Unbalanced edge recovery')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
