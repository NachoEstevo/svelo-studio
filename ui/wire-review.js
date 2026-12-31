import {sensorToFrame} from '../lib/optics.js'
import {$} from './shell.js'
import {button} from './icons.js'

// Pick anchors on the projected path, including lines crossing a crop
// with both endpoints outside. Keep all labels in the layout even when
// some wires are unchecked so the other numbers never jump.
function visibleWires(marks,view) {
  const wires=[]
  for(const mark of marks){
    const points=[]
    function sample(x,y){
      const [u,v]=sensorToFrame(view,x,y)
      if(u>=0&&u<=1&&v>=0&&v<=1)points.push({u,v})
    }
    sample(mark.x,mark.y)
    const step=Math.min(view.crop.w,view.crop.h)/48
    for(let i=1;i<mark.path.length;i++){
      const [x,y]=mark.path[i-1],[a,b]=mark.path[i]
      const n=Math.min(128,Math.max(1,Math.ceil(Math.hypot(a-x,b-y)/step)))
      for(let k=0;k<=n;k++)sample(x+(a-x)*k/n,y+(b-y)*k/n)
    }
    if(points.length)wires.push({mark,points,number:wires.length+1})
  }
  return wires
}

function placeNumbers(wires) {
  const {width,height}=$('surface').getBoundingClientRect()
  const spacing=Math.min(32,Math.max(26,width/wires.length))
  const used=[]
  // Shorter wires have fewer usable positions. Give them first choice.
  for(const wire of [...wires].sort((a,b)=>a.points.length-b.points.length)){
    const center=wire.points[0]
    let best=-Infinity
    for(const {u,v} of wire.points){
      const x=u*width,y=v*height
      const edge=Math.min(x,width-x,y,height-y)
      const gap=Math.min(spacing,...used.map(p=>Math.max(Math.abs(x-p.x),Math.abs(y-p.y))))
      const distance=Math.hypot(x-center.u*width,y-center.v*height)
      const score=gap-2*Math.max(0,15-edge)-distance/(width+height||1)
      if(score>best){
        best=score
        wire.u=u
        wire.v=v
      }
    }
    used.push({x:wire.u*width,y:wire.v*height})
  }
}

export function wireFinder(area,ctx,view,limit,update) {
  const find=document.createElement('button')
  find.id='find-wires'
  find.className='outline'
  find.textContent='Find wires'
  area.querySelector('.hint').before(find)
  find.onclick=async()=>{
    const {s,photo,mode}=ctx
    const room=limit-s.heals.length
    if(room<=0)return ctx.notify('Up to '+limit+' repairs per photo.')
    if(ctx.compare)$('compare').click()
    ctx.cancelSelection?.()
    const task=new AbortController()
    const {signal}=task
    const panel=document.createElement('div')
    panel.id='wire-review'
    panel.innerHTML=`<div class="row"><strong role="status">Finding wires…</strong>
      ${button('wire-cancel','Cancel','','Cancel')}</div>`
    // Detach the manual width controls so brush shortcuts cannot edit an
    // existing repair during review.
    const controls=area.querySelector('.repair-controls')
    controls.replaceWith(panel)
    const cancel=$('wire-cancel')
    const valid=()=>!signal.aborted&&panel.isConnected&&ctx.photo===photo&&ctx.s===s&&
      ctx.mode===mode&&ctx.opticTool==='patch'&&!ctx.composing&&$('busy').hidden
    let resize
    function clear(){
      resize?.disconnect()
      observer.disconnect()
      task.abort()
      panel.replaceWith(controls)
      ctx.wireReview=null
      if(ctx.wirePreview){
        ctx.wirePreview=null
        if(ctx.s===s&&ctx.photo===photo)ctx.draw()
      }
      if(ctx.cancelSelection===clear)ctx.cancelSelection=null
    }
    function stop(message){
      const focus=panel.contains(document.activeElement)
      clear()
      update()
      if(focus)find.focus({preventScroll:true})
      if(message)ctx.notify(message)
    }
    // Compose suspends Develop without rebuilding the panel. Switching
    // photos also starts a load before replacing the active settings.
    const observer=new MutationObserver(()=>{if(!valid())stop()})
    observer.observe($('studio'),{attributes:true,attributeFilter:['inert']})
    observer.observe($('busy'),{attributes:true,attributeFilter:['hidden']})
    ctx.cancelSelection=clear
    ctx.wireReview=[]
    cancel.onclick=()=>stop()
    window.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||$('dialog').open||!$('menu').hidden||!valid())return
      e.preventDefault()
      e.stopPropagation()
      stop()
      find.focus({preventScroll:true})
    },{capture:true,signal})
    cancel.focus({preventScroll:true})
    update()
    try{
      const {findWires}=await import('../lib/find-wires.js')
      signal.throwIfAborted()
      const image=await ctx.fullSource(signal)
      signal.throwIfAborted()
      const marks=await findWires(image,{signal,existing:s.heals})
      if(!valid())return
      const wires=visibleWires(marks,view)
      if(!wires.length)return stop('No wires found. Try tracing a line.')
      const status=panel.querySelector('strong')
      status.textContent=wires.length===1?'1 wire found':wires.length+' wires found'
      panel.insertAdjacentHTML('beforeend',`<p class="hint">Tap a number here or on the photo. Only highlighted wires will be removed.${wires.length>room?' Choose up to '+room+'.':''}</p>
        <div class="tabs" role="group" aria-label="Wire removal view">
          <button id="wire-paths">Show wires</button>
          <button id="wire-preview">Preview</button>
        </div>
        <div class="wire-list">${wires.map(({number})=>`<label><input id="wire-choice-${number}" type="checkbox" aria-label="Wire ${number}" ${number<=room?'checked':''}>${number}</label>`).join('')}</div>
        <div class="row"><button id="wire-all">All</button><button id="wire-none">None</button>
        <button class="primary" id="wire-apply"></button></div>`)
      const checks=[...panel.querySelectorAll('input')]
      const apply=$('wire-apply')
      const paths=$('wire-paths'),preview=$('wire-preview')
      ctx.wireReview=wires
      let showing=false,selected=[]
      paths.onclick=()=>{showing=false;sync()}
      preview.onclick=()=>{showing=true;sync()}
      function sync(){
        for(const wire of wires)wire.checked=checks[wire.number-1].checked
        selected=wires.filter(wire=>wire.checked).map(wire=>wire.mark)
        apply.textContent='Apply ('+selected.length+')'
        apply.disabled=!selected.length||selected.length>room
        preview.disabled=selected.length>room
        if(preview.disabled)showing=false
        for(const [button,active] of [[paths,!showing],[preview,showing]]){
          button.classList.toggle('active',active)
          button.setAttribute('aria-pressed',active)
        }
        const previous=ctx.wirePreview
        ctx.wirePreview=showing?selected:null
        if(previous||showing)ctx.draw()
        update()
      }
      panel.onchange=e=>{
        e.target.focus({preventScroll:true})
        sync()
      }
      $('wire-all').disabled=wires.length>room
      for(const id of ['wire-all','wire-none'])$(id).onclick=()=>{
        for(const box of checks)box.checked=id==='wire-all'
        sync()
      }
      apply.onclick=()=>{
        if(!valid())return
        if(!selected.length||s.heals.length+selected.length>limit)return
        clear()
        ctx.patchSource=null
        ctx.healIndex=s.heals.push(...selected)-1
        ctx.commit('Remove wires')
        ctx.refresh()
        $('find-wires')?.focus({preventScroll:true})
      }
      function layout(){
        if(!valid())return
        placeNumbers(wires)
        sync()
      }
      resize=new ResizeObserver(layout)
      resize.observe($('surface'))
      layout()
    }catch(error){
      if(valid())stop(error.message||'Could not find wires.')
    }
  }
}
