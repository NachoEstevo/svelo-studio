// Optional lab comparison. Download the exact profiles in docs/paper-comparison.md.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {buildProof} from '../lib/proof.js'

const folder=process.argv[2]
if (!folder) throw Error('Usage: node tests/proof-labs.mjs /path/to/icc-directory')
const wasm=readFileSync(new URL('../assets/proof/lcms.wasm',import.meta.url))
const samples=Uint8Array.of(128,128,128,30,90,230,220,70,40)
const profiles=[
  ['BayPhoto_Photographic_Lustre.icc',0,[131,131,131,44,84,204,207,64,38]],
  ['BayPhoto_Photographic_Glossy.icc',0,[134,133,133,43,87,201,206,69,43]],
  ['BayPhoto_Photographic_DeepMatte.icc',0,[144,144,144,78,117,208,217,92,79]],
  ['BayPhoto_FineArt_HahnemuhlePhotoRag308.icc',0,[135,135,135,72,103,203,221,85,65]],
  ['BayPhoto_FineArt_HahnemuhlePhotoRag308.icc',1,[135,135,135,69,104,205,221,86,65]],
  ['WhiteWall_ICC_Inkjet_Hahnemuehle_Photo_Rag.icc',1,[132,132,132,48,100,201,221,80,55]],
]

for (const [file,intent,expected] of profiles) {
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
  console.log(file, intent?'relative':'perceptual', '· 3 reference patches and 4,913 grid points passed')
}
