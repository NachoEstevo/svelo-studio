import {maskPrompt} from '../render/mask-space.js'
import {button} from './icons.js'

const names={
  subject:'Subject',sky:'Sky',fastSky:'Sky',background:'Background',people:'People',
  face:'Face',hair:'Hair',skin:'Skin',body:'Body skin',clothes:'Clothes',accessories:'Accessories',
  water:'Water',vegetation:'Vegetation',buildings:'Buildings',mountains:'Mountains',
}
const portraits=[
  ['pick','Pick one face'],['face','All faces'],['people','All people'],['hair','Hair'],
  ['skin','All skin'],['body','Body skin'],['clothes','Clothes'],['accessories','Accessories'],
]

export function maskTitle(mask,otherwise='Mask'){
  return Object.values(names).includes(mask.label)?mask.label:otherwise
}

export function peopleHint(tool,layer){
  const p=document.createElement('p')
  p.className='hint people-hint'
  p.setAttribute('role','status')
  const action=layer?'Select the '+layer+' layer, then choose ':'Choose '
  p.textContent='This mask may include background. '+action+tool+' and draw a box around one person.'
  return p
}

export function setupSubject(container,ctx) {
  container.innerHTML=`<div class="row geo-tools create-mask">
    ${button('new-subject','Click a subject or drag a box around it','subject','Subject','outline')}
    ${button('new-portrait','Select people or portrait regions','people','People','outline')}
    <div class="sky-select">
      ${button('new-sky','Select sky','sky','Sky','outline')}
      ${button('more-scenery','More landscape selections','down','','outline',13)}
    </div>
    </div><div id="portrait-regions" hidden>
      ${portraits.map(([id,label])=>`<button data-select="${id}">${label}</button>`).join('')}
    </div>
    <div id="landscape-regions" hidden>
      <button data-select="water">Water</button>
      <button data-select="vegetation">Vegetation</button>
      <button data-select="buildings">Buildings</button>
      <button data-select="mountains">Mountains</button>
    </div>
    <div class="selection-status" hidden>
      <span role="status"></span><button class="outline">Cancel</button>
    </div>`
  const [subject,people,scenery]=container.firstElementChild.children
  const [sky,more]=scenery.children
  const parts=container.querySelector('#portrait-regions')
  const regions=container.querySelector('#landscape-regions')
  const status=container.lastElementChild
  const controls=container.querySelectorAll('button:not(.selection-status button)')
  const {photo,s}=ctx
  const limit=()=>s.masks.length>=6
  let job,pick
  function end(){
    job?.abort()
    job=null
    if(ctx.cancelSelection===end)ctx.cancelSelection=null
    if(ctx.subjectPick===pick)ctx.subjectPick=null
    for(const b of controls){
      b.disabled=limit()
      b.classList.remove('active')
    }
    status.hidden=parts.hidden=regions.hidden=true
    people.setAttribute('aria-expanded',false)
    more.setAttribute('aria-expanded',false)
  }
  function begin(target,text){
    ctx.cancelSelection?.()
    end()
    const panel=container.parentElement
    const notice=panel?.querySelector('.people-hint')
    if(notice){
      notice.remove()
      panel.querySelector('#mask-list+.hint').hidden=false
    }
    ctx.cancelSelection=end
    target.classList.add('active')
    status.hidden=false
    status.firstElementChild.textContent=text
    for(const b of controls)b.disabled=true
  }
  async function run(kind,target,point) {
    if(limit())return
    begin(target,'Selecting '+names[kind].toLowerCase()+'…')
    const task=job=new AbortController()
    const valid=()=>!task.signal.aborted&&container.isConnected&&ctx.s===s&&ctx.photo===photo&&ctx.mode==='masks'
    let source,uncertain=false
    try {
      const {autoMask}=await import('../lib/subject.js')
      if(!valid())return
      source=await ctx.maskSource(kind,task.signal)
      if(!valid())return
      const bitmap=await autoMask(source.image,kind,maskPrompt(photo,s,point),task.signal,source.skyContext,()=>{uncertain=true})
      if(valid()&&!limit()){
        if(ctx.brush)ctx.brush.mode='add'
        await ctx.addBitmapMask(bitmap,names[kind],null,task.signal)
        // Saving refreshes the panel. Keep the notice with this mask only.
        if(uncertain&&ctx.mode==='masks'&&ctx.s===s&&s.masks[ctx.maskIndex]?.bitmap===bitmap){
          const hint=document.querySelector('#mask-list+.hint')
          if(hint){
            hint.hidden=true
            hint.after(peopleHint('Subject'))
          }
        }
      }
    } catch(e) {
      if(valid()){
        ctx.notify(e.message)
        if(kind==='sky'){
          const quick=document.createElement('button')
          quick.className='outline retry-sky'
          quick.textContent='Try skyline detection'
          quick.onclick=()=>{quick.remove();run('fastSky',sky)}
          container.querySelector('.retry-sky')?.remove()
          container.append(quick)
        }
      }
    } finally {
      source?.image.close()
      if(job===task)end()
    }
  }
  function choose(kind,target,text){
    begin(target,text)
    pick={select:point=>run(kind,target,point)}
    if(kind==='subject'){
      job=new AbortController()
      pick.boxSignal=job.signal
    }
    ctx.subjectPick=pick
  }
  status.lastElementChild.onclick=end
  subject.onclick=()=>choose('subject',subject,'Click an object or drag a box around it.')
  sky.onclick=()=>run('sky',sky)
  for(const [toggle,panel] of [[people,parts],[more,regions]]){
    toggle.setAttribute('aria-controls',panel.id)
    toggle.onclick=()=>{
      const open=panel.hidden
      ctx.cancelSelection?.()
      end()
      panel.hidden=!open
      toggle.classList.toggle('active',open)
      toggle.setAttribute('aria-expanded',String(open))
      if(open)ctx.cancelSelection=end
    }
  }
  for(const b of regions.children)b.onclick=()=>run(b.dataset.select,more)
  for(const b of parts.children)b.onclick=()=>{
    const part=b.dataset.select
    if(part==='pick')choose('face',people,'Click the cheek or forehead of one person.')
    else run(part,people)
  }
  end()
}
