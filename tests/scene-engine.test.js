import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createEngine } from '../engine/index.js'

const engine = await createEngine(await readFile(new URL('../engine/color.wasm', import.meta.url)))
const { scenePlan, sceneTone, scenePeak } = engine

// GLSL multiplies column-major matrices by column vectors.
const transform = (m,[r,g,b]) => [0,1,2].map(i=>m[i]*r+m[i+3]*g+m[i+6]*b)
const encode = x => x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055
function close(actual,expected,tolerance=1e-6) {
  assert.equal(actual.length,expected.length)
  actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<tolerance,
    `Channel ${i} returned ${value}, expected ${expected[i]}`))
}

test('Display P3 and sRGB primaries agree through CIE XYZ under D65',()=>{
  // Independent RGB → XYZ matrices from the CSS Color 4 conversion equations.
  // https://www.w3.org/TR/css-color-4/#color-conversion-code
  const srgbXYZ = [.4123907993,.2126390059,.0193308187,
    .3575843394,.7151686788,.1191947798, .1804807884,.0721923154,.9505321522]
  const p3XYZ = [.4865709486,.2289745641,0,
    .2656676932,.6917385218,.0451133819, .1982172852,.0792869141,1.0439443689]
  const {input,inverse,balanced,output} = scenePlan()
  assert.deepEqual(input,inverse)
  assert.deepEqual(input,balanced)
  for(const rgb of [[1,0,0],[0,1,0],[0,0,1],[1,1,1],[.1,.8,.1],[-.4,.25,3.2]]) {
    close(transform(p3XYZ,transform(input,rgb)),transform(srgbXYZ,rgb))
    close(transform(srgbXYZ,transform(output,rgb)),transform(p3XYZ,rgb))
    close(transform(output,transform(input,rgb)),rgb)
  }
  assert.ok(transform(output,[.1,.8,.1])[0]<-.05)
})

test('Camera rows, headroom and negative color components survive exposure before display',()=>{
  const matrix = [2.2,-.2,0, .4,2,-.4, -.5,.25,2.25]
  const raw=[0,.75,.25], reference=[-.15,1.4,.75]
  for (const m of [matrix,new Float32Array(matrix),new Float64Array(matrix)]) {
    const {input,balanced,output}=scenePlan({exposure:-2},{matrix:m})
    const before=transform(output,transform(input,raw))
    const after=transform(output,transform(balanced,raw))
    close(before,reference)
    close(after,reference.map(x=>x/4))
    assert.ok(after[1]>.25 && after[0]<0)
  }
  for(const invalid of [[],[1,2,3],Array(9),Array(9).fill(NaN),Array(9).fill(Infinity)]) {
    assert.throws(()=>scenePlan({},{matrix:invalid}),/matrix/)
  }
})

test('White balance picker and calibration share a linear neutral axis',()=>{
  const neutral=[.18,.18,.18]
  const calibration=[[100,76],[-100,90],[35,-62]]
  for(const [temperature,tint] of [[-72,29],[65,-38],[0,0]]) {
    const plan=scenePlan({temperature,tint})
    const cast=transform(plan.output,transform(plan.balanced,neutral))
    const wb=engine.neutralBalance(cast.map(x=>255*encode(x)))
    const corrected=scenePlan({...wb,calibration})
    close(transform(corrected.balanced,cast),neutral)
  }
  const graded=scenePlan({calibration,exposure:2})
  const bright=[1.5,1.5,1.5]
  close(transform(graded.balanced,bright),[6,6,6],2e-6)
  assert.ok(graded.balanced.some(x=>x<0))
})

test('Light controls preserve true black, pivot contrast at 18% and recover highlights above white',()=>{
  assert.equal(scenePeak({},0),0)
  assert.equal(scenePeak({rolloff:0},3),1)
  close([.18,.6,1,2,4].map(x=>scenePeak({},x)),[.18,.6,.8,.6+1.4*.4/1.8,.6+3.4*.4/3.8])
  close([scenePeak({contrast:-100},.18),scenePeak({contrast:100},.18)],[.18,.18])
  assert.ok(scenePeak({contrast:100},.08)<.08)
  assert.ok(scenePeak({contrast:100},.32)>.32)
  for(const [key,x] of [['blacks',.005],['shadows',.05],['highlights',.75],['whites',2]]){
    const original=scenePeak({},x)
    assert.ok(scenePeak({[key]:-100},x)<original,key)
    assert.ok(scenePeak({[key]:100},x)>original,key)
    assert.equal(scenePeak({[key]:100},0),0)
  }
  assert.ok(scenePeak({highlights:-100,whites:-100},3)<.85)
})

test('GPU gain interpolation stays ordered and within half an encoded 16-bit step of Blood',()=>{
  const keys=['contrast','highlights','shadows','whites','blacks']
  let worst=0
  for(let mask=0;mask<32;mask++) {
    const settings=Object.fromEntries(keys.map((key,i)=>[key,mask&(1<<i)?100:-100]))
    const gain=sceneTone(settings)
    assert.equal(gain.length,4096)
    for(const rolloff of [0,50,100]) {
      settings.rolloff=rolloff
      const [knee,width,active,scale]=scenePlan(settings).tone
      assert.equal(active,1)
      let prev=0
      for(let i=0;i<4096;i++) {
        const peak=2**(i/128-20)
        const t=Math.sqrt(peak/(peak+scale))*(gain.length-1)
        const a=Math.min(gain.length-2,Math.floor(t))
        const x=peak*(gain[a]+(gain[a+1]-gain[a])*(t-a))
        const y=x<=knee?x:1-width*width/(width+(x-knee))
        assert.ok(y>=prev && y<=1)
        prev=y
        const reference=scenePeak(settings,peak)
        worst=Math.max(worst,65535*Math.abs(encode(reference)-encode(y)))
      }
    }
  }
  assert.ok(worst<.5,`Maximum difference was ${worst} levels`)
})

test('Plan and gain updates skip creative LUTs and survive shared Wasm memory growth',()=>{
  const light={contrast:30,shadows:-22,highlights:42}
  const settings={...light,get curves(){throw Error('Unrelated curves read')}}
  const first=scenePlan(settings)
  const table=sceneTone(settings)
  const next={...light,temperature:40,exposure:2,rolloff:100}
  assert.deepEqual(sceneTone(next),table)
  assert.notDeepEqual(scenePlan(next).balanced,first.balanced)
  engine.histogram(new Uint8Array(4*1024*1024))
  assert.deepEqual(scenePlan(settings),first)
  assert.deepEqual(sceneTone(settings),table)
  assert.equal(scenePlan({exposure:3,temperature:50,tint:1}).tone[2],0)
  assert.ok(sceneTone().every(v=>v===1))
})
