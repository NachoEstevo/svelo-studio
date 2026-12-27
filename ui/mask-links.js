import {availableMasks,operations} from '../lib/mask-links.js'
import {button} from './icons.js'
import {slider} from './controls.js'
import {maskTitle} from './subject.js'

const labels={add:'Add',subtract:'Subtract',intersect:'Intersect'}
const modes=operations.map(op=>`<option value="${op}">${labels[op]}</option>`).join('')

export function combinePanel(parent,ctx,names) {
  const {masks}=ctx.s,index=ctx.maskIndex
  const active=masks[index]
  if(masks.length<2)return
  const title=i=>maskTitle(masks[i],names[masks[i].type])+' '+(i+1)
  const group=document.createElement('details')
  group.className='mask-range combine'
  group.open=!!active.links?.length
  parent.append(group)
  function update(label){
    ctx.showMask=active.enabled
    ctx.commit(label)
    ctx.refresh()
  }
  const links=active.links||[]
  group.innerHTML='<summary>Combine masks'+(links.length?' · '+links.length:'')+'</summary>'
  links.forEach(({index:source,op},i)=>{
    const label=title(source)
    const row=document.createElement('div')
    row.className='row'
    row.innerHTML=`<select aria-label="How to combine ${label}">${modes}</select>
      <button title="Edit ${label}">${label}</button>
      ${button('unlink-'+i,'Unlink '+label,'x','','',14)}`
    const [mode,jump,remove]=row.children
    mode.value=op
    mode.onchange=()=>{
      links[i].op=mode.value
      update(labels[mode.value]+' · '+label)
    }
    jump.onclick=()=>{
      ctx.maskIndex=source
      ctx.showMask=masks[source].enabled
      ctx.refresh()
    }
    remove.onclick=()=>{
      links.splice(i,1)
      if(!links.length)delete active.links
      update('Unlink '+label)
    }
    group.append(row)
  })
  const available=availableMasks(masks,index)
  if(available.length){
    const row=document.createElement('div')
    row.className='row'
    row.innerHTML=`<select id="link-op" aria-label="Combine operation">${modes}</select>
      <select id="link-mask" aria-label="Combine with mask"><option disabled selected value="">Choose mask…</option>
      ${available.map(i=>`<option value="${i}">${title(i)}</option>`).join('')}</select>`
    const [mode,other]=row.children
    other.onchange=()=>{
      const source=Number(other.value)
      active.links=[...links,{op:mode.value,index:source}]
      update(labels[mode.value]+' · '+title(source))
    }
    group.append(row)
  }
  const help=links.length?'Linked shapes stay active when their adjustments are hidden.':
    available.length?'Edit either shape at any time. Only this mask’s selection changes.':'Every other mask already uses this one.'
  group.insertAdjacentHTML('beforeend','<p class="hint">'+help+'</p>')
}

export function localControls(parent,ctx,mask,overlay){
  parent.insertAdjacentHTML('beforeend','<h3>Local adjustments</h3>')
  const values={density:100,highlights:0,tint:0,...mask}
  for(const key of ['density','exposure','contrast','highlights','shadows','temperature','tint','saturation']){
    const opts=key==='density'?{name:'Mask density',range:[0,100],reset:100}:{}
    slider(parent,ctx,values,key,{...opts,
      rollback(){
        const previous=mask[key],show=ctx.showMask
        return ()=>{
          if(previous===undefined)delete mask[key]
          else mask[key]=previous
          ctx.showMask=overlay.checked=show
        }
      },
      onInput(value){
        mask[key]=value
        if(ctx.showMask&&key!=='density')ctx.showMask=overlay.checked=false
      }
    })
  }
}
