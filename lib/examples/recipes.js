// These are normal Svelo edits. Store each step in the project's own history.
import {defaults,newEdits,record} from '../settings.js'
import {patchPins} from '../patch.js'
import {newMask} from '../geo.js'
import {autoMask} from '../subject.js'
import {newPoint} from '../points.js'
import {newSky} from '../sky.js'
import {packProject} from '../project.js'
import {createRenderer} from '../../render/index.js'
import {prepareMasks,skyBand} from '../../render/brush.js'

function wires(s,save,width,height) {
  // Points traced in the bundled 2560 × 1707 Tokyo photograph.
  const lines=[
    [[1100,461.5],[1280,468.5],[1580,477.5],[1760,482.5],[2000,487.5],[2240,491.2],[2559,494.5]],
    [[1100,485.5],[1280,493.5],[1580,505.2],[1760,509.5],[2000,515.5],[2240,519.5],[2559,522.9]],
    [[1100,497.5],[1280,506.5],[1580,518.5],[1760,524.5],[2000,530.5],[2240,534.5],[2559,538.2]],
  ]
  for(const line of lines){
    const path=line.map(([x,y])=>[x/width,y/height])
    const patch=patchPins(path,width,height,4)
    s.heals.push({...patch,enabled:true,mode:'auto',wireDetail:true,
      radius:4000/Math.min(width,height),opacity:100,feather:22,match:90})
    save('Remove wire '+s.heals.length)
  }
}

async function localEdit(key,s,save,guide,ratio) {
  async function select(kind,label,point){
    const bitmap=await autoMask(guide,kind,point)
    const m={...newMask('brush',s.crop),label,bitmap}
    s.masks.push(m)
    await prepareMasks(s)
    save('Select '+label.toLowerCase())
    return m
  }
  if(key==='sky'){
    const mask=await select('sky','Sky')
    s.sky=newSky(0,'rose',skyBand(mask,ratio))
    save('Replace sky · Rose')
    Object.assign(s.sky,{scale:112,y:-24,light:33,edge:-9,amount:91,exposure:-.12,warmth:5})
    save('Match light on the ridge')
  }
  if(key==='subject'){
    const m=await select('subject','Subject',{box:[.37,.31,.16,.49]})
    m.strokes.push({mode:'erase',size:15,feather:12,flow:100,
      points:[[.39,.67,1],[.465,.653,1],[.46,.78,1],[.39,.78,1]]})
    save('Protect the trousers')
    const point=newPoint([208,92,17])
    Object.assign(point,{hue:145,hueRange:57,lightRange:69,chromaRange:61,chroma:-20,mask:0,softness:70})
    s.points=[point]
    save('Jacket · Point Color')
  }
  if(key==='skin'){
    await select('face','Face',{x:.494,y:.517})
    const point=newPoint([209,142,113],true)
    Object.assign(point,{mask:0,uniformHue:64,uniformChroma:34,uniformLight:0,hue:5,chroma:-9,hueRange:36})
    s.points=[point]
    save('Skin · Even hue and chroma')
  }
  if(key==='water'){
    const mask=await select('water','Water')
    const grad={...newMask('linear',s.crop),x:.5,y:.77,dy:-.19}
    s.masks.push(grad)
    mask.links=[{index:1,op:'intersect'}]
    save('Intersect with a linear gradient')
    Object.assign(mask,{temperature:-33,tint:-22,exposure:.34,saturation:54,highlights:-32})
    save('Cool the reflection')
  }
  await prepareMasks(s)
}

export async function renderExample(example,preview=true) {
  const {key,file,name}=example
  const url=new URL('../../assets/photos/'+file+'.jpg',import.meta.url)
  const response=await fetch(url)
  if(!response.ok)throw Error('Could not load the original photo.')
  const blob=await response.blob()
  const image=await createImageBitmap(blob)
  const {width,height}=image
  const data=newEdits(),s=defaults()
  const photo={name:name+'.jpg',width,height,rating:0,data}
  const save=label=>record(data,s,label)
  const canvas=document.createElement('canvas')
  let renderer
  try{
    renderer=await createRenderer(canvas)
    renderer.display.set('srgb')
    if(key==='patch')wires(s,save,width,height)
    else {
      const input=await renderer.exportImage(image,{},{maxEdge:1536,type:'image/png'})
      const guide=await createImageBitmap(input)
      try{await localEdit(key,s,save,guide,width/height)}
      finally{guide.close()}
    }
    const project=await packProject(photo,blob)
    if(!preview)return {project}
    const render=state=>renderer.exportImage(image,state,{type:'image/png'})
    const before=await render(defaults())
    const after=await render(s)
    return {before,after,project}
  }finally{
    image.close()
    renderer?.dispose()
    // A long trip through the gallery must not exhaust the browser's
    // context limit and evict a studio preview in another tab.
    if(renderer)canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    canvas.width=0
  }
}
