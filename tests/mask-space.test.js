import {test} from 'node:test'
import assert from 'node:assert/strict'
import {maskView,maskPrompt,tipMatrix} from '../render/mask-space.js'
import {geometry} from '../render/geometry.js'
import {frameToSensor,sensorToFrame} from '../lib/optics.js'
import {orientedRatio} from '../lib/geo.js'
import {defaults} from '../lib/settings.js'

const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,a+' ≠ '+b)

test('Uncorrected selections use the existing upright pixel grid',()=>{
  const s=defaults(),point={box:[.1,.5,.7,.3]}
  assert.equal(maskView(1.5,s),null)
  assert.equal(maskPrompt({width:651,height:403},s,point),point)
  assert.equal(maskPrompt({width:651,height:403},s,null),undefined)
})

test('Photo prompts agree with the sensor across crop, rotation, reflections and lens corrections',()=>{
  const photo={width:6001,height:3945}
  const crop={x:.1,y:.07,w:.8,h:.7}
  const {width:w,height:h}=photo
  for(const rotation of [0,90,180,270])for(const flipX of [false,true])for(const flipY of [false,true]){
    const orientation={rotation,flipX,flipY}
    const upright=geometry(w,h,orientation)
    for(const distortion of [-74,0,65])for(const straighten of [-20,0,17]){
      const opts={...orientation,crop,straighten,optics:{horizontal:12,vertical:-18,redCA:-20,blueCA:65,distortion}}
      const view=geometry(w,h,opts)
      for(const [u,v] of [[0,0],[.1,.95],[.42,.25],[.98,.8],[1,1]]){
        const expected=frameToSensor(view,u,v)
        const point=maskPrompt(photo,opts,{x:crop.x+crop.w*u,y:crop.y+crop.h*v})
        const sensor=frameToSensor(upright,point.x,point.y)
        near(sensor[0],expected[0])
        near(sensor[1],expected[1])
      }
    }
  }
})

test('A box encloses the corrected outline and the brush cursor follows local magnification',()=>{
  const photo={width:4065,height:6100}
  for(const rotation of [0,90])for(const distortion of [-91,65]){
    const settings={rotation,straighten:21,optics:{horizontal:30,vertical:-20,distortion}}
    const ratio=orientedRatio(photo,settings)
    const view=maskView(ratio,settings)
    const {box:[x,y,w,h]}=maskPrompt(photo,settings,{box:[.3,.23,.23,.46]})
    for(let u=0;u<=16;u++)for(let v=0;v<=16;v++){
      const [a,b]=frameToSensor(view,.3+.23*u/16,.23+.46*v/16)
      assert.ok(a>=x-.001&&a<=x+w+.001&&b>=y-.001&&b<=y+h+.001)
    }
    const [a,b,c,d]=tipMatrix(view,.3,.28)
    const [u,v]=frameToSensor(view,.3,.28)
    const delta=.0005
    for(const [i,j] of [[1,0],[0,1],[.6,.8]]){
      const [p,q]=sensorToFrame(view,u+delta*i/ratio,v+delta*j)
      near((p-.3)*ratio/delta,a*i+c*j,.003)
      near((q-.28)/delta,b*i+d*j,.003)
    }
  }
})
