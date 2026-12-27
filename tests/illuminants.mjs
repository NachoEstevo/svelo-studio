// Optional independent check. Supply the public CIE_xyz_1931_2deg.csv table
// from https://cie.co.at/datatable/cie-1931-colour-matching-functions-2-degree-observer
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createEngine} from '../engine/index.js'

if(!process.argv[2])throw Error('Run node tests/illuminants.mjs /path/to/CIE_xyz_1931_2deg.csv')
const rows=(await readFile(process.argv[2],'utf8')).trim().split('\n').map(line=>line.split(',').map(Number))
assert.equal(rows.length,471)
assert.equal(rows[0][0],360)
assert.equal(rows.at(-1)[0],830)
const engine=await createEngine(await readFile(new URL('../engine/color.wasm',import.meta.url)))
const identity=[1,0,0,0,1,0,0,0,1]
const scene={whiteBalanceSource:'camera',whiteBalance:[1,1,1],headroom:1,cameraMatrix:identity,xyzToCamera:identity}

function uv([x,y,z]){
  const d=x+15*y+3*z
  return [4*x/d,6*y/d]
}

// Planck spectral radiance with c2 = 0.014388 m K. The first radiation
// constant divides out when converting tristimulus values to chromaticity.
function reference(k){
  let X=0,Y=0,Z=0
  for(const [nm,x,y,z] of rows){
    const p=1/(nm**5*Math.expm1(1.4388e7/(nm*k)))
    X+=x*p
    Y+=y*p
    Z+=z*p
  }
  return uv([X,Y,Z])
}

let max=0
for(let i=0;i<=1000;i++){
  const kelvin=1e6/(40+.46*i)
  const [u,v]=reference(kelvin)
  const [a,b]=uv(engine.cameraPlan(scene,{kelvin}).neutral)
  max=Math.max(max,Math.hypot(a-u,b-v))
}
console.log('1001 blackbody whites, 2000–25000 K. Max CIE 1960 uv distance',max)
assert.ok(max<1.2e-7)
