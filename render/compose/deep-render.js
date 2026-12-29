import {layerTree} from '../../lib/compose/document-layer.js'
import {createPng16} from '../../lib/png16.js'
import {outputSize} from './output.js'
import {deepLimit} from './deep.js'
import {loadSources} from './deep-source.js'
import {encodeBand,grade,over} from './deep-color.js'
import {sampler,typeSampler} from './deep-sample.js'
import {groupSampler} from './group-mask.js'

function paintBand(entries,buffers,depth,width,y,h,view){
  const length=width*h*4
  const band=buffers[depth]??=new Float32Array(length)
  band.fill(0,0,length)
  const pixel=new Float64Array(4),top=new Float64Array(4)
  for(const {layer,children,read,clip} of entries){
    if(children){
      const group=paintBand(children,buffers,depth+1,width,y,h,view)
      if(layer.mask){
        const alpha=groupSampler(layer.mask,view)
        let i=3
        for(let row=y;row<y+h;row++)for(let x=0;x<width;x++,i+=4)group[i]*=alpha(x,row)
      }
      for(let i=0;i<length;i+=4)over(band,i,group,i,layer)
    }else if(layer.type==='adjustment'){
      if(!layer.brightness&&!layer.contrast&&!layer.saturation)continue
      for(let i=0;i<length;i+=4){
        if(!band[i+3])continue
        if(read&&!read(pixel,(i/4)%width,y+Math.floor(i/(4*width))))continue
        pixel[0]=band[i]
        pixel[1]=band[i+1]
        pixel[2]=band[i+2]
        if(!read)pixel[3]=1
        grade(pixel,layer)
        over(band,i,pixel,0,layer,true)
      }
    }else{
      let i=0
      for(let row=y;row<y+h;row++)for(let x=0;x<width;x++,i+=4){
        if(!read(pixel,x,row))continue
        if(clip?.read(top,x,row))over(pixel,0,top,0,clip.layer,true)
        over(band,i,pixel,0,layer)
      }
    }
  }
  return band.subarray(0,length)
}

export async function renderDeep(doc,{maxEdge=0,colorSpace='srgb',frames=new Map(),onProgress}={}){
  const message=deepLimit(doc,maxEdge)
  if(message)throw Error(message)
  const {width,height}=outputSize(doc,maxEdge)
  const view={sx:width/doc.width,sy:height/doc.height,colorSpace}
  const assets=new Set()
  const leaves=[]
  const entries=layerTree(doc,layer=>{
    if(layer.asset)assets.add(layer.asset)
    if(layer.mask&&layer.type!=='text')assets.add(layer.mask)
    const item={layer}
    if(layer.type!=='adjustment'||layer.mask)leaves.push(item)
    return item
  })
  let bytes=0
  for(const frame of frames.values())bytes+=frame.pixels.byteLength
  const sources=await loadSources(assets,p=>onProgress?.(.3*p),bytes)
  for(const entry of leaves)entry.read=entry.layer.type==='text'?
    typeSampler(entry.layer,frames.get(entry.layer.id),colorSpace):sampler(entry.layer,sources,view)

  // One reusable 2 MiB band per isolation depth. The PNG writer receives
  // straight, encoded samples only after the whole stack has been composited.
  const buffers=[],rows=Math.max(1,Math.floor(131072/width))
  const png=createPng16(width,height,colorSpace)
  try{
    for(let y=0;y<height;y+=rows){
      const h=Math.min(height-y,rows)
      const band=paintBand(entries,buffers,0,width,y,h,view)
      encodeBand(band)
      await png.write({x:0,y,w:width,h},band)
      onProgress?.(.3+.68*(y+h)/height)
    }
    const blob=await png.finish()
    onProgress?.(1)
    return blob
  }catch(error){
    png.abort()
    throw error
  }
}
