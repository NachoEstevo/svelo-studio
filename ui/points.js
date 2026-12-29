import {selectionView} from './selection-view.js'
import {sampleColor} from './display.js'
import {maskTitle} from './subject.js'
import {maskPrompt} from '../render/mask-space.js'
import {maxPoints,newPoint,oklch} from '../lib/points.js'
import {button,icon} from './icons.js'
import {$,clamp} from './shell.js'
import {slider,tabs} from './controls.js'

const hex=rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase()
const swatch=p=>sampleColor(p.rgb,p.space)
const label=p=>p.space==='display-p3'?'P3 · '+p.rgb.join(' '):hex(p.rgb)
const name=p=>p.skin?'Skin':'Point Color'

async function limitSubject(ctx,{x,y},kind) {
  const s=ctx.s,point=s.points[ctx.pointIndex]
  const valid=()=>ctx.mode==='point'&&ctx.s===s&&s.points[ctx.pointIndex]===point
  if(!point||ctx.findingSubject)return
  ctx.findingSubject=kind
  ctx.sampling=null
  ctx.refresh()
  try {
    const {autoMask}=await import('../lib/subject.js')
    if(!valid())return
    const {image}=await ctx.maskSource(kind)
    try {
      if(!valid())return
      const prompt=maskPrompt(ctx.photo,s,{x:s.crop.x+x*s.crop.w,y:s.crop.y+y*s.crop.h})
      const bitmap=await autoMask(image,kind,prompt)
      if(valid())await ctx.addBitmapMask(bitmap,kind==='face'?'Face':'Subject',point)
    }finally{image.close()}
  }catch(error){
    if(!valid()||error.name==='AbortError'||/cancell?ed/i.test(error.message))return
    const active=point.enabled&&point.amount&&point.mask===-1&&
      (point.hue||point.chroma||point.lightness||point.uniformHue||point.uniformChroma||point.uniformLight||point.recoverTexture)
    ctx.notify(error.message+(active?' The adjustment still applies across the photo.':''))
  }
  finally{
    ctx.findingSubject=false
    if(ctx.mode==='point')ctx.refresh()
  }
}

export function addSample(ctx,x,y) {
  if(ctx.sampling==='subject'||ctx.sampling==='face')return limitSubject(ctx,{x,y},ctx.sampling)
  const rgb=ctx.sampleBase(x,y)
  const space=ctx.workingP3?'display-p3':undefined
  if(!rgb||oklch(rgb,space)[1]<.004) {
    ctx.notify('Choose a colored area away from white, gray or transparent pixels.')
    return
  }
  const points=ctx.s.points
  if(ctx.sampling==='replace'&&points[ctx.pointIndex]) {
    points[ctx.pointIndex].rgb=rgb
    if(space)points[ctx.pointIndex].space=space
    else delete points[ctx.pointIndex].space
    ctx.commit('Replace color sample')
  }else {
    if(points.length>=maxPoints){ctx.notify('Remove a sample to add another.');return}
    const p=newPoint(rgb,!!ctx.skin)
    if(space)p.space=space
    ctx.pointIndex=points.push(p)-1
    ctx.commit('Sample '+name(p).toLowerCase())
  }
  ctx.pointAnchor={x,y,point:points[ctx.pointIndex]}
  ctx.sampling=null
  ctx.refresh(true)
}

export function pointPanel(panel,ctx) {
  const points=ctx.s.points
  ctx.pointIndex=clamp(ctx.pointIndex||0,0,Math.max(points.length-1,0))
  const p=points[ctx.pointIndex]
  if(!p) {ctx.sampling='add';ctx.showRange=false}
  if(p&&!ctx.sampling) ctx.skin=p.skin
  const area=document.createElement('div')
  area.className='content points'
  panel.append(area)
  const change=label=>{ctx.commit(label);ctx.refresh()}
  tabs(area,['Color','Skin'],ctx.skin?1:0,i=>{
    ctx.skin=!!i
    if(p&&ctx.sampling!=='add'&&ctx.skin!==p.skin){
      const defaults=newPoint(p.rgb,ctx.skin)
      delete p.recoverTexture
      Object.assign(p,{...defaults,hue:p.hue,chroma:p.chroma,lightness:p.lightness,amount:p.amount,mask:p.mask,enabled:p.enabled})
      change('Switch to '+name(p))
    }else ctx.refresh()
  })
  const strip=document.createElement('div')
  strip.className='sample-strip'
  area.append(strip)
  for(const [i,item] of points.entries()){
    const b=document.createElement('button')
    b.className='point-swatch'
    b.title=name(item)+' · '+label(item)
    b.style.setProperty('--sample',swatch(item))
    b.setAttribute('aria-label',b.title)
    b.setAttribute('aria-pressed',item===p&&!ctx.sampling)
    if(!item.enabled)b.innerHTML=icon('hide',13)
    b.onclick=()=>{ctx.pointIndex=i;ctx.sampling=null;ctx.refresh(true)}
    strip.append(b)
  }
  strip.insertAdjacentHTML('beforeend',button('add-point','Sample a new color','picker',points.length?'':ctx.skin?'Pick skin tone':'Pick a color','outline',16))
  const add=$('add-point')
  add.disabled=points.length>=maxPoints
  add.classList.toggle('active',ctx.sampling==='add')
  add.onclick=()=>{ctx.sampling=p&&ctx.sampling==='add'?null:'add';ctx.showRange=false;ctx.refresh()}
  if(points.length)strip.insertAdjacentHTML('beforeend','<small>'+points.length+' / '+maxPoints+'</small>')
  if(ctx.sampling){
    const pickingSubject=ctx.sampling==='subject'
    area.insertAdjacentHTML('beforeend',`<div class="pick-guide">${icon('target',28)}<h3>Click on the photo</h3>
      <p class="hint">${ctx.sampling==='face'?'Click a cheek or forehead to limit this sample to one face.':pickingSubject?'Click inside the person or object to limit this sample to the subject.':ctx.skin?'Sample a cheek or forehead in even light. Use the person’s own skin tone as your reference.':'Choose a color to adjust. Similar colors will respond together.'}</p>
      <div id="live-color"></div>${p?button('cancel-point','Cancel sampling','x','Cancel','outline',14):''}</div>`)
    if(!p&&ctx.skin&&ctx.photo.id!=='demo-portrait'){
      area.insertAdjacentHTML('beforeend','<button class="outline" id="try-portrait"><img src="./assets/photos/portrait.jpg" alt="">Try a sample portrait</button>')
      $('try-portrait').onclick=async()=>{
        const portrait=ctx.library.portraitSample()
        await ctx.select(portrait)
        if(ctx.photo!==portrait)return
        ctx.switchMode('point')
        ctx.skin=true
        ctx.refresh()
      }
    }
    if(p)$('cancel-point').onclick=()=>{ctx.sampling=null;ctx.refresh()}
    return
  }
  const [L,C,H]=oklch(p.rgb,p.space)
  const hue=(H*180/Math.PI+360)%360
  const withHue=h=>'oklch('+L+' '+C+' '+h+')'
  const spectrum=Array.from({length:13},(_,i)=>withHue(hue-180+i*30)).join(',')
  area.insertAdjacentHTML('beforeend',`<div class="row sample-tools">
    <span class="point-chip" style="background:${swatch(p)}"></span><strong>${label(p)}</strong>
    ${button('replace-point','Resample this color','picker','','',16)}
    ${button('toggle-point',p.enabled?'Disable adjustment':'Enable adjustment',p.enabled?'eye':'hide','','',17)}
    ${button('remove-point','Delete sample','trash','','',16)}</div>
    <div class="row sample-options"><label><input type="checkbox" id="show-range" ${ctx.showRange?'checked':''}>Show range</label>
    <select id="point-scope" aria-label="Limit to mask"><option value="-1">Whole photo</option>
      ${ctx.s.masks.map((m,i)=>'<option value="'+i+'">'+maskTitle(m)+' '+(i+1)+(m.enabled?'':' · Hidden')+'</option>').join('')}</select></div>
    ${p.mask<0&&ctx.s.masks.length<6?`<div class="point-limits">
      ${p.skin?button('isolate-face','Limit this sample to one face','subject',ctx.findingSubject==='face'?'Selecting…':'Limit to face','outline',15):''}
      ${button('isolate','Limit this sample to the subject','masks',ctx.findingSubject==='subject'?'Selecting…':'Limit to subject','outline',15)}
    </div>`:''}
    <div class="point-body"></div>`)
  $('replace-point').onclick=()=>{ctx.sampling='replace';ctx.showRange=false;ctx.refresh()}
  $('toggle-point').onclick=()=>{p.enabled=!p.enabled;change(p.enabled?'Enable sample':'Disable sample')}
  $('remove-point').onclick=()=>{points.splice(ctx.pointIndex,1);ctx.showRange=false;change('Delete sample')}
  selectionView(ctx,$('show-range'))
  $('show-range').onchange=e=>{ctx.showRange=e.target.checked;ctx.draw()}
  $('point-scope').value=p.mask
  $('point-scope').onchange=e=>{p.mask=Number(e.target.value);change('Limit sample to mask')}
  for(const [id,kind] of [['isolate','subject'],['isolate-face','face']]){
    const limit=$(id)
    if(!limit)continue
    limit.disabled=!!ctx.findingSubject
    limit.onclick=()=>{
      if(ctx.pointAnchor?.point===p)return limitSubject(ctx,ctx.pointAnchor,kind)
      ctx.sampling=kind;ctx.showRange=false;ctx.refresh()
    }
  }
  const body=area.querySelector('.point-body')
  body.classList.toggle('inactive',!p.enabled)
  function control(parent,key,label,range,colors,reset=0) {
    slider(parent,ctx,p,key,{name:label,range,reset,label:name(p)+' · '+label,track:colors?'linear-gradient(90deg,'+colors+')':undefined})
  }
  if(p.skin) {
    body.insertAdjacentHTML('beforeend','<h3>Skin uniformity</h3>')
    control(body,'uniformHue','Even hue',[0,100])
    control(body,'uniformChroma','Even chroma',[0,100])
    control(body,'uniformLight','Even lightness',[0,100])
    body.insertAdjacentHTML('beforeend','<p class="hint">Keep lightness at zero to preserve natural shading.</p>')
    if(ctx.scene&&ctx.scene.whiteBalanceSource!=='monochrome'){
      const ready=ctx.s.rawDetail&&ctx.s.denoise>0
      body.insertAdjacentHTML('beforeend',`<div class="texture-guide">
        <label><input type="checkbox" id="recover-texture" ${p.recoverTexture?'checked':''}
          ${ready||p.recoverTexture?'':'disabled'} aria-describedby="recover-note">Recover texture</label>
        <p class="hint" id="recover-note">${ready?'Keep fine detail in this range. Check the photo at 100%.':
          'Set luminance noise reduction in Detail → Adaptive to enable recovery.'}</p></div>`)
      $('recover-texture').onchange=e=>{
        if(e.target.checked)p.recoverTexture=true
        else delete p.recoverTexture
        change(p.recoverTexture?'Recover skin texture':'Disable texture recovery')
      }
    }
    body.insertAdjacentHTML('beforeend','<h3>Fine tune</h3>')
  }
  control(body,'hue','Hue shift',[-180,180],spectrum)
  control(body,'chroma','Chroma',[-100,100],'oklch('+L+' 0 '+hue+'),'+withHue(hue)+',oklch('+L+' '+(C*2)+' '+hue+')')
  control(body,'lightness','Lightness',[-100,100],'#121212,'+swatch(p)+',#fff')
  control(body,'amount','Amount',[0,100],null,100)
  const details=document.createElement('details')
  details.innerHTML='<summary>Refine range</summary>'
  details.open=!!ctx.rangeOpen
  details.ontoggle=()=>{if(details.isConnected)ctx.rangeOpen=details.open}
  body.append(details)
  const base=newPoint(p.rgb,p.skin)
  control(details,'hueRange','Hue width',[1,180],null,base.hueRange)
  control(details,'chromaRange','Chroma range',[1,100],null,base.chromaRange)
  control(details,'lightRange','Lightness range',[1,100],null,base.lightRange)
  control(details,'softness','Softness',[0,100],null,base.softness)
  body.insertAdjacentHTML('beforeend',button('reset-point','Reset adjustment','reset','Reset sample','outline',15))
  $('reset-point').onclick=()=>{delete p.recoverTexture;Object.assign(p,base,{mask:p.mask});change('Reset sample')}
  if(p.mask>=0)body.insertAdjacentHTML('beforeend','<p class="hint">Refine the selection in Masks. Turn off Show range to see the finished photo.</p>')
}
