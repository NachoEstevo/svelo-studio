import test from 'node:test'
import assert from 'node:assert/strict'
import {filterAlpha,wandAlpha} from '../lib/compose/selection-filter.js'

const gray=values=>Uint8ClampedArray.from(values.flatMap(v=>[v,v,v,255]))
const alpha=rgba=>Array.from(rgba.filter((_,i)=>i%4===3))
function matte(values) {
  const rgba=gray(values)
  for(let i=0;i<values.length;i++)rgba[i*4+3]=values[i]
  return rgba
}

test('The wand stays on one island and never wraps a row or crosses a diagonal',()=>{
  const image=gray([
    22,22,0,22,
    22,0,22,22,
    0,22,22,0
  ])
  const seed={x:0,y:0}
  assert.deepEqual([...wandAlpha(image,4,3,seed,0,true)],[
    255,255,0,0,
    255,0,0,0,
    0,0,0,0
  ])
  assert.equal(wandAlpha(image,4,3,seed,0,false).filter(Boolean).length,8)
  assert.equal(wandAlpha(image,4,3,{x:1,y:1},0,true).filter(Boolean).length,1)
})

test('Color distance is anchored to the seed and transparent pixels stop flood fill',()=>{
  const image=gray([0,5,10,15,20,24,26,30,35])
  const seed={x:0,y:0}
  const range=wandAlpha(image,9,1,seed,10,true)
  assert.deepEqual([...range.slice(0,5)],[255,255,255,255,255])
  assert.ok(range[5]>0&&range[5]<255)
  assert.equal(range[6],0)
  image[11]=0
  assert.equal(wandAlpha(image,9,1,seed,100,true).filter(Boolean).length,2)
  assert.throws(()=>wandAlpha(image,9,1,{x:2/9,y:0},100,true),/visible/)
  assert.deepEqual([...image.slice(0,8)],[0,0,0,255,5,5,5,255])
})

test('The wand never removes source transparency twice',()=>{
  const image=new Uint8ClampedArray([240,90,30,255,240,90,30,120,0,0,0,0,240,90,30,120])
  assert.deepEqual([...wandAlpha(image,4,1,{x:0,y:0},15,true)],[255,255,0,0])
  assert.deepEqual([...wandAlpha(image,4,1,{x:0,y:0},15,false)],[255,255,0,255])
})

test('Sliding grow and shrink preserve partial mattes and match square windows at all borders',()=>{
  for(const [w,h] of [[1,1],[1,7],[8,1],[9,4],[20,12]]){
    const data=Array.from({length:w*h},(_,i)=>(i*83+i*i)%256)
    for(const radius of [1,2,4,10,32]){
      for(const sign of [-1,1]){
        const rgba=matte(data)
        filterAlpha(rgba,w,h,radius*sign,false)
        const expected=data.map((v,i)=>{
          const x=i%w,y=Math.floor(i/w),compare=sign>0?Math.max:Math.min
          for(let j=Math.max(0,y-radius);j<=Math.min(h-1,y+radius);j++)
            for(let k=Math.max(0,x-radius);k<=Math.min(w-1,x+radius);k++)
              v=compare(v,data[j*w+k])
          return v
        })
        assert.deepEqual(alpha(rgba),expected)
      }
    }
  }
})

test('Feather keeps flat mattes constant and the transition symmetric',()=>{
  for(const coverage of [0,16,128,255]){
    const rgba=matte(Array(21).fill(coverage))
    filterAlpha(rgba,3,7,25,true)
    assert.ok(alpha(rgba).every(v=>v===coverage))
  }
  const rgba=matte(Array.from({length:21},(_,i)=>i>=7&&i<=13?255:0))
  filterAlpha(rgba,21,1,2,true)
  const levels=alpha(rgba)
  assert.deepEqual(levels,levels.slice().reverse())
  assert.equal(levels[0],0)
  assert.ok(levels[6]>0&&levels[6]<levels[7]&&levels[7]<levels[10])
})
