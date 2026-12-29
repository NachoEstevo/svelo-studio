import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {digest} from '../lib/fingerprint.js'
import {assetSize} from '../lib/compose/archive.js'
import {paintSize} from '../lib/compose/document-paint.js'
import {createLayer,createDocument,createHistory,activeLayer,selectLayer,addLayer,moveLayer,
  duplicateLayer,updateLayer,removeLayer,resizeDocument,packComposition,readComposition} from '../lib/compose/document.js'

const jpeg=new Blob([await readFile(new URL('../assets/photos/1-small.jpg',import.meta.url))],{type:'image/jpeg'})
const mask=new Blob([await readFile(new URL('../assets/seta.png',import.meta.url))],{type:'image/png'})
const image=createLayer('image',{width:300,height:200,asset:jpeg,mask,id:'source',name:'Andes'})
const base=createDocument(image)
const addText=doc=>addLayer(doc,createLayer('text',{text:'山\nLa montaña',name:'Title',id:'title'}))

test('Immutable layer operations insert above the active layer and keep the original editable',()=>{
  const doc=addText(base)
  const selected=selectLayer(doc,'source')
  const copy=duplicateLayer(selected,'source')
  assert.equal(copy.layers.length,3)
  assert.equal(activeLayer(copy),copy.layers[1])
  assert.equal(activeLayer(copy).asset,jpeg)
  assert.equal(activeLayer(copy).mask,mask)
  assert.notEqual(activeLayer(copy).id,image.id)
  assert.equal(copy.layers[0],image)
  assert.equal(copy.layers[2],activeLayer(doc))
  assert.throws(()=>{copy.layers[1].name='Mutated'})
  const changed=updateLayer(copy,copy.activeId,{scale:1.25,flipY:true,mask:null})
  assert.equal(changed.layers[0].mask,mask)
  assert.equal(activeLayer(changed).mask,null)
  const moved=moveLayer(changed,changed.activeId,2)
  assert.equal(activeLayer(moved),moved.layers[2])
  assert.equal(removeLayer(moved,moved.activeId).activeId,'title')
  assert.equal(removeLayer(base,'source'),base)
  assert.equal(moveLayer(doc,'title',10),doc)
  assert.equal(removeLayer(doc,'unknown'),doc)
})

test('Locked layers still allow visibility, names and unlocking. Canvas resize preserves pixels.',()=>{
  let doc=updateLayer(addText(base),'source',{locked:true})
  assert.equal(moveLayer(doc,'source',1),doc)
  assert.equal(removeLayer(doc,'source'),doc)
  assert.equal(updateLayer(doc,'source',{x:0,opacity:0}),doc)
  doc=updateLayer(doc,'source',{x:1,visible:false,name:'Ground'})
  assert.deepEqual(doc.layers[0],{...image,name:'Ground',locked:true,visible:false})
  const enlarged=resizeDocument(doc,600,600,.5,1)
  assert.deepEqual(enlarged.layers[0],{...doc.layers[0],x:300,y:500})
  assert.equal(enlarged.layers[0].asset,image.asset)
  assert.equal(updateLayer(doc,'source',{locked:false}).layers[0].locked,false)
  assert.equal(resizeDocument(doc,301,203,0,0).layers[0].x,150)
  assert.throws(()=>resizeDocument(doc,0,100))
  assert.throws(()=>resizeDocument(doc,11000,11000))
})

test('Gesture updates share an undo, layer selection preserves redo, branch discards future steps',()=>{
  const history=createHistory(base),gesture={}
  const title=history.commit(addText(base),'Add title')
  for(let x=1;x<=200;x++)history.commit(updateLayer(history.current,'title',{x}),'Move',gesture)
  assert.equal(activeLayer(history.current).x,200)
  assert.equal(history.undoLabel,'Move')
  assert.equal(history.undo(),title)
  assert.equal(history.redoLabel,'Move')
  history.replace(selectLayer(history.current,image.id))
  assert.ok(history.canRedo)
  assert.equal(activeLayer(history.redo()).x,200)
  history.undo()
  history.commit(updateLayer(history.current,image.id,{visible:false}),'Hide')
  assert.equal(history.canRedo,false)
  assert.equal(history.undo().activeId,image.id)
  assert.equal(history.undo(),base)
  assert.equal(history.canUndo,false)
  assert.equal(history.reset(title),title)
  assert.equal(history.canRedo,false)
})

test('Limit retained steps and reject invalid revisions before truncating the redo branch',()=>{
  const history=createHistory(base)
  for(let x=1;x<=182;x++)history.commit(updateLayer(history.current,'source',{x}))
  let count=0
  while(history.canUndo){history.undo();count++}
  assert.equal(count,80)
  assert.throws(()=>history.commit({...base,activeId:'missing'}))
  assert.ok(history.canRedo)
  assert.throws(()=>addLayer(base,image))
  assert.throws(()=>createLayer('text',{text:'x'.repeat(4097)}))
  assert.throws(()=>createLayer('text',{font:'url(example)'}))
  assert.throws(()=>updateLayer(base,'source',{opacity:Infinity}))
  assert.throws(()=>updateLayer(base,'source',{brightness:-101}))
  assert.throws(()=>updateLayer(base,'source',{mask:jpeg}))
  assert.throws(()=>updateLayer(base,'source',{asset:'https://example.test/'}))
  assert.throws(()=>createLayer('paint'))
})

test('Pack the current composition, sharing encoded images and PNG masks exactly once',async()=>{
  let doc=addText(duplicateLayer(base,'source'))
  doc=addLayer(doc,createLayer('fill',{width:300,height:200,color:'#c04ba2',blend:'screen'}))
  const file=await packComposition(doc)
  assert.ok(file.size<jpeg.size+mask.size+5000)
  const restored=await readComposition(file)
  assert.equal(restored.layers[0].asset,restored.layers[1].asset)
  assert.equal(restored.layers[0].mask,restored.layers[1].mask)
  assert.deepEqual(await restored.layers[0].asset.arrayBuffer(),await jpeg.arrayBuffer())
  assert.deepEqual(await restored.layers[0].mask.arrayBuffer(),await mask.arrayBuffer())
  assert.equal(JSON.stringify(restored),JSON.stringify(doc))
  assert.equal(restored.layers[2].text,'山\nLa montaña')
  const fill=createDocument(createLayer('fill',{width:1600,height:900}))
  assert.deepEqual(await readComposition(await packComposition(fill)),fill)
})

test('Reject mismatched source types, oversized dimensions, truncation and changed bytes',async()=>{
  const file=await packComposition(base)
  const bytes=new Uint8Array(await file.arrayBuffer())
  for(const offset of [0,9,14,50,bytes.length-mask.size-1,bytes.length-1]){
    bytes[offset]^=1
    await assert.rejects(readComposition(new Blob([bytes])))
    bytes[offset]^=1
  }
  await assert.rejects(readComposition(file.slice(0,-1)))
  await assert.rejects(readComposition(new Blob([file,'extra'])))
  assert.deepEqual(await assetSize(mask),{width:192,height:192})
  assert.equal((await assetSize(jpeg)).width,300)
  await assert.rejects(assetSize(new Blob([jpeg],{type:'image/png'})))
  const giant=await mask.arrayBuffer()
  new DataView(giant).setUint32(16,100000)
  await assert.rejects(assetSize(new Blob([giant],{type:'image/png'})))
})

test('Check asset indexes, dimensions and allowed properties even with an intact manifest hash',async()=>{
  const file=await packComposition(base),header=await file.slice(0,44).arrayBuffer()
  const offset=44+new DataView(header).getUint32(8,true)
  const json=await file.slice(44,offset).text()
  for(const patch of [
    obj=>{obj.state.layers[0].asset=-1},
    obj=>{obj.state.layers[0].mask=0},
    obj=>{obj.state.layers[0].constructor={}},
    obj=>{obj.state.width=-1},
    obj=>{obj.assets[0].type='image/svg+xml'},
    obj=>{obj.assets[0].size=Number.MAX_SAFE_INTEGER},
  ]){
    const data=JSON.parse(json)
    patch(data)
    const bytes=new TextEncoder().encode(JSON.stringify(data))
    new DataView(header).setUint32(8,bytes.length,true)
    new Uint8Array(header).set(await digest(bytes),12)
    await assert.rejects(readComposition(new Blob([header,bytes,file.slice(offset)])))
  }
})

test('Cancel project export and import between independent media blocks',async()=>{
  const file=await packComposition(base)
  for(const [task,data] of [[packComposition,base],[readComposition,file]]){
    const controller=new AbortController()
    let progress=0
    await assert.rejects(task(data,{
      signal:controller.signal,
      onProgress:fraction=>{progress=fraction;controller.abort()}
    }),{name:'AbortError'})
    assert.ok(progress>0&&progress<1)
  }
})

test('Adjustments follow layer order and opacity with editable masks and no spatial edits',async()=>{
  const adjustment=createLayer('adjustment',{brightness:-90,saturation:34,contrast:65,opacity:.4})
  const doc=addLayer(base,adjustment)
  assert.equal(activeLayer(doc).name,'Adjustment')
  const copy=moveLayer(duplicateLayer(doc,adjustment.id),adjustment.id,0)
  assert.equal(copy.layers[0].type,'adjustment')
  assert.equal(updateLayer(doc,adjustment.id,{x:42,blur:3,blend:'overlay',scale:2}),doc)
  const next=updateLayer(doc,adjustment.id,{saturation:-100,opacity:.1,mask})
  const imported=await readComposition(await packComposition(next))
  assert.deepEqual({...activeLayer(imported),mask:null},{...activeLayer(doc),saturation:-100,opacity:.1})
  assert.deepEqual(await activeLayer(imported).mask.arrayBuffer(),await mask.arrayBuffer())
  for(const change of [{asset:jpeg},{mask:jpeg},{scale:2},{flipX:true},{blur:2},{blend:'multiply'}]){
    assert.throws(()=>createLayer('adjustment',change))
  }
})

test('Text effects merge a single control at a time and round-trip independently',async()=>{
  const doc=addText(base)
  const first=updateLayer(doc,'title',{style:{strokeWidth:3,strokeColor:'#ef2a7b'}})
  const second=updateLayer(first,'title',{style:{shadowOpacity:.75,shadowX:-50}})
  assert.equal(activeLayer(first).style.shadowOpacity,0)
  assert.equal(activeLayer(second).style.strokeWidth,3)
  assert.throws(()=>{activeLayer(first).style.strokeWidth=5})
  const copy=await readComposition(await packComposition(second))
  assert.deepEqual(activeLayer(copy).style,activeLayer(second).style)
  assert.equal(activeLayer(updateLayer(second,'title',{style:null})).style,null)
  for(const style of [{opacity:1},{strokeWidth:129},{strokeColor:'url(red)'},{shadowX:-513},{shadowOpacity:2},[]]){
    assert.throws(()=>updateLayer(doc,'title',{style}))
  }
  assert.throws(()=>updateLayer(doc,'source',{style:{}}))
})

test('Paint layers keep logical placement, bounded raster dimensions and a PNG asset',async()=>{
  assert.deepEqual(paintSize(6000,4000),{width:4096,height:2730})
  assert.deepEqual(paintSize(8000,8000),{width:3464,height:3464})
  assert.deepEqual(paintSize(40,80),{width:40,height:80})
  const paint=createLayer('image',{paint:true,width:6000,height:4000,asset:mask})
  const doc=duplicateLayer(addLayer(base,paint),paint.id)
  const imported=await readComposition(await packComposition(doc))
  assert.equal(activeLayer(imported).paint,true)
  assert.equal(activeLayer(imported).width,6000)
  assert.equal(activeLayer(imported).asset,imported.layers[1].asset)
  assert.throws(()=>createLayer('image',{paint:true,asset:jpeg}))
  assert.throws(()=>createLayer('fill',{paint:true}))
  assert.throws(()=>createLayer('image',{paint:1,asset:mask}))
})

test('Portable versions reuse only matching originals and still validate every byte',async()=>{
  const archive=await packComposition(base)
  const equal=new Blob([jpeg],{type:jpeg.type})
  const current=updateLayer(base,'source',{asset:equal})
  const imported=await readComposition(archive,{reuse:current})
  assert.equal(imported.layers[0].asset,equal)
  const diff=new Blob([jpeg.slice(0,-1),'!'],{type:jpeg.type})
  const other=updateLayer(base,'source',{asset:diff})
  const fresh=await readComposition(archive,{reuse:other})
  assert.notEqual(fresh.layers[0].asset,diff)
  assert.deepEqual(await fresh.layers[0].asset.arrayBuffer(),await jpeg.arrayBuffer())
  const corrupt=new Blob([archive.slice(0,-1),'!'])
  await assert.rejects(readComposition(corrupt,{reuse:current}))
})

test('Reject oversized stacks, raster declarations and manifests before reading media',async()=>{
  const sized=(megabytes,type='image/jpeg')=>Object.defineProperty(new Blob([],{type}),'size',{value:megabytes*1048576})
  assert.throws(()=>createLayer('image',{asset:sized(257)}),/256 MiB/)
  assert.throws(()=>createLayer('image',{asset:jpeg,mask:sized(65,'image/png')}),/64 MiB/)
  const heavy=addLayer(createDocument(createLayer('image',{asset:sized(256)})),createLayer('image',{asset:sized(256)}))
  assert.throws(()=>addLayer(heavy,image),/512 MiB/)
  const invalid=sized(517)
  invalid.slice=()=>assert.fail('Read an oversized archive')
  await assert.rejects(readComposition(invalid),/incomplete/)
  let stack=base
  while(stack.layers.length<64)stack=duplicateLayer(stack,'source')
  assert.throws(()=>duplicateLayer(stack,'source'),/64 layers/)
  const large=await mask.arrayBuffer()
  const view=new DataView(large)
  view.setUint32(16,11000)
  view.setUint32(20,11000)
  await assert.rejects(assetSize(new Blob([large],{type:'image/png'})),/dimensions/)
  view.setUint32(16,5000)
  view.setUint32(20,2000)
  const paint=createLayer('image',{asset:new Blob([large],{type:'image/png'}),paint:true})
  await assert.rejects(packComposition(createDocument(paint)),/4,096/)
})

test('A JPEG with a large metadata segment may have rotated logical bounds',async()=>{
  const segment=new Uint8Array(65537)
  segment.set([255,226,255,255])
  const asset=new Blob([jpeg.slice(0,2),segment,jpeg.slice(2)],{type:jpeg.type})
  const {width,height}=await assetSize(asset)
  assert.equal(width,300)
  const doc=createDocument(createLayer('image',{asset,width:height,height:width}))
  const imported=await readComposition(await packComposition(doc))
  assert.equal(imported.height,width)
  assert.equal(imported.width,height)
  assert.deepEqual(await activeLayer(imported).asset.arrayBuffer(),await asset.arrayBuffer())
})
