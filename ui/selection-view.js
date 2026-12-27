import {icon} from './icons.js'

// The preview style follows the photographer between layers. It never
// enters edit history, the saved project, or any export path.
export function selectionView(ctx,toggle) {
  const point=toggle.id==='show-range'
  const label=toggle.closest('label')
  const group=document.createElement('div')
  group.className='selection-view'
  label.after(group)
  group.append(label)
  const choices=[point?'Isolated color':'Red overlay','Aqua overlay','White on black']
  const menu=document.createElement('label')
  menu.className='preview-style'
  menu.innerHTML=`<i></i>${icon('down',11)}
    <select id="selection-style" aria-label="Selection preview" aria-keyshortcuts="Shift+O">
      ${choices.map((text,i)=>`<option value="${i}">${text}</option>`).join('')}
    </select>`
  group.append(menu)
  const list=menu.querySelector('select')
  list.disabled=toggle.disabled
  const sync=()=>{
    list.selectedIndex=ctx.selectionStyle||0
    menu.dataset.style=['default','aqua','matte'][list.selectedIndex]
    menu.title=choices[list.selectedIndex]+' · Change preview (Shift O)'
  }
  list.onchange=()=>{
    ctx.selectionStyle=list.selectedIndex
    sync()
    if(!toggle.checked)toggle.click()
    else ctx.draw()
  }
  sync()
}

export function toggleSelectionView(cycle) {
  const list=document.getElementById('selection-style')
  if(!list||list.disabled)return
  if(!cycle)return document.querySelector('#show-mask,#show-range')?.click()
  list.selectedIndex=(list.selectedIndex+1)%list.length
  list.dispatchEvent(new Event('change'))
}
