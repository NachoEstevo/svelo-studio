import {removeObject} from '../../lib/compose/repair.js'
import {isShown} from '../../lib/compose/document-layer.js'
import {selectObject,combineMask,createMask,brush,maskBlob,wand,shapeMask,invertMask,shiftMask,featherMask} from '../../lib/compose/selection.js'
import {updateLayer,createLayer,addLayer,selectLayer} from '../../lib/compose/document.js'
import {assetSize} from '../../lib/compose/archive.js'
import {layerBounds} from '../../render/compose/index.js'
import {$,modal,notify} from '../shell.js'
import {peopleHint} from '../subject.js'
import {supportsMask} from './shell.js'

function bitmap(s){
  return s.layer.mask?s.sources.get(s.layer.mask):null
}

// A proxy can be much smaller than the painted mask. Never feed that
// downsampled result back into the next saved PNG.
async function editableMask(s,signal,edit){
  const blob=s.layer.mask,preview=bitmap(s)
  if(!blob)return edit(null)
  const {width,height}=await assetSize(blob)
  signal.throwIfAborted()
  if(preview.width===width&&preview.height===height)return edit(preview)
  const original=await createImageBitmap(blob)
  try{
    signal.throwIfAborted()
    return edit(original)
  }finally{original.close()}
}

export function canMask(s){
  return supportsMask(s.layer,s.tool)&&!s.layer.locked&&isShown(s.layer)
}

export async function putMask(s,canvas,signal,label){
  const blob=await maskBlob(canvas)
  signal.throwIfAborted()
  // Load redraws the inspector. Show the mode the next selection will use.
  const mode=s.prefs.combine
  s.prefs.combine='replace'
  try{await s.load(updateLayer(s.doc,s.doc.activeId,{mask:blob}),label,signal,false)}
  catch(error){s.prefs.combine=mode;throw error}
}

export function selectAt(s,start,end,path=[]){
  if(!canMask(s))return
  const p=s.prefs,src=s.sources.get(s.layer.asset)
  const original=s.tool==='subject'&&p.highDetail?s.layer.asset:null
  return s.run(original?'Selecting in high detail':'Selecting pixels',async signal=>{
    let next,uncertain=false
    if(s.tool==='shape'){
      const {width,height}=maskGrid(s.layer)
      next=shapeMask(width,height,p.shape,path)
    }
    else if(s.tool==='wand')next=await wand(src,start,p.tolerance,signal,p.contiguous)
    else{
      let point=start
      if(start&&end&&p.kind==='subject'){
        const rect=[Math.min(start.x,end.x),Math.min(start.y,end.y),Math.abs(start.x-end.x),Math.abs(start.y-end.y)]
        if(rect[2]>0&&rect[3]>0)point={box:rect}
      }
      next=await selectObject(src,p.kind,point,signal,()=>{uncertain=true},original)
    }
    const result=p.combine==='replace'?next:await editableMask(s,signal,mask=>combineMask(mask,next,p.combine,!!original))
    await putMask(s,result,signal,'Select '+(s.tool==='subject'?p.kind:s.tool==='wand'?'color':p.shape))
    if(uncertain)$('cp-inspector').querySelector('.cp-fields > p')?.replaceWith(peopleHint('Object'))
  })
}

// Type has measured glyph bounds instead of an encoded image. Store a
// normalized mask with enough resolution to survive later type scaling.
function maskGrid(layer){
  if(layer.type!=='text')return layer
  const {width,height}=layerBounds(layer)
  const k=2048/Math.max(1,width,height)
  return {width:width*k,height:height*k}
}

export function stroke(s,point,zoom,erase){
  const l=s.layer
  const preview=bitmap(s),points=[]
  const {width,height}=maskGrid(l)
  const canvas=preview?combineMask(null,preview):createMask(width,height,erase)
  const radius=s.prefs.radius/2*canvas.width/(layerBounds(l).width*zoom*l.scale)
  const options={radius,erase,hardness:s.prefs.hardness/100,opacity:s.prefs.flow/100}
  let last=point
  const draw=to=>{
    if(preview)points.push(to)
    brush(canvas,last,to,options)
    last=to
    s.board.paint()
  }
  s.stroke=canvas
  draw(point)
  return {
    draw,
    async finish(cancel){
      try{
        if(!cancel)await s.run('Saving mask',async signal=>{
          const result=await editableMask(s,signal,mask=>{
            if(mask===preview)return canvas
            const original=combineMask(null,mask)
            const settings={...options,radius:radius*original.width/canvas.width}
            let from=point
            for(const to of points){
              brush(original,from,to,settings)
              from=to
            }
            return original
          })
          await putMask(s,result,signal,'Brush mask')
        })
      }finally{
        s.stroke=null
        s.board.paint()
      }
    }
  }
}

// A lifted cutout and its background share one source. Each transform and
// the new layer mask remain independently editable.
function lift(doc,layer,mask){
  const base=updateLayer(doc,layer.id,{mask:null})
  const copy=createLayer('image',{...layer,id:crypto.randomUUID(),name:'Foreground',mask})
  return addLayer(base,copy)
}

export function maskCommand(s,cmd){
  const {layer:l,doc,prefs:p}=s
  if(!canMask(s))return notify('Choose a visible, unlocked layer to edit its mask.')
  if(cmd==='sky'){
    p.kind='sky'
    s.setTool('subject')
    return selectAt(s)
  }
  if(cmd==='detect')return selectAt(s)
  if(cmd==='reveal'||cmd==='erase'){
    p.erase=cmd==='erase'
    return s.refresh()
  }
  if(cmd.startsWith('combine-')){
    p.combine=cmd.slice(8)
    return s.refresh()
  }
  if(!l.mask)return
  if(cmd==='overlay'){
    s.overlay=!s.overlay
    return s.refresh()
  }
  if(cmd==='remove-mask'){
    s.overlay=false
    return s.patch({mask:null},'Remove mask')
  }
  if(cmd==='heal-selection')return s.run('Healing selection',async signal=>{
    const repaired=await removeObject(doc,signal)
    await s.load(repaired,'Heal selection',signal)
    notify('Repair added above the photo. Hide it to compare.')
  })
  if(cmd==='cutout'){
    s.overlay=false
    s.tool='move'
    return s.change(lift(doc,l,l.mask),'Lift selection')
  }
  return s.run('Refining mask',async signal=>{
    const result=await editableMask(s,signal,mask=>
      cmd==='invert'?invertMask(mask):cmd==='feather'?featherMask(mask,p.edge):
        shiftMask(mask,cmd==='shrink'?-p.edge:p.edge))
    return putMask(s,result,signal,'Refine mask')
  })
}

export function textLayer(doc,text='Text',options={}){
  const size=Math.round(Math.max(12,Math.min(8192,doc.width*.092)))
  return createLayer('text',{text,name:text.slice(0,48)||'Text',size,x:doc.width/2,y:doc.height/2,...options})
}

export function behindDialog(s,example=false){
  const {layer:l,doc}=s
  const mountain=s.ctx.photo.name.includes('Fitz Roy')
  modal('Text behind foreground',`<form id="cp-behind-form">
    <p class="hint">Keep your photo, place a title above it and lift the foreground onto its own layer.</p>
    <label>Title<input id="cp-title" type="text" required maxlength="100" value="${mountain?'PATAGONIA':'STUDIO'}"></label>
    <label>Foreground<select id="cp-foreground">
      ${l.mask?'<option value="mask">Current mask</option>':''}
      <option value="sky">Landscape below the sky</option><option value="people">People</option>
    </select></label>
    <button class="primary">Create layers</button></form>`,'cp-modal')
  $('cp-title').select()
  $('cp-behind-form').onsubmit=e=>{
    e.preventDefault()
    const kind=$('cp-foreground').value,text=$('cp-title').value.trim()
    if(!text)return
    $('dialog').close()
    s.run('Separating the foreground',async signal=>{
      let mask=l.mask,uncertain=false
      if(kind!=='mask'){
        const region=await selectObject(s.sources.get(l.asset),kind,null,signal,()=>{uncertain=true})
        mask=await maskBlob(kind==='sky'?invertMask(region):region)
      }
      const title=textLayer(doc,text,{y:doc.height*(kind==='sky'?.269:.37),weight:790,tracking:doc.width*.002})
      const scale=Math.min(doc.width*.87/layerBounds(title).width,doc.height*.38/layerBounds(title).height)
      const next=selectLayer(lift(doc,l,mask),l.id)
      await s.load(addLayer(next,createLayer('text',{...title,scale})),'Text behind foreground',signal)
      if(uncertain)$('cp-inspector').querySelector('.cp-fields')?.prepend(peopleHint('Object','Foreground'))
    })
  }
  if(example)$('cp-behind-form').requestSubmit()
}
