import test from 'node:test'
import assert from 'node:assert/strict'
import {createDisplay} from '../render/display.js'

function surface(wideScreen=true) {
  const media=Object.assign(new EventTarget(),{matches:wideScreen})
  const gl={canvas:{width:2100},drawingBufferColorSpace:'srgb'}
  const display=createDisplay(gl,media,()=>true)
  return {gl,display,move(wide){
    media.matches=wide
    media.dispatchEvent(new Event('change'))
  }}
}

test('Only an active preview follows its display across screens',()=>{
  const {display,gl,move}=surface()
  const changes=[]
  display.onchange=()=>changes.push(display.space)
  display.restore()
  assert.equal(gl.drawingBufferColorSpace,'srgb')
  display.set('auto')
  assert.equal(display.supported,true)
  assert.equal(gl.drawingBufferColorSpace,'display-p3')
  move(false)
  assert.equal(display.wideScreen,false)
  assert.equal(gl.drawingBufferColorSpace,'srgb')
  move(true)
  display.dispose()
  move(false)
  assert.deepEqual(changes,['display-p3','srgb','display-p3'])
})

test('A forced space persists after moving windows and restoring WebGL',()=>{
  const {display,gl,move}=surface(false)
  display.set('display-p3')
  assert.equal(display.space,'display-p3')
  assert.equal(display.wideScreen,false)
  gl.drawingBufferColorSpace='srgb'
  display.restore()
  assert.equal(gl.drawingBufferColorSpace,'display-p3')
  display.set('srgb')
  move(true)
  assert.equal(display.space,'srgb')
  display.set('bad saved value')
  assert.equal(display.mode,'auto')
  assert.equal(display.space,'display-p3')
})

test('Missing API, rejected profile and broken composition fall back to sRGB',()=>{
  for(const gl of [
    {},
    {get drawingBufferColorSpace(){return 'srgb'}},
    {get drawingBufferColorSpace(){return 'srgb'},set drawingBufferColorSpace(value){},canvas:{}},
    {drawingBufferColorSpace:'srgb',badSurface:true},
  ]) {
    const display=createDisplay(gl,{matches:true},()=>!gl.badSurface)
    display.set('display-p3')
    assert.equal(display.supported,false)
    assert.equal(display.space,'srgb')
    if(!('canvas' in gl))assert.notEqual(gl.drawingBufferColorSpace,'display-p3')
  }
})

test('P3 support is checked only on activation and recovery, never while editing',()=>{
  let runs=0
  const gl={canvas:{},drawingBufferColorSpace:'srgb'}
  const display=createDisplay(gl,{matches:true},()=>++runs===1)
  display.set('auto')
  for(let i=0;i<50;++i)display.set(i%2?'auto':'srgb')
  assert.equal(runs,1)
  display.restore()
  assert.equal(runs,2)
  assert.equal(display.supported,false)
  assert.equal(gl.drawingBufferColorSpace,'srgb')
})
