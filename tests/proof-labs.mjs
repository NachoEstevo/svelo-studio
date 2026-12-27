// Optional lab comparison. Download the exact profiles in docs/paper-comparison.md.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {outputProfile} from '../lib/output-profile.js'
import {buildProof} from '../lib/proof.js'

const folder=process.argv[2]
if (!folder) throw Error('Usage: node tests/proof-labs.mjs /path/to/icc-directory')
const wasm=await WebAssembly.compile(readFileSync(new URL('../assets/proof/lcms.wasm',import.meta.url)))
const samples=Uint8Array.of(128,128,128,30,90,230,220,70,40)
const profiles=[
  ['BayPhoto_Photographic_Lustre.icc',0,[131,131,131,44,84,204,207,64,38]],
  ['BayPhoto_Photographic_Glossy.icc',0,[134,133,133,43,87,201,206,69,43]],
  ['BayPhoto_Photographic_DeepMatte.icc',0,[144,144,144,78,117,208,217,92,79]],
  ['BayPhoto_FineArt_HahnemuhlePhotoRag308.icc',0,[135,135,135,72,103,203,221,85,65]],
  ['BayPhoto_FineArt_HahnemuhlePhotoRag308.icc',1,[135,135,135,69,104,205,221,86,65]],
  ['WhiteWall_ICC_Inkjet_Hahnemuehle_Photo_Rag.icc',1,[132,132,132,48,100,201,221,80,55]],
]

// The first patch is neutral. The other three extend beyond sRGB when
// interpreted in Display P3. Reference values come from proof-reference.c.
const extended=Uint16Array.of(32768,32768,32768,22886,59396,22882,65535,1402,593,0,65535,65535)
const expectedP3=[
  [33500,33485,33499,34911,50914,29974,49140,17664,11924,29722,54593,56274],
  [34187,34174,34157,37187,51709,32159,48604,18811,13834,32113,55617,57212],
  [36947,36952,36842,24105,44483,23233,50149,21072,18293,20773,51199,55824],
  [34561,34516,34520,32553,52378,24022,58938,22387,17239,47348,59443,54675],
  [34594,34532,34554,31845,52218,24925,58244,21510,17625,47075,59344,54511],
  [33905,33837,33743,33106,51773,23787,58870,22469,15098,33309,54407,55051],
]
const p3=await outputProfile('display-p3')
const native=process.argv[3]
const nodes=[]
for (let i=0;i<17;i++) for (let j=0;j<17;j++) for (let k=0;k<17;k++)
  nodes.push(...[i,j,k].map(x=>Math.round(x*65535/16)))
const ramp=Uint16Array.from([...extended,...nodes])

for (const [index,[file,intent,expected]] of profiles.entries()) {
  const bytes=readFileSync(join(folder,file))
  const direct=await buildProof(wasm,bytes,{intent},samples)
  assert.deepEqual([...direct].filter((_,i)=>i%4!==3),expected)
  const grid=await buildProof(wasm,bytes,{intent})
  const at=(r,g,b,j)=>grid[4*(r+65*(g+65*b))+j]
  assert.ok(grid.some((n,i)=>i%4===3&&n===170))
  // Check every node of the original 17³ paper experiment, on the GPU table lattice.
  const source=[],dest=[]
  for (let i=0;i<65;i+=4) for(let j=0;j<65;j+=4) for(let k=0;k<65;k+=4) {
    for (const x of [i,j,k]) source.push(Math.round(x*255/64))
    for (let c=0;c<4;c++) dest.push(at(i,j,k,c))
  }
  assert.deepEqual([...await buildProof(wasm,bytes,{intent},Uint8Array.from(source))],dest)
  for (const inputSpace of ['srgb','display-p3']) {
    const options={inputSpace,intent,bitDepth:16}
    const result=await buildProof(wasm,bytes,options,ramp)
    const full=await buildProof(wasm,bytes,options)
    if (inputSpace==='display-p3')
      assert.deepEqual([...result.slice(0,16)].filter((_,i)=>i%4!==3),expectedP3[index])
    let cursor=16
    for (let i=0;i<65;i+=4) for (let j=0;j<65;j+=4) for (let k=0;k<65;k+=4) {
      const at=4*(i+65*(j+65*k))
      for (let c=0;c<4;c++) assert.equal(full[at+c],result[cursor++])
    }
    if (!native) continue
    for (const paper of [false,true]) {
      const values=paper?await buildProof(wasm,bytes,{...options,paper},ramp):result
      const expected=spawnSync(native,[join(folder,file),inputSpace,String(intent),String(+paper)],{
        input:Buffer.concat([inputSpace==='display-p3'?p3:Buffer.alloc(0),Buffer.from(ramp.buffer)]),
      })
      assert.equal(expected.status,0,'Native proof reference failed')
      const rgb=values.filter((_,i)=>i%4!==3)
      assert.deepEqual(Buffer.from(rgb.buffer),expected.stdout)
    }
  }
  console.log(file,intent?'relative':'perceptual','· sRGB and P3 grid checks passed')
}
if (native) console.log('Native proof comparison passed for 24 × 4,917 RGB patches.')
