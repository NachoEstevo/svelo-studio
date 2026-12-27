import {autoMask} from '../lib/subject.js'

export function setupSubject(container,ctx) {
  const row=document.createElement('div')
  row.className='row geo-tools create-mask'
  row.innerHTML=`<button id="new-subject" class="outline" title="Click a person or object">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7">
      <path d="M2 8V3h5m10 0h5v5M2 16v5h5m10 0h5v-5M6 19c0-7 12-7 12 0"/>
      <circle cx="12" cy="8.5" r="3.2"/>
    </svg>Subject</button>
    <button id="new-sky" class="outline" title="Select sky from the upper edge">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7">
        <path d="M7 18a4.6 4.6 0 1 1 0-9.2A6.3 6.3 0 0 1 19 11a3.6 3.6 0 0 1-.7 7H7Z"/>
      </svg>Sky</button>`
  container.append(row)
  const [subject,sky]=row.children
  const {photo}=ctx
  const limit=()=>ctx.s.masks.length>=6
  subject.disabled=sky.disabled=limit()
  let job
  function end(){
    job?.abort()
    job=null
    if(ctx.subjectPick===pick) ctx.subjectPick=null
    subject.classList.remove('active')
    subject.setAttribute('aria-pressed',false)
    subject.disabled=sky.disabled=limit()
    subject.lastChild.textContent='Subject'
    sky.lastChild.textContent='Sky'
  }
  async function run(kind,point) {
    end()
    const button=point?subject:sky
    const task=new AbortController()
    job=task
    ctx.notify(point?'Selecting subject…':'Selecting sky…',650)
    button.lastChild.textContent='Cancel'
    if(point) sky.disabled=true
    else subject.disabled=true
    const valid=()=>!task.signal.aborted&&row.isConnected&&ctx.photo===photo&&ctx.mode==='masks'
    let source
    try {
      source=await ctx.maskSource()
      let bitmap
      try {
        if(!valid())return
        bitmap=await autoMask(source,kind,point,task.signal)
      }finally {source.close?.()}
      if(valid()&&!limit()) {
        if(ctx.brush) ctx.brush.mode='add'
        await ctx.addBitmapMask(bitmap,point?'Subject':'Sky')
      }
    } catch(e) {
      if(valid()) ctx.notify(e.message)
    } finally {
      source?.close?.()
      if(job===task) end()
    }
  }
  const pick=point=>run('subject',point)
  ctx.subjectPick=null
  subject.onclick=()=>{
    if(job||ctx.subjectPick===pick) return end()
    ctx.subjectPick=pick
    subject.classList.add('active')
    subject.setAttribute('aria-pressed',true)
    subject.lastChild.textContent='Pick subject'
    ctx.notify('Click inside a person or object to select it.')
  }
  sky.onclick=()=>job?end():run('sky')
}
