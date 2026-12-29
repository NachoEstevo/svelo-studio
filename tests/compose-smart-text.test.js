import test from 'node:test'
import assert from 'node:assert/strict'
import {digest} from '../lib/fingerprint.js'
import {snapshot} from '../lib/compose/document-layer.js'
import {activeLayer,addLayer,convertSmartText,createDocument,createHistory,createLayer,detachSmartText,
  duplicateLayer,packComposition,readComposition,removeLayer,selectLayer,updateLayer} from '../lib/compose/document.js'

const base=createDocument(createLayer('fill',{id:'paper',width:640,height:480}))
const plain=addLayer(base,createLayer('text',{id:'title',text:'Kyoto',style:{strokeWidth:2}}))
const linked=convertSmartText(plain)
const pair=duplicateLayer(linked,'title')
const copy=pair.activeId

test('Conversion is explicit and plain duplicates and detached instances stay independent',()=>{
  assert.equal(convertSmartText(base),base)
  assert.equal(detachSmartText(plain),plain)
  assert.equal(convertSmartText(linked),linked)
  const locked=updateLayer(plain,'title',{locked:true})
  assert.equal(convertSmartText(locked),locked)
  assert.equal(updateLayer(plain,'title',{smartId:'other'}),plain)
  assert.equal(updateLayer(pair,copy,{smartId:null}),pair)
  assert.equal(activeLayer(duplicateLayer(plain,'title')).smartId,undefined)
  assert.ok(activeLayer(linked).smartId)
  assert.equal(activeLayer(pair).smartId,activeLayer(linked).smartId)
  const separate=detachSmartText(pair)
  assert.equal(Object.hasOwn(activeLayer(separate),'smartId'),false)
  assert.equal(updateLayer(separate,copy,{text:'Osaka'}).layers[1],pair.layers[1])
  assert.notEqual(activeLayer(convertSmartText(separate)).smartId,activeLayer(pair).smartId)
  const survivor=removeLayer(pair,'title')
  assert.equal(activeLayer(survivor).smartId,activeLayer(pair).smartId)
  assert.equal(activeLayer(updateLayer(survivor,copy,{text:'Osaka'})).text,'Osaka')
})

test('A shared edit is one undo step and only changes the source fields of siblings',()=>{
  const mask=new Blob(['mask'],{type:'image/png'})
  const local=updateLayer(pair,'title',{visible:false,mask,blur:3,x:35,scale:2,brightness:10,opacity:.2,locked:true})
  assert.equal(local.layers[2],pair.layers[2])
  assert.equal(updateLayer(local,'title',{text:'blocked'}),local)
  const selected=selectLayer(local,'title')
  assert.equal(detachSmartText(selected),selected)
  const history=createHistory(local)
  const source={text:'京都\n2027',font:'Noto Sans',weight:600,inkBounds:true,size:64,
    tracking:2,lineHeight:1.4,align:'right',color:'#ff00aa',style:{shadowOpacity:.6}}
  const next=history.commit(updateLayer(local,copy,{...source,x:95,opacity:.4,blur:4}),'Edit source')
  assert.equal(next.layers[0],base.layers[0])
  assert.deepEqual(next.layers[1],{...local.layers[1],...source,style:{...local.layers[1].style,...source.style}})
  assert.deepEqual(next.layers[2],{...local.layers[2],...source,style:next.layers[1].style,x:95,opacity:.4,blur:4})
  assert.ok(Object.isFrozen(next.layers[1].style))
  assert.equal(history.undo(),local)
  assert.throws(()=>updateLayer(local,copy,{style:{strokeWidth:-1}}))
  assert.equal(history.redo(),next)
  const cleared=updateLayer(next,copy,{style:null})
  assert.equal(cleared.layers[1].style,null)
  assert.equal(cleared.layers[2].style,null)
})

test('Project round trips retain independent plain layers and linked edits across multiple sources',async()=>{
  const legacy=await readComposition(await packComposition(plain))
  assert.deepEqual(legacy,plain)
  assert.ok(!Object.hasOwn(activeLayer(legacy),'smartId'))
  const more=convertSmartText(addLayer(pair,createLayer('text',{id:'other',text:'Kyoto'})))
  const restored=await readComposition(await packComposition(duplicateLayer(more,'other')))
  const next=updateLayer(restored,'title',{text:'Shared'})
  assert.deepEqual(next.layers.slice(1).map(l=>l.text),['Shared','Shared','Kyoto','Kyoto'])
  assert.equal(next.layers[3],restored.layers[3])
  assert.equal(next.layers[4],restored.layers[4])
  assert.deepEqual(await readComposition(await packComposition(next)),next)
})

test('Snapshots and checksummed archives reject invalid IDs, collisions and conflicting source payloads',async()=>{
  for(const smartId of [null,undefined,3,'','bad id','x'.repeat(129),'title']){
    assert.throws(()=>createLayer('text',{id:'title',smartId}),/Smart Text/)
  }
  assert.throws(()=>createLayer('fill',{smartId:'source'}),/Smart Text/)
  const file=await packComposition(pair)
  const header=await file.slice(0,44).arrayBuffer()
  const manifest=await file.slice(44).text()
  for(const change of [
    layers=>{layers[2].text='Other'},
    layers=>{layers[2].style.shadowOpacity=.1},
    layers=>{layers[2].smartId='paper'},
    layers=>{layers[0].folders=[{id:layers[1].smartId,name:'Folder',opacity:1,blend:'source-over',visible:true}]}
  ]){
    const data=JSON.parse(manifest)
    change(data.state.layers)
    assert.throws(()=>snapshot(data.state),/Smart Text/)
    const bytes=new TextEncoder().encode(JSON.stringify(data))
    new DataView(header).setUint32(8,bytes.length,true)
    new Uint8Array(header).set(await digest(bytes),12)
    await assert.rejects(readComposition(new Blob([header,bytes])),/Smart Text/)
  }
})
