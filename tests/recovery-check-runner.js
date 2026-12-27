import {crops,files} from '../docs/recovery-check/inputs.js'
import {createProbe,score,simulate} from './recovery-check.js'

function decode(file,name,regions){
  const worker=new Worker(new URL('./recovery-check-worker.js',import.meta.url),{type:'module'})
  return new Promise((resolve,reject)=>{
    worker.onerror=event=>reject(Error(event.message||'RAW worker failed.'))
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.samples)
    worker.postMessage({file,name,regions})
  }).finally(()=>worker.terminate())
}

export async function runChecks(selection,variation,progress){
  const chosen=new Map([...selection].map(file=>[file.name.toLowerCase(),file]))
  const has=name=>chosen.has(name.toLowerCase())
  const active=crops.filter(c=>has(c.file)&&(!c.reference||has(c.reference)))
  if(!active.length)throw Error('Choose a listed RAW or an adjacent pair from the Canon bracket.')
  const names=Object.keys(files).filter(name=>active.some(c=>c.file===name||c.reference===name))
  const gl=document.createElement('canvas').getContext('webgl2',{antialias:false,depth:false})
  if(!gl)throw Error('WebGL 2 is required.')
  const probe=createProbe(gl)
  const pending=new Map(),results={v13:[],v12:[]}
  function measure(crop,shot,ref){
    const gain=crop.gain??2**(crop.ev+variation)
    if(!crop.reference)shot=simulate(ref,crop.ev+variation)
    for(const version of ['v13','v12']){
      const added=probe.read(shot,version==='v12')
      const metrics=score(shot,ref,added,gain,!!crop.reference)
      results[version].push({label:crop.label,...metrics})
    }
  }
  try{
    for(const [i,name] of names.entries()){
      progress(i+1,names.length,name)
      const regions=active.filter(c=>c.file===name||c.reference===name)
      const parsed=await decode(chosen.get(name.toLowerCase()),name,regions)
      for(const {label,reference,frame} of parsed){
        const crop=regions.find(c=>c.label===label)
        if(!crop.reference)measure(crop,null,frame)
        else if(reference){
          measure(crop,pending.get(label),frame)
          pending.delete(label)
        }else pending.set(label,frame)
      }
    }
    if(pending.size||results.v13.length!==active.length)throw Error('Incomplete measurement.')
    for(const rows of Object.values(results)){
      rows.sort((a,b)=>active.findIndex(c=>c.label===a.label)-active.findIndex(c=>c.label===b.label))
    }
    return results
  }finally{
    probe.close()
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
