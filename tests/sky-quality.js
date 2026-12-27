// Count the effect on the rendered photo, including low matte probabilities
// outside a 50% segmentation. Each browser uses its own unedited reference.
import {newMask} from '../lib/geo.js'
import {newSky} from '../lib/sky.js'
import {prepareMasks,skyBand} from '../render/brush.js'
import {createRenderer} from '../render/index.js'
import {autoMask} from '../lib/subject.js'
import {scoreSelection} from './mask-quality.js'

export function skyChanges(truth,before,after,width,height) {
  if(truth.length!==width*height||before.length!==4*truth.length||after.length!==before.length)
    throw Error('Mismatched sky test frames.')
  const result={counts:[0,0],changed:[0,0],neutral:[0,0],stable:[0,0]}
  for(let i=0;i<truth.length;i++){
    const group=truth[i]
    if(group>1)continue
    const k=4*i
    const change=Math.max(Math.abs(before[k]-after[k]),Math.abs(before[k+1]-after[k+1]),Math.abs(before[k+2]-after[k+2]))
    result.counts[group]++
    if(change>8)result.changed[group]++
    if(change===0)result.neutral[group]++
    if(i<4*width||i>=(height-4)*width||i%width<4||i%width>=width-4)continue
    if(truth[i-width*4]===group&&truth[i+width*4]===group&&truth[i-4]===group&&truth[i+4]===group){
      result.stable[group]++
      if(change>8)result['far'+group]=(result['far'+group]||0)+1
    }
  }
  return result
}

export function summarizeChanges(rows) {
  const negative=r=>r.iou===null
  const count=rows.filter(negative)
  const skies=rows.filter(r=>!negative(r))
  const groups=new Set(skies.map(r=>r.group))
  const lines=['Group   Used   Foreground changed   Sky changed']
  for(const key of ['All',...groups]){
    const group=key==='All'?skies:skies.filter(r=>r.group===key)
    const ok=group.filter(r=>!r.empty)
    const sum=(array,c)=>ok.reduce((s,r)=>s+r[array][c],0)
    const changed=c=>sum('counts',c)?(100*sum('changed',c)/sum('counts',c)).toFixed(2)+'%':'—'
    lines.push([key,ok.length+'/'+group.length,changed(0),changed(1)].join('   '))
  }
  if(count.length)lines.push('No sky · '+count.filter(r=>!r.empty).length+'/'+count.length+' accepted')
  return lines.join('\n')
}

export async function skyCheck() {
  const canvas=document.createElement('canvas'),r=await createRenderer(canvas)
  const result=document.createElement('canvas')
  const ctx=result.getContext('2d',{willReadFrequently:true})
  const read=settings=>{
    r.draw(settings)
    result.width=canvas.width
    result.height=canvas.height
    ctx.drawImage(canvas,0,0)
    return ctx.getImageData(0,0,canvas.width,canvas.height).data
  }
  async function measure(entry,file,truth,n){
    const photo=await createImageBitmap(file)
    try{
      const src=n%2?'rose':'blue'
      const start=performance.now()
      let bitmap
      try{bitmap=await autoMask(photo,'sky')}
      catch(e){
        if(!/No clear/.test(e.message))throw e
      }
      const ms=Math.round(performance.now()-start)
      const {width,height}=photo
      let rgba
      if(bitmap){
        result.width=width
        result.height=height
        const image=new Image()
        image.src=bitmap
        await image.decode()
        ctx.drawImage(image,0,0)
        rgba=ctx.getImageData(0,0,width,height).data
      }
      const score={...entry,mode:'sky',src,ms,empty:!bitmap,...scoreSelection(truth,rgba,width,height)}
      if(!bitmap)return score
      const brush={...newMask('brush',{x:0,y:0,w:1,h:1}),bitmap}
      const settings={masks:[brush]}
      await prepareMasks(settings)
      r.setSource(photo)
      const baseline=read({})
      settings.sky=newSky(0,src,skyBand(brush,photo.width/photo.height))
      await prepareMasks(settings)
      const output=read(settings)
      const row=skyChanges(truth,baseline,output,photo.width,photo.height)
      return {...score,...row}
    }finally{photo.close()}
  }
  return {measure,dispose:()=>r.dispose()}
}
