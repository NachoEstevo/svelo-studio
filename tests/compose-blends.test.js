import test from 'node:test'
import assert from 'node:assert/strict'
import {over} from '../render/compose/deep-color.js'

function check(blend,base,source,expected,opacity=1,atop=false){
  const dest=new Float64Array([0,0,0,0,...base])
  over(dest,4,source,0,{blend,opacity},atop)
  expected.forEach((value,k)=>assert.ok(Math.abs(dest[4+k]-value)<1e-12,
    `${blend} channel ${k}: expected ${value}, got ${dest[4+k]}`))
}

const red=[1,0,0,1],blue=[0,0,1,1],gray=[.5,.5,.5,1]

test('non-separable blends select hue, saturation and luminosity independently',()=>{
  // Backdrop and source have luminosities .458 and .413 and ranges .4 and .6.
  const base=[.2,.6,.4,1],source=[.8,.2,.5,1]
  check('hue',base,source,[.716,.316,.516,1])
  check('saturation',base,source,[.071,.671,.371,1])
  check('color',base,source,[.845,.245,.545,1])
  check('luminosity',base,source,[.155,.555,.355,1])
})

test('primary colors clip at both bounds while preserving target luminosity',()=>{
  for(const mode of ['hue','color']){
    check(mode,blue,red,[11/30,0,0,1])
    check(mode,red,blue,[19/89,19/89,1,1])
  }
  check('luminosity',red,blue,[11/30,0,0,1])
  check('luminosity',blue,red,[19/89,19/89,1,1])
})

test('neutral colors have zero saturation and no hue',()=>{
  for(const mode of ['hue','saturation','color'])check(mode,red,gray,[.3,.3,.3,1])
  for(const mode of ['hue','saturation'])check(mode,gray,blue,gray)
  check('luminosity',gray,blue,[.11,.11,.11,1])
})

test('only the overlap blends, including opacity and clipped layers',()=>{
  const base=[1,0,0,.5],source=[0,0,1,.5]
  // Effective source alpha .25 leaves 3/8 red, 1/8 blue and 1/8 blended.
  check('color',base,source,[(3+19/89)/5,19/445,.4,.625],.5)
  check('color',base,source,[.75+19/356,19/356,.25,.5],.5,true)
  check('color',[0,0,0,0],source,[0,0,1,.25],.5)
})
