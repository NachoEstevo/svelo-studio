import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {newSky,readSky,shiftSky,skyLayout,validSky,validSource,skyUrl} from '../lib/sky.js'
import {newMask,orientedRatio,transform} from '../lib/geo.js'
import {dropMask} from '../lib/points.js'
import {defaults,record,styleFrom,applyStyle,newEdits} from '../lib/settings.js'
import {packProject,readProject} from '../lib/project.js'

function fixture(){
  const s=defaults()
  s.masks.push(newMask('radial',s.crop),newMask('brush',s.crop))
  s.sky=newSky(1,'cumulus',[.05,.67])
  return s
}

test('Removing or reindexing the owner never broadens a replacement or copies it with a grade',()=>{
  const s=fixture()
  assert.ok(validSky(s.sky,s.masks))
  assert.equal(styleFrom(s).sky,undefined)
  const next=applyStyle(defaults(),s)
  assert.deepEqual(next.masks,[])
  assert.equal(next.sky,null)
  dropMask(s,0)
  assert.equal(s.sky.mask,0)
  dropMask(s,0)
  assert.equal(s.sky,null)
})

function coord(layout,[x,y]){
  const {matrix:[a,b,c,d],offset:[u,v]}=layout
  return [u+a*(x-.5)+c*(y-.5),v+b*(x-.5)+d*(y-.5)]
}
test('Sky sampling stays anchored under mirrors and quarter turns for portrait and landscape',()=>{
  for(const ratio of [.35,.8,1,1.5,3]){
    const s=fixture()
    s.sky.x=56;s.sky.y=-95;s.sky.flip=true
    const photo={width:ratio,height:1}
    const sample=point=>coord(skyLayout(s.sky,orientedRatio(photo,s),1.65),point)
    let point=[.27,.64]
    const reference=sample(point)
    for(const action of ['right','flipX','right','flipY','left','left']){
      transform(s,action)
      const [x,y]=point
      point=action==='right'?[1-y,x]:action==='left'?[y,1-x]:action==='flipX'?[1-x,y]:[x,1-y]
      const result=sample(point)
      assert.ok(validSky(s.sky,s.masks))
      assert.ok(result.every((v,i)=>Math.abs(v-reference[i])<1e-10))
    }
  }
})

test('Dragging in either direction covers the entire measured band with square pixels',()=>{
  for(const ratio of [.4,1,1.8,4])for(const scale of [100,115,350])for(const skyRatio of [.5,1.5,3]){
    const s=fixture().sky
    s.scale=scale
    for(const delta of [-1,1]){
      shiftSky(s,skyLayout(s,ratio,skyRatio),0,0,delta,delta)
      const layout=skyLayout(s,ratio,skyRatio)
      for(const y of s.band)for(const x of [0,1]){
        assert.ok(coord(layout,[x,y]).every(v=>v>=-1e-8&&v<=1+1e-8))
      }
      assert.ok(Math.abs(layout.matrix[0]*skyRatio/layout.matrix[3]-ratio)<1e-8)
    }
  }
})

test('Skies accept bundled assets or bounded JPEG headers and reject arbitrary URLs and invalid placement',async()=>{
  const s=fixture()
  for(const value of ['file:///sky.jpg','https://example.com','../demo','constructor','data:image/jpeg;base64,/9j/AAAA','data:image/svg+xml,',undefined]){
    assert.ok(!validSource(value))
    assert.throws(()=>skyUrl(value),/valid local/)
  }
  for(const patch of [{mask:0},{axis:[0,0,1,1]},{axis:[1,0,1,0]},{scale:99},{light:-1},{band:[1,0]},{x:NaN},{exposure:4}]){
    assert.ok(!validSky({...s.sky,...patch},s.masks))
  }
  await assert.rejects(readSky(new Blob([new Uint8Array(40)])),/JPEG/)
  await assert.rejects(readSky({size:50*1024*1024}),/48 MiB/)
})

test('Saved projects and sidecars embed one custom JPEG for all positions, undo and redo',async()=>{
  const s=fixture()
  const bytes=readFileSync(new URL('../assets/skies/rose.jpg',import.meta.url))
  const url='data:image/jpeg;base64,'+bytes.toString('base64')
  assert.ok(validSource(url))
  s.sky.source=url
  const data=newEdits('photo')
  for(let i=0;i<18;i++){
    s.sky.x=i
    record(data,s,'Move sky')
  }
  data.cursor=9
  const file=new File(['original'],'a.jpg',{type:'image/jpeg'})
  for(const sidecar of [true,false]){
    const blob=await packProject({name:file.name,width:200,height:160,rating:2,data},file,sidecar)
    assert.ok(blob.size<2*url.length)
    assert.deepEqual((await readProject(blob)).data,data)
  }
})
