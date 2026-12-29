import {test} from 'node:test'
import assert from 'node:assert/strict'
import {continueEdges} from '../lib/compose/structure.js'

function street(Type,transpose=false,disagree=false){
  const width=84,height=84,unit=Type.BYTES_PER_ELEMENT===2?257:1
  const rgba=new Type(4*width*height),mask=new Uint8Array(width*height)
  const at=(i,j)=>transpose?i*width+j:j*width+i
  const box={width,height,x:10,y:4,left:10+(transpose?8:22),top:4+(transpose?22:8),
    w:transpose?68:40,h:transpose?40:68}
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const p=at(i,j)
    // Two disjoint marks, an intact island and a slanted bright stripe.
    mask[p]=i>=23&&i<61&&j>=9&&j<75&&i!==40?1:0
    const stripe=j>=(i<42?37:41)&&j<(i<42?42:46)
    const tone=disagree?(i<42?0:255):stripe?225:30
    rgba.fill((mask[p]?100:tone)*unit,p*4,p*4+3)
    rgba[p*4+3]=255*unit
  }
  const before=rgba.slice()
  const confidence=continueEdges(rgba,mask,box,unit)
  for(let i=0;i<rgba.length;i++)if(!mask[i>>2]||i%4===3)assert.equal(rgba[i],before[i])
  return {confidence,read:(x,y)=>rgba[4*at(x,y)]/unit,rgba}
}

for(const Type of [Uint8ClampedArray,Uint16Array]){
  test('Continues a slanted stripe across separate holes in '+Type.name,()=>{
    const rows=street(Type),cols=street(Type,true)
    for(let j=9;j<75;j++)for(let i=23;i<61;i++)assert.equal(rows.read(i,j),cols.read(i,j))
    assert.ok(rows.read(42,41)>190)
    assert.ok(rows.read(42,35)<50)
    assert.ok(rows.read(42,48)<50)
    assert.ok(rows.read(26,38)>180)
    assert.ok(rows.read(57,44)>180)
    assert.ok(rows.read(26,44)<60)
    assert.ok(rows.read(57,38)<60)
    if(Type===Uint16Array)assert.ok(rows.rgba.some(x=>x%257))
  })

  test('Keeps the neural estimate where opposite profiles disagree in '+Type.name,()=>{
    const {confidence,read}=street(Type,false,true)
    assert.ok(confidence.every(x=>!x))
    assert.equal(read(42,41),100)
  })
}

test('Two removals do not carry an edge through an intact bystander',()=>{
  const width=80,height=100,rgba=new Uint8Array(width*height*4),mask=new Uint8Array(width*height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=y*width+x
    const between=x>=35&&x<45
    mask[p]=y>=10&&y<90&&x>=20&&x<60&&!between?1:0
    const value=between?0:mask[p]?100:y>=45&&y<55?255:40
    rgba.fill(value,4*p,4*p+3)
  }
  const before=rgba.slice()
  const box={width,height,left:18,top:8,x:0,y:0,w:44,h:84}
  assert.ok(continueEdges(rgba,mask,box,1).every(x=>!x))
  assert.deepEqual(rgba,before)
})
