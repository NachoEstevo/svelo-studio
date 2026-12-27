import test from 'node:test'
import assert from 'node:assert/strict'
import {compactHistory,restoreMedia,sameEdit,copySettings,cloneEdits} from '../lib/edit-media.js'
import {record,newEdits,defaults} from '../lib/settings.js'
import {newMask} from '../lib/geo.js'

test('Eighty steps with six bitmaps store each image once and keep settings independent',()=>{
  const data=newEdits('test'),s=defaults()
  for(let i=0;i<6;i++)s.masks.push({...newMask('brush',s.crop),bitmap:'data:image/png;base64,'+'A'.repeat(140000)+i})
  for(let i=0;i<80;i++){
    s.masks[i%6].contrast=i
    assert.ok(record(data,s,'mask contrast'))
  }
  assert.ok(!record(data,copySettings(s),'same'))
  const pack=compactHistory(data)
  assert.equal(pack.bitmaps.length,6)
  assert.equal(pack.data.history[3].settings.masks[0].bitmap,0)
  assert.equal(s.masks[0].bitmap,pack.bitmaps[0])
  assert.ok(JSON.stringify(pack).length<1250000)
  const restored=restoreMedia(structuredClone(pack.data),pack.bitmaps)
  assert.deepEqual(restored,data)
  assert.ok(sameEdit(restored.history[80].settings,s))
  const snapshot=cloneEdits(data)
  snapshot.history[4].settings.masks[4].invert=true
  assert.equal(data.history[4].settings.masks[4].invert,false)
  const previous=data.history.at(-1).previewKey
  data.cursor--
  s.masks[5].bitmap+='b'
  assert.ok(record(data,s,'branch'))
  assert.notEqual(data.history.at(-1).previewKey,previous)
})

test('A missing bitmap index, including zero, fails before displaying a partial mask',()=>{
  const data={history:[{settings:{masks:[{bitmap:0}]}}]}
  assert.throws(()=>restoreMedia(data,[]),/damaged/)
  assert.throws(()=>restoreMedia(data,[{}]),/damaged/)
  const s=defaults()
  s.masks.push({...newMask('brush',s.crop),bitmap:'one'})
  const t=copySettings(s)
  t.masks[0].bitmap='two'
  assert.ok(!sameEdit(s,t))
})

test('A completed path occurs once per history with an independent editable copy',()=>{
  const data=newEdits('test'),s=defaults()
  const mask=newMask('brush',s.crop)
  s.masks.push(mask)
  mask.strokes.push({size:10,flow:50,feather:0,mode:'add',points:[[.2,.3,1]]})
  record(data,s,'Stroke')
  record(data,{...s,contrast:5},'Contrast')
  mask.strokes[0].points[0][1]=.8
  record(data,s,'Transform')
  const {data:small,bitmaps,strokes}=compactHistory(data)
  assert.equal(strokes.length,2)
  assert.equal(strokes[0].points[0][1],.3)
  const expanded=restoreMedia(structuredClone(small),bitmaps,strokes)
  const current=copySettings(expanded.history[2].settings)
  current.masks[0].strokes[0].points[0][1]=0
  assert.deepEqual(expanded,data)
  assert.throws(()=>restoreMedia(small,bitmaps,[]),/damaged/)
})
