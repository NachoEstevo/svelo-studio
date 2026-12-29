// Compare one split of the same known-background experiment. First argument
// can also be a neutral-*.json control. Do not use intercepted load timings.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {architecture,objects} from './compose-street-labels.mjs'
import {samples} from './compose-street-samples.mjs'
import {extra} from './compose-extra-samples.mjs'

const [,,reference,current]=process.argv
assert.ok(reference&&current,'Pass the previous and current street JSON files for the same split.')
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const a=read(reference),b=read(current)
const ids=b.map(r=>r.id)
assert.deepEqual(ids,a.map(r=>r.id))
const split=[samples.dev,samples.test,extra].find(s=>s.length===ids.length)
assert.ok(split,'Unknown sample split')
assert.deepEqual(ids,split.map(r=>r[0]))
const all=new Set([...samples.dev,...samples.test].map(r=>r[0]))
for(const group of [architecture,objects]){
  assert.equal(new Set(group).size,group.length)
  assert.ok(group.every(id=>all.has(id)))
}
for(let i=0;i<a.length;i++){
  assert.equal(a[i].area,b[i].area)
  assert.equal(a[i].paired.generate.g4.reference,b[i].paired.generate.g4.reference,
    'Different clean pixels for '+ids[i])
}
const measures={
  rgb:r=>r.rgb,
  margin:r=>r.outside,
  gradient1:r=>r.g1.error,
  gradient4:r=>r.g4.error,
  contrast1:r=>r.g1.gap,
  contrast4:r=>r.g4.gap,
  local1:r=>r.g1.local,
  local4:r=>r.g4.local,
}
if(a.every((row,i)=>row.paired.generate.line&&b[i].paired.generate.line)){
  for(let i=0;i<a.length;i++){
    const left=a[i].paired.generate.line,right=b[i].paired.generate.line
    assert.equal(left.n,right.n,'Different line samples for '+ids[i])
    assert.equal(left.reference,right.reference,'Different reference contrast for '+ids[i])
  }
  measures.line=r=>r.line.error
}
for(const [name,group] of Object.entries({all:ids,architecture,objects})){
  const rows=ids.map((id,i)=>i).filter(i=>group.includes(ids[i]))
  if(!rows.length)continue
  const results={}
  for(const [metric,get] of Object.entries(measures)){
    const valid=rows.filter(i=>Number.isFinite(get(a[i].paired.generate))&&Number.isFinite(get(b[i].paired.generate)))
    if(!valid.length)continue
    const [x,y]=[a,b].map(data=>valid.map(i=>get(data[i].paired.generate)))
    const avg=values=>+(values.reduce((s,v)=>s+v,0)/values.length).toFixed(3)
    results[metric]={previous:avg(x),current:avg(y),photos:valid.length,improved:valid.filter((_,i)=>y[i]<x[i]).length}
  }
  console.log(name,rows.length)
  console.table(results)
}
