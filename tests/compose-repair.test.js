import assert from 'node:assert/strict'
import test from 'node:test'
import {repair} from '../render/compose/heal-patch.js'
import {canRepair,placeRepair} from '../lib/compose/repair.js'
import {activeLayer,createDocument,createLayer,updateLayer} from '../lib/compose/document.js'
import {groupLayers} from '../lib/compose/groups.js'

function frame(width,height,sample){
  const pixels=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.set(sample(x,y),4*(y*width+x))
  return {width,height,pixels,max:255}
}

test('Heal maps a proxy mask to native pixels and stores no hidden donor pixels',()=>{
  const photo=frame(128,96,(x,y)=>[x,y,190,255])
  const mask=frame(64,48,(x,y)=>[0,0,0,Math.hypot(x-22,y-26)<6?255:0])
  const result=repair(photo,mask)
  assert.ok(result.x<44&&result.y<52&&result.width<48&&result.height<48)
  const i=4*((52-result.y)*result.width+44-result.x)
  assert.deepEqual([...result.pixels.slice(i,i+4)],[44*257,52*257,190*257,65535])
  let clear=0,partial=0
  for(let i=0;i<result.pixels.length;i+=4){
    if(!result.pixels[i+3]){
      assert.equal(result.pixels[i]+result.pixels[i+1]+result.pixels[i+2],0)
      clear++
    }else if(result.pixels[i+3]<65535)partial++
  }
  assert.ok(clear&&partial)
})

test('Heal refuses uncertain borders, missing texture, oversized holes and empty selections',()=>{
  const photo=frame(192,128,()=>[10,20,30,255])
  const matte=select=>frame(192,128,(x,y)=>[0,0,0,select(x,y)?255:0])
  assert.throws(()=>repair(photo,matte(()=>false)),/first/)
  assert.throws(()=>repair(photo,matte(x=>x<3)),/edge/)
  assert.throws(()=>repair(photo,matte((x,y)=>Math.hypot(x-96,y-64)<48)),/smaller/)
  photo.pixels[4*(64*192+100)+3]=0
  assert.throws(()=>repair(photo,matte((x,y)=>Math.hypot(x-96,y-64)<10)),/opaque/)
})

test('A repair follows flipped and rotated photo coordinates inside a group',()=>{
  const blob=new Blob(['image'],{type:'image/png'})
  const base=createLayer('image',{asset:blob,mask:blob,width:200,height:120,x:100,y:100,rotation:90,flipX:true,
    scale:2,brightness:12})
  const doc=groupLayers(createDocument(base),base.id,base.id,'Repair stack')
  const next=placeRepair(doc,{asset:blob,x:40,y:50,width:20,height:10,frameWidth:200,frameHeight:120})
  const layer=activeLayer(next)
  assert.ok(Math.abs(layer.x-110)<1e-7&&Math.abs(layer.y-200)<1e-7)
  assert.equal(layer.folders[0].name,'Repair stack')
  assert.equal(layer.brightness,12)
  assert.equal(layer.mask,null)
  assert.equal(next.layers[0].mask,null)
  assert.equal(doc.layers[0].mask,blob)
  for(const change of [{locked:true},{opacity:.4},{blend:'screen'},{blur:2}]){
    assert.equal(canRepair(updateLayer(doc,base.id,change)),false)
  }
})
