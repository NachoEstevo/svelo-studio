import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCube,encodeCube,cubes} from '../engine/cube.js'
import {workingP3} from '../render/cube.js'

const identity='LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1'
const tag='# SVELO_COLOR_SPACE '
test('LUT space survives text round trips without adding .cube keywords',()=>{
  const data=Float32Array.from({length:33**3*3},(_,i)=>(i%193)/192)
  for(const space of ['srgb','display-p3']){
    const text=encodeCube(data,space)
    const table=parseCube(text)
    assert.ok(text.startsWith(tag+space+'\nTITLE'))
    assert.equal(table.space,space)
    assert.deepEqual(table.data,data)
    assert.deepEqual(parseCube(text.slice(text.indexOf('\n'))).data,data)
  }
  assert.ok(!('space' in parseCube(encodeCube(data))))
  assert.throws(()=>encodeCube(data,'rec2020'),/color space/)
})

test('Only a dedicated, unambiguous Svelo header sets the color space',()=>{
  const untagged='TITLE "Display P3"\n# Color space sRGB\n'+identity+' # SVELO_COLOR_SPACE srgb'
  assert.ok(!('space' in parseCube(untagged)))
  assert.equal(parseCube('\ufeff  #SVELO_COLOR_SPACE  display-p3  \r\n'+identity).space,'display-p3')
  for(const text of [
    tag+'\n'+identity,tag+'log\n'+identity,tag+'srgb display-p3\n'+identity,
    tag+'srgb\n'+tag+'display-p3\n'+identity,identity+'\n'+tag+'srgb'
  ])assert.throws(()=>parseCube(text),/color space/)
})

test('An active P3 transform promotes a narrow working image without relabeling the source',()=>{
  const source={p3:false}
  const edit={lutId:'fixture'}
  try {
    for(const table of [identity,tag+'display-p3\n'+identity,tag+'srgb\n'+identity.replace('0 0 0','0 1 0')]){
      cubes.set(edit.lutId,parseCube(table))
      assert.equal(workingP3(source,edit),false)
      assert.equal(workingP3({p3:true},edit),true)
      assert.equal(workingP3({scene:{}},edit),true)
    }
    cubes.set(edit.lutId,parseCube(tag+'display-p3\nDOMAIN_MAX 2 1 1\n'+identity))
    assert.equal(workingP3(source,edit),true)
    assert.equal(workingP3(source,{...edit,lutAmount:0}),false)
    assert.equal(source.p3,false)
  } finally {cubes.delete(edit.lutId)}
})
