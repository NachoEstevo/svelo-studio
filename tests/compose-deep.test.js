import test from 'node:test'
import assert from 'node:assert/strict'
import {createLayer,packComposition,readComposition} from '../lib/compose/document.js'
import {createPng16} from '../lib/png16.js'
import {readRow,readRows} from './read-png.js'
import {renderDeep} from '../render/compose/deep-render.js'
import {deepLimit,exportDeep} from '../render/compose/deep.js'
import {developedAsset} from '../ui/compose/media.js'

async function png(width,height,samples,space='srgb'){
  const encoder=createPng16(width,height,space)
  await encoder.write({x:0,y:0,w:width,h:height},new Uint16Array(samples))
  return encoder.finish()
}
const stack=(...layers)=>({layers,activeId:layers[0].id,width:layers[0].width,height:layers[0].height})
const fill=(color,opts)=>createLayer('fill',{color,...opts})
const image=(asset,opts)=>createLayer('image',{asset,...opts})
const row=async(doc,options)=>readRow(await renderDeep(doc,options),doc.width,0,options?.colorSpace==='display-p3')
const code=x=>Math.round(65535*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055))

test('Develop snapshots retain high-depth sources and their working space',async()=>{
  for(const [process,depth,space] of [['rgb16',16,'srgb'],['p3-16',16,'display-p3'],['scene',16,'display-p3'],
    ['p3',16,'display-p3'],[undefined,8,'srgb']]){
    const photo={data:{process}}
    const options=await developedAsset({photo,exportPhoto:o=>o},photo)
    assert.equal(options.type,'image/png')
    assert.equal(options.bitDepth??8,depth)
    assert.equal(options.colorSpace??'srgb',space)
  }
})

test('all 65,536 codes and soft alpha survive native P3 export, archive and band boundaries',async()=>{
  const width=1024,height=129
  const samples=new Uint16Array(width*height*4)
  for(let i=0;i<samples.length/4;i++){
    samples[4*i]=i
    samples[4*i+1]=65535-i
    samples[4*i+2]=12345
    samples[4*i+3]=1+i%65535
  }
  const asset=await png(width,height,samples,'display-p3')
  const doc=await readComposition(await packComposition(stack(image(asset,{width,height}))))
  const progress=[]
  const output=await renderDeep(doc,{colorSpace:'display-p3',onProgress:n=>progress.push(n)})
  const rows=await readRows(output,width,Array.from({length:height},(_,i)=>i),true)
  for(const [y,result] of rows)assert.deepEqual(result,samples.subarray(4*y*width,4*(y+1)*width))
  assert.equal(progress.at(-1),1)
  assert.ok(progress.length>=4)
})

test('multi-layer wedge blends in linear light and preserves thousands of distinct levels',async()=>{
  const width=4096,samples=new Uint16Array(width*4)
  for(let i=0;i<width;i++)samples.set([16*i,0,65535,65535],4*i)
  const asset=await png(width,1,samples)
  const result=await row(stack(image(asset,{width}),fill('#000000',{width,opacity:.5})))
  const reds=result.filter((_,i)=>i%4===0)
  assert.equal(new Set(reds).size,width)
  assert.equal(result[2],code(.5))
  for(let i=0;i<width;i++){
    const x=16*i/65535
    const value=x<=.04045?x/12.92:((x+.055)/1.055)**2.4
    assert.ok(Math.abs(reds[i]-code(value/2))<=1)
  }
})

test('P3 delivery transforms sRGB primaries, preserving alpha and soft masks',async()=>{
  const mask=await png(1,1,[123,456,789,43210])
  const output=await row(stack(fill('#ff0000',{mask})),{colorSpace:'display-p3'})
  assert.deepEqual(output,[code(.822461969),code(.033194199),code(.017082631),43210])
  const p3=await png(1,1,output,'display-p3')
  const result=await row(stack(image(p3)))
  assert.ok(result[0]>=65534&&result[1]<=1&&result[2]<=1)
  assert.equal(result[3],43210)
})

test('nested group opacity applies once after clipping, blending and adjustment',async()=>{
  const group={id:'one',name:'One',opacity:.5,visible:true,blend:'source-over'}
  const folders=[group,{...group,id:'two'}]
  const base=fill('#ff0000',{folders,opacity:.5})
  const clip=fill('#00ff00',{folders,clipTo:base.id,blend:'screen'})
  const adjust=createLayer('adjustment',{folders,brightness:-100,opacity:.5})
  const doc=stack(fill('#0000ff',{folders}),base,clip,adjust)
  const result=await row(doc)
  assert.deepEqual(result,[code(.25),code(.25),code(.25),16384])
})

test('resizing filters premultiplied colors and applies layer transforms',async()=>{
  const asset=await png(2,1,[65535,0,0,0,0,0,12345,65535])
  const doc=stack(image(asset,{width:2,flipX:true}))
  assert.deepEqual(await row(doc),[0,0,12345,65535,0,0,0,0])
  const result=await readRow(await renderDeep(doc,{maxEdge:1}),1,0)
  assert.deepEqual(result,[0,0,12345,32768])
})

test('masked adjustments use only mask alpha, preserve coverage and respect offset bounds',async()=>{
  const mask=await png(3,1,[65535,65535,65535,0,0,0,0,32768,0,0,0,65535])
  const base=fill('#ffffff',{width:4,opacity:.25})
  const adjust=opts=>createLayer('adjustment',{width:3,x:2.5,mask,opacity:.5,...opts})
  assert.deepEqual(await row(stack(base,adjust({}))),await row(stack(base)))
  const result=await row(stack(base,adjust({brightness:-100})))
  assert.deepEqual(result.filter((_,i)=>i%4===3),[16384,16384,16384,16384])
  assert.deepEqual(result.filter((_,i)=>i%4===0),[65535,65535,code(1-16384/65535),code(.5)])
})

test('unsupported visible effects and invalid PNG16 fail explicitly, hidden content stays hidden',async()=>{
  const hidden={id:'hidden',name:'Hidden',opacity:1,visible:false,blend:'hue'}
  assert.equal(deepLimit(stack(createLayer('text',{folders:[hidden]}))),'')
  assert.match(deepLimit(stack(createLayer('text'))),/text/)
  assert.match(deepLimit(stack(fill('#ffffff',{blur:1}))),/blur/)
  assert.match(deepLimit(stack(fill('#ffffff',{folders:[{...hidden,visible:true}]}))),/hue/)
  assert.match(deepLimit(stack(fill('#ffffff',{width:10000,height:10000}))),/64 MP/)
  const bytes=new Uint8Array(await (await png(1,1,[20,30,40,50])).arrayBuffer())
  bytes[31]^=1
  await assert.rejects(renderDeep(stack(image(new Blob([bytes],{type:'image/png'})))),/checksum/)
  await assert.rejects(exportDeep(stack(fill('#ffffff')),{signal:AbortSignal.abort()}),{name:'AbortError'})
})
