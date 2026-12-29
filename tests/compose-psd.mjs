import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {srgb} from '../assets/profiles/srgb.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const base=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)+'/'

// Read section lengths and planar samples independently of the encoder.
function parse(bytes){
  const str=(i,n)=>bytes.toString('ascii',i,i+n)
  const u32=i=>bytes.readUInt32BE(i)
  assert.equal(str(0,4),'8BPS')
  assert.equal(bytes.readUInt16BE(4),1)
  assert.equal(bytes.readUInt16BE(12),4)
  const width=u32(18),height=u32(14)
  assert.equal(bytes.readUInt16BE(22),8)
  assert.equal(bytes.readUInt16BE(24),3)
  let p=30+u32(26)
  assert.equal(u32(p),12+srgb.length)
  assert.equal(str(p+4,4),'8BIM')
  assert.equal(bytes.readUInt16BE(p+8),1039)
  assert.equal(bytes.readUInt16BE(p+10),0)
  assert.equal(u32(p+12),srgb.length)
  assert.deepEqual(bytes.subarray(p+16,p+16+srgb.length),Buffer.from(srgb))
  p+=4+u32(p)
  const end=p+4+u32(p)
  p+=4
  const layersEnd=p+4+u32(p)
  p+=4
  const count=-bytes.readInt16BE(p)
  p+=2
  assert.ok(count>0)
  const layers=[]
  for(let i=0;i<count;i++){
    const size=(u32(p+8)-u32(p))*(u32(p+12)-u32(p+4))
    assert.equal(bytes.readUInt16BE(p+16),4)
    p+=18
    for(const c of [0,1,2,-1]){
      assert.equal(bytes.readInt16BE(p),c)
      assert.equal(u32(p+2),size+2+(size&1))
      p+=6
    }
    assert.equal(str(p,4),'8BIM')
    const blend=str(p+4,4),opacity=bytes[p+8]
    const next=p+16+u32(p+12)
    p+=24
    p+=(bytes[p]+4)&~3
    assert.equal(str(p,8),'8BIMluni')
    const name=Buffer.from(bytes.subarray(p+16,p+16+2*u32(p+12))).swap16().toString('utf16le')
    assert.equal(p+12+u32(p+8),next)
    layers.push({size,blend,opacity,name,channels:[]})
    p=next
  }
  for(const layer of layers)for(let c=0;c<4;c++){
    assert.equal(bytes.readUInt16BE(p),0)
    layer.channels.push(bytes.subarray(p+2,p+2+layer.size))
    p+=2+layer.size+(layer.size&1)
  }
  assert.equal(p,layersEnd)
  assert.equal(p+4+u32(p),end)
  assert.equal(bytes.readUInt16BE(end),0)
  const merged=bytes.subarray(end+2)
  assert.equal(merged.length,4*width*height)
  return {width,height,layers,merged}
}

async function complex(page){
  const {file,preview,aborted,limited}=await page.evaluate(async()=>{
    const {exportPsd}=await import('/render/compose/psd.js')
    const {createCompositor}=await import('/render/compose/index.js')
    const {createLayer}=await import('/lib/compose/document.js')
    const width=25,height=17
    const group={name:'京都 🌿',id:'group',visible:true,opacity:.5,blend:'multiply'}
    const fill=options=>createLayer('fill',{width,height,...options})
    const base=fill({color:'#ff0000',width:10,folders:[group]})
    const layers=[fill({color:'#008080',height:10}),createLayer('adjustment',{brightness:10}),
      base,fill({color:'#00ff00',clipTo:base.id,folders:[group]}),fill({visible:false}),
      fill({width:3,color:'#101112',opacity:.25,blend:'screen',name:'Top'})]
    const doc={width,height,layers}
    const sources=new Map(),canvas=document.createElement('canvas')
    const renderer=createCompositor(canvas,{colorSpace:'srgb'})
    renderer.draw(doc,sources)
    const preview=Array.from(canvas.getContext('2d').getImageData(0,0,width,height).data)
    renderer.dispose()
    const file=Array.from(new Uint8Array(await (await exportPsd(doc,sources)).arrayBuffer()))
    const controller=new AbortController()
    const aborted=await exportPsd(doc,sources,{signal:controller.signal,onProgress:()=>controller.abort()})
      .catch(e=>e.name)
    const limited=await exportPsd({width:10000,height:10000,layers:[fill({width:10000,height:10000})]},sources)
      .catch(e=>e.message)
    return {file,preview,aborted,limited}
  })
  assert.equal(aborted,'AbortError')
  assert.match(limited,/512 MiB/)
  const {layers,merged,width,height}=parse(Buffer.from(file))
  assert.deepEqual(layers.map(l=>[l.name,l.opacity,l.blend]),[
    ['Adjustment (merged)',255,'norm'],['京都 🌿',128,'mul '],['Top',64,'scrn']])
  assert.deepEqual(layers[1].channels.map(c=>c[0]),[0,255,0,255])
  assert.equal(layers[1].channels[3][15],0)
  for(let i=0;i<width*height;i++){
    const a=preview[i*4+3]
    for(let c=0;c<4;c++){
      const value=c===3?a:Math.round(255+(preview[4*i+c]-255)*a/255)
      assert.ok(Math.abs(merged[c*width*height+i]-value)<=1)
    }
  }
}

for(const engine of ['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base+'?sample=1')
    await page.waitForSelector('#hist')
    await complex(page)
    await page.setInputFiles('#files','assets/photos/1-small.jpg')
    await page.waitForFunction(()=>document.querySelector('#filename').textContent==='1-small.jpg'&&document.querySelector('#busy').hidden)
    await page.click('#compose-open')
    await page.waitForSelector('.cp-layer')
    await page.click('#compose [data-cmd=fill]')
    await page.waitForFunction(()=>document.querySelectorAll('.cp-layer').length===2)
    await page.click('#compose [data-cmd=file]')
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#cp-save-psd')])
    assert.match(file.suggestedFilename(),/\.psd$/)
    const path=await file.path()
    const {layers,merged,width,height}=parse(await readFile(path))
    assert.equal(layers.length,2)
    assert.ok(layers[0].channels[0].some(n=>n!==0))
    assert.deepEqual([0,1,2,3].map(i=>merged[i*width*height]),[41,74,76,255])
    if(process.env.PSD_PYTHON){
      execFileSync(process.env.PSD_PYTHON,['-c',`
from PIL import Image
import sys
with Image.open(sys.argv[1]) as image:
    assert image.info['icc_profile'] == bytes.fromhex(sys.argv[2])
    assert image.n_frames == 2
    assert image.getpixel((0,0))[:3] == (41,74,76)
    image.seek(1)
    assert image.getpixel((0,0))[3] == 255
    image.seek(2)
    assert image.getpixel((0,0)) == (41,74,76,255)
`,path,Buffer.from(srgb).toString('hex')])
    }
    if(process.platform==='darwin'){
      const result=execFileSync('sips',['-g','pixelWidth','-g','pixelHeight','-g','format',path],{encoding:'utf8'})
      assert.ok(result.includes('pixelWidth: '+width)&&result.includes('pixelHeight: '+height)&&result.includes('format: psd'),result)
    }
    assert.deepEqual(errors,[])
    console.log('PASS',engine,width,height,'PSD download, sRGB ICC, layer records, alpha, Unicode, merged pixels, limits and cancellation')
  }finally{await browser.close()}
}
