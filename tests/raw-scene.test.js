import test from 'node:test'
import assert from 'node:assert/strict'
import {developRaw} from '../lib/raw-decode.js'
import {renderScene,sceneProxy,sceneSettings} from '../lib/raw-scene.js'
import {resampleRaw} from '../lib/raw-upload.js'
import {dngFixture} from './raw-fixture.js'

function near(actual,expected,tolerance=.0002) {
  assert.ok(Math.abs(actual-expected)<tolerance,actual+' differs from '+expected)
}

function linearRGB({width,rgba,scene},x,y) {
  const index=4*(y*width+x)
  const [r,g,b]=rgba.subarray(index,index+3)
  const m=scene.matrix
  return [0,3,6].map(i=>(m[i]*r + m[i+1]*g + m[i+2]*b)/65535)
}

// Set AsShotNeutral to (1/2, 1, 2/5) in the existing generated DNG.
function balanced() {
  const buffer=dngFixture()
  const view=new DataView(buffer)
  for(let i=0;i<view.getUint16(8,true);i++) {
    const offset=10+i*12
    if(view.getUint16(offset,true)!==50728)continue
    const data=view.getUint32(offset+8,true)
    view.setUint32(data,50000,true)
    view.setUint32(data+16,40000,true)
    return buffer
  }
  throw Error('Missing calibration tag')
}

test('Camera values remain linear before matrix application and retain signs outside sRGB',async()=>{
  const image=await developRaw(dngFixture(1,true),'scene')
  const {scene,rgba,preview,sceneProxy}=image
  assert.equal(sceneProxy.raw16,rgba)
  assert.equal(scene.whiteBalanceSource,'camera')
  const index=(100*image.width+500)*4
  for(const [i,value] of [.1,.8,.1].entries())near(rgba[index+i]/65535,value)
  near(linearRGB(image,500,100)[0],-.05746)
  assert.equal(preview[index],0)
  for(const x of [15,105,409,613,978]){
    for(const v of linearRGB(image,x,23))near(v,x/1023,.0011)
  }
})

test('White balance headroom distinguishes highlights that clip in thumbnail bytes',async()=>{
  const image=await developRaw(balanced(),'scene')
  assert.deepEqual(image.scene.whiteBalance,[2,1,2.5])
  assert.equal(image.scene.headroom,2.5)
  assert.deepEqual(image.scene.clipLevels,[.8,.4,1])
  for(const x of [620,880]){
    const [r,g,b]=linearRGB(image,x,10)
    near(r,2*x/1023,.003)
    near(g,x/1023,.001)
    near(b,2.5*x/1023,.003)
    assert.equal(image.preview[(10*image.width+x)*4+2],255)
  }
  const [r,g,b]=linearRGB(image,100,100)
  near(r,1.6)
  near(g,.1)
  near(b,.25)
})

test('A rotated camera image keeps its upright native dimensions',async()=>{
  const {width,height,sceneProxy}=await developRaw(dngFixture(6),'scene')
  assert.deepEqual([width,height,sceneProxy.width,sceneProxy.height],[128,1024,128,1024])
})

test('Scene proxy and native source tiles share the same weighted area filter',()=>{
  const width=6019,height=43
  const raw16=Uint16Array.from({length:width*height*4},(_,i)=>i%4===3?65535:(i*6719)%65536)
  const proxy=sceneProxy({width,height,raw16,scene:{}})
  const input={width:proxy.width,height:proxy.height,raw16,naturalWidth:width,naturalHeight:height}
  assert.equal(proxy.width,2560)
  for(const [x,w] of [[0,768],[768,768],[1536,768],[2304,256]]){
    const target=new Uint16Array(w*proxy.height*4)
    resampleRaw(input,proxy.width,proxy.height,x,0,w,proxy.height,target)
    for(let y=0;y<proxy.height;y++){
      const start=4*(y*proxy.width+x)
      assert.deepEqual(target.subarray(y*w*4,(y+1)*w*4),proxy.raw16.subarray(start,start+w*4))
    }
  }
  const max=sceneProxy({width:5,height:5,raw16:new Uint16Array(100).fill(65535)},3)
  assert.ok(max.raw16.every(x=>x===65535))
})

test('Missing white balance and missing color transforms have distinct handling',()=>{
  const rgbCam=[[1,0,0,0],[0,1,0,0],[0,0,1,0]]
  const auto=sceneSettings({colors:3,rgbCam,cameraMultipliers:[0,1,1,0]})
  assert.equal(auto.whiteBalanceSource,'automatic')
  assert.equal(auto.clipLevels,null)
  assert.equal(sceneSettings({colors:1}).whiteBalanceSource,'monochrome')
  assert.throws(()=>sceneSettings({colors:3,rgbCam:[[1,1,1],[1,1,1],[1,1,1]]}),/matrix/)
})

test('The library thumbnail uses a smaller buffer than the 16-bit editing preview',()=>{
  const width=3200,height=32
  const image={width,height,colors:1,bits:16,toUint16Array:()=>new Uint16Array(width*height).fill(65535)}
  const transfer=new Uint16Array(65536)
  transfer[65535]=65535
  const result=renderScene(image,{},sceneSettings({colors:1}),transfer)
  assert.equal(result.rgba.length,4*width*height)
  assert.equal(result.sceneProxy.width,2560)
  assert.equal(result.previewWidth,1024)
  assert.equal(result.preview.length,4*result.previewWidth*result.previewHeight)
  assert.ok(result.preview.every(n=>n===255))
})

test('Camera downsampling matches exact pixel overlaps on integer, fractional and tiled footprints',()=>{
  const iw=84, ih=33
  const raw16=Uint16Array.from({length:iw*ih*4},(_,i)=>i%4===3?65535:(i*35323)%65536)
  const image={naturalWidth:iw,naturalHeight:ih,width:4,height:3,raw16}
  for (const [width,height] of [[83,32],[42,11],[52,37],[7,1],[1,1],[29,13],[59,16]]) {
    const sx=iw/width, sy=ih/height
    for (const Type of [Uint16Array,Float32Array]) {
      const integer=Type===Uint16Array
      const expected=new Type(4*width*height)
      const scale=1/((integer?1:65535)*sx*sy)
      for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
        const sum=[0,0,0]
        for (let j=0;j<ih;j++) {
          const dy=Math.min((y+1)*sy,j+1)-Math.max(y*sy,j)
          if (dy<=0) continue
          for (let i=0;i<iw;i++) {
            const dx=Math.min((x+1)*sx,i+1)-Math.max(x*sx,i)
            if (dx<=0) continue
            for (let c=0;c<3;c++) sum[c]+=dy*dx*raw16[4*(j*iw+i)+c]
          }
        }
        const p=(y*width+x)*4
        for(let c=0;c<3;c++) expected[p+c]=sum[c]*scale+(integer?.5:0)
        expected[p+3]=integer?65535:1
      }
      for (let y=0;y<height;y+=9) for (let x=0;x<width;x+=13) {
        const w=Math.min(13,width-x), h=Math.min(9,height-y)
        const tile=new Type(4*w*h)
        resampleRaw(image,width,height,x,y,w,h,tile)
        for (let j=0;j<h;j++) {
          const start=4*((y+j)*width+x)
          assert.deepEqual(tile.subarray(4*w*j,4*w*(j+1)),expected.subarray(start,start+4*w))
        }
      }
    }
  }
})
