import {filmLooks} from '../lib/film-looks.js'
import {$,modes,tools,modKey} from './shell.js'
import {findTools} from './palette.js'
import {sections} from './panel.js'
import {labels} from './controls.js'
import {shortcuts} from './dialogs.js'

function showPanel(id){
  if($('studio').classList.contains('expanded'))$('full').click()
  $(id).click()
}

function reveal(name,control){
  showPanel('edit')
  const section=$('fold-'+name).closest('section')
  const toggle=section.querySelector('.toggle')
  if(!section.classList.contains('open'))toggle.click()
  const target=section.querySelector(control)||toggle
  target.scrollIntoView({block:'nearest'})
  target.focus({preventScroll:true})
}

export function developSearch(ctx){
  const items=Object.entries(tools).map(([key,id])=>({
    label:modes[id],key:key.toUpperCase(),run:()=>showPanel(id),
    tags:({presets:'film street looks filters '+filmLooks.map(l=>l.name).join(' '),
      cube:'cube looks',crop:'straighten rotate flip',masks:'local adjustments'})[id]
  }))
  // Navigate to the mask control without creating or processing a mask.
  for(const [id,label,tags] of [
    ['subject','Subject mask','object selection'],['portrait','People mask','skin portrait face'],
    ['sky','Sky mask','replace sky'],['brush','Brush mask'],['linear','Linear gradient mask'],
    ['radial','Radial gradient mask']
  ])items.push({label,tags,run:()=>{
    showPanel('masks')
    const target=$('new-'+id)
    target.scrollIntoView({block:'nearest'})
    target.focus({preventScroll:true})
  }})
  items.push({label:'Landscape masks',tags:'water vegetation trees buildings architecture mountains',run:()=>{
    showPanel('masks')
    const more=$('more-scenery')
    if($('landscape-regions').hidden)more.click()
    $('landscape-regions').scrollIntoView({block:'nearest'})
    more.focus({preventScroll:true})
  }})
  items.push({label:'Color match',tags:'reference palette tone transfer',run:()=>reveal('color','#color-match')})
  if(ctx.scene&&ctx.s.rawDetail)items.push({label:'AI denoise',tags:'detail raw noise reduction luminance',
    run:()=>reveal('detail','#ai-denoise')})
  for(const [name,label,keys] of sections){
    items.push({label,run:()=>reveal(name,'.toggle'),tags:({mono:'black white',mix:'hsl',color:'white balance'})[name]})
    for(const id of keys){
      if(!labels[id]||name==='grade')continue
      const cls=({temperature:'.temperature,.kelvin',tint:'.tint,.wbTint'})[id]||'.'+id
      items.push({label:labels[id],tags:label+' '+id,run:()=>reveal(name,`:is(${cls}) input[type=range]`)})
    }
  }
  if(!$('compose-open').disabled)items.push(
    {label:'Remove in Compose',tags:'remove object retouch erase borrar quitar objeto',run:()=>ctx.compose('remove-open')},
    {label:'Quick brush in Compose',tags:'remove small object quick brush pincel rápido',run:()=>ctx.compose('remove-quick')})
  for(const [id,label,key,tags] of [
    ['patch-tool','Patch',null,'clone heal retouch erase eraser remove object wire cable borrar objeto'],
    ['repair-tool','Spot repair',null,'heal retouch erase remove blemish dust borrar mancha']
  ])items.push({label,key,tags,run:()=>{
    showPanel('retouch')
    if($(id).getAttribute('aria-pressed')!=='true')$(id).click()
  }})
  for(const [id,label,key] of [
    ['library','Photo library','B'],['import','Import photos',modKey+' O'],
    ['compose-open','Compose with layers','Shift C'],['project','Open or save a project',modKey+' S'],
    ['export','Export photo',modKey+' E'],['proof','Soft proofing'],['info','Photo information'],
    ['settings','Studio settings'],['copy','Copy settings',modKey+' C'],
    ['compare','Compare before and after','C'],['full','Focus mode','F'],['film','Toggle filmstrip','G'],
    ['plus','Zoom in','+'],['minus','Zoom out','−']
  ])if(!$(id).disabled)items.push({label,key,picker:id==='import',run:()=>$(id).click()})
  items.push({label:'Clipping warnings',key:'J',run:()=>ctx.toggleClip()},
    {label:'Keyboard shortcuts',key:'?',run:shortcuts})
  findTools('Develop',items)
}
