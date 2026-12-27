import test from 'node:test'
import assert from 'node:assert/strict'
import {estimateShift,register} from './iso-check-align.js'
import {compareModes} from './iso-check-metrics.js'
import {exposureMatch} from './iso-check.js'

const size=256
const patches=frame=>[frame,frame,frame,frame]
const close=(a,b,error)=>assert.ok(Math.abs(a-b)<error,a+' differs from '+b)

// A uniform strip, several directions and frequencies, and a color edge
// with zero brightness change. Red and blue stay symmetric around Y.
function scene(dx=0,dy=0,noise=0,seed=9713) {
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296-.5)
  const pixels=new Float32Array(size*size*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
    const x=i+dx,y=j+dy,k=(j*size+i)*4
    const texture=8*Math.cos(x*.18+y*.32)+5*Math.cos(.06*x-.41*y)+6*Math.sin(x*1.3+y*.8)
    const light=x<76?120:x<158?128+texture:128+38*Math.sin(x*.31)+14*Math.cos(y*.7)
    const color=y>126?13:-13
    pixels[k]=light+color+noise*random()
    pixels[k+1]=light+noise*random()
    pixels[k+2]=light-color+noise*random()
    pixels[k+3]=255
  }
  return pixels
}

test('Exposure matching ignores dark and clipped metering samples',()=>{
  const a=Array(100).fill(.28),b=Array(100).fill(.07)
  const result=exposureMatch([...a,.9,.001,...a.slice(0,5)],[...b,.5,.02,...a.slice(0,5)])
  assert.equal(result.ev,2)
  assert.equal(result.mad,0)
  assert.equal(result.count,105)
  assert.throws(()=>exposureMatch([1],[0]),/midtones?/)
})

test('Native crop registration resolves coupled fractional shifts and rejects featureless pairs',()=>{
  for(const [x,y] of [[0,0],[1,-2],[.35,-1.23],[-1.5,2.1]]) {
    const shift=estimateShift(scene(),scene(x,y,20),size)
    close(shift.x,x,.12)
    close(shift.y,y,.12)
    assert.ok(shift.score>.95)
  }
  const blank=patches(new Uint8Array(size*size*4))
  assert.throws(()=>register(blank,blank,size),/align confidently/)
})

test('Noise and texture scores use fixed reference groups and retain changes in chromatic contrast',()=>{
  const source=scene(), noisy=scene(0,0,20)
  const half=source.map((value,i)=>i%4===3?value:64+value*.5)
  const {metrics:[off,clean,lower],samples}=compareModes(
    patches(source),[patches(noisy),patches(source),patches(half)],size)
  for(const n of Object.values(samples))assert.ok(n>=1000)
  assert.ok(clean.luma<off.luma*.1 && clean.chroma<off.chroma*.1)
  assert.ok(clean.textureError<off.textureError*.1)
  for(const key of ['texture','edge','colorEdge']) {
    close(clean[key],1,.035)
    close(lower[key]/clean[key],.5,.001)
  }
})
