import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildProof,proofGrid,proofInput,validateProfile} from '../lib/proof.js'
import {checkPatch,proofDetails} from '../lib/proof-sheet.js'
import {outputProfile} from '../lib/output-profile.js'
import {srgb} from '../assets/profiles/srgb.js'

const wasm=readFileSync(new URL('../assets/proof/lcms.wasm',import.meta.url))

test('An ICC profile must match its role, size and tag directory',()=>{
  assert.equal(validateProfile(srgb,true),'RGB')
  assert.throws(()=>validateProfile(srgb),/printer/)
  assert.throws(()=>validateProfile(srgb.slice(0,-1),true),/incomplete/)
  const bad=srgb.slice()
  new DataView(bad.buffer).setUint32(136,bad.length+1)
  assert.throws(()=>validateProfile(bad,true),/truncated/)
  assert.throws(()=>validateProfile(new Uint8Array()),/incomplete/)
})

test('Little CMS runs locally in WebAssembly on an RGB display profile',async()=>{
  const rgb=Uint8Array.of(1,1,1,64,64,64,128,128,128,255,255,255)
  const result=await buildProof(wasm,srgb,{monitor:true},rgb)
  assert.equal(result.length,16)
  for(let i=0;i<4;i++){
    assert.equal(result[i*4+3],0)
    for(let j=0;j<3;j++) assert.ok(Math.abs(result[i*4+j]-rgb[i*3+j])<=1)
  }
})

test('Proof texture byte knots invert to exact indices including near 128',()=>{
  const data=proofGrid()
  assert.equal(data.byteLength,65**3*3)
  for(let i=0;i<65;i++){
    const code=data[3*i]
    const index=(code+Math.min(1,Math.max(0,(code-128)/3)))/4
    assert.equal(index,i)
    assert.equal(data[3*i*65+1],code)
    assert.equal(data[3*i*65*65+2],code)
  }
})

test('A Display P3 proof keeps deep values outside sRGB and differentiates a monitor alarm',async()=>{
  assert.equal(proofInput(true),'display-p3')
  assert.equal(proofInput(true,true),'srgb')
  assert.equal(proofInput(false),'srgb')
  const p3=await outputProfile('display-p3')
  const rgb=Uint16Array.of(22886,59396,22882,65535,0,65535,0,65535,0,22887,59396,22882)
  const options={monitor:true,inputSpace:'display-p3'}
  const proof=await buildProof(wasm,p3,options,rgb)
  assert.ok(proof instanceof Uint16Array)
  assert.deepEqual(Array.from(proof),[22886,59396,22882,0,65535,0,65535,0,0,65535,0,0,22887,59396,22882,0])
  const display=await buildProof(wasm,srgb,options,rgb)
  assert.equal(display[3],21845)
  assert.notEqual(display[0],rgb[0])
  await assert.rejects(buildProof(wasm,p3,{...options,inputSpace:'adobe-rgb'},rgb),/input space/)
  await assert.rejects(buildProof(wasm,p3,{...options,bitDepth:8},rgb),/samples/)
  await assert.rejects(buildProof(wasm,p3,options,rgb.subarray(1)),/samples/)
  assert.throws(()=>proofGrid(12),/8-bit or 16-bit/)
})

test('All 16-bit proof lattice knots invert exactly on both sides of mid-gray',()=>{
  const data=proofGrid(16)
  assert.equal(data.byteLength,65**3*6)
  for (let i=0;i<65;i++) {
    const code=data[3*i]
    assert.equal((code+Math.min(1,Math.max(0,(code-32768)/1023)))/1024,i)
    assert.equal(data[3*i*65+1],code)
    assert.equal(data[3*i*65*65+2],code)
  }
})

test('Print check preserves the active revision, cropped dimensions and proof settings',()=>{
  const photo={name:'Laguna.tif',width:3000,height:2400,data:{cursor:1,history:[{}, {label:'Crop'}]}}
  const proof={file:{name:'Rag.icc'},space:'CMYK',hash:'a1',monitorHash:'b2',
    options:{inputSpace:'display-p3',bpc:false,paper:true,intent:0,display:{name:'Monitor.icm'}}}
  const info=Object.fromEntries(proofDetails(photo,{rotation:90,crop:{w:.5,h:.7}},proof))
  assert.deepEqual(info,{
    Photo:'Laguna.tif',Revision:'2 · Crop',Crop:'1200 × 2100 px','Proof input':'Display P3',
    'Output profile':'Rag.icc','Printer space':'CMYK',Intent:'Perceptual','Black point compensation':'Off',
    'Simulate paper white':'On','Monitor gamut check':'Monitor.icm','Printer ICC SHA-256':'a1','Monitor ICC SHA-256':'b2',
  })
})

test('Print check uses complete CIELAB triplets, preserves pending measurements and rejects bad input',()=>{
  const ref={name:'  Test  ',target:['50','2.6772','-79.7751'],measured:['50','0','-82.7485']}
  const result=checkPatch(ref)
  assert.equal(result.name,'Test')
  assert.equal(result.delta.toFixed(4),'2.0425')
  assert.equal(checkPatch({...ref,measured:['','','']}).delta,null)
  assert.equal(checkPatch({...ref,measured:ref.target}).delta,0)
  for(const measured of [['','0','0'],['4','NaN','0'],['4','0'],['101','0','0'],['-1','0','0']])
    assert.throws(()=>checkPatch({...ref,measured}),/together|coordinates|between/)
})
