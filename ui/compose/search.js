import {canRetouch,canRepair} from '../../lib/compose/repair.js'
import {modKey} from '../shell.js'
import {findTools} from '../palette.js'
import {keys,toolNames,isSelection,supportsMask} from './shell.js'

export function composeSearch(s){
  const items=[]
  if(canRetouch(s.doc))items.push(
    {label:'Remove object',tags:'retouch heal delete distraction quitar objeto',run:()=>s.command('remove-open')},
    {label:'Quick brush',tags:'remove small object quick brush pincel rápido',run:()=>s.command('remove-quick')})
  const repair=canRepair(s.doc)&&isSelection(s.tool)
  for(const [key,id] of Object.entries(keys)){
    if(id==='subject'&&!s.layer.locked&&supportsMask(s.layer,'brush')){
      items.push({label:s.layer.paint?'Erase paint':'Erase with layer mask',key:'E',
        tags:'borrar eraser hide pixels transparent',run:()=>s.command('eraser')})
    }
    if(isSelection(id)&&!supportsMask(s.layer,id))continue
    const tags=({subject:repair?'subject people':'subject people erase remove object borrar objeto',wand:'wand',shape:'lasso rectangle ellipse',hand:'hand',retouch:'patch heal clone wires cable retoque reparar'})[id]
    items.push({label:toolNames[id]||'Add text',tags,key:key.toUpperCase(),run:()=>s.command(id)})
  }
  for(const [id,label,key] of [
    ['image','Place photo'],['fill','Add color fill'],['adjustment','Add adjustment layer'],
    ['new-paint','Add paint layer'],['copy','Duplicate layer',modKey+' J'],['rename','Rename layer'],
    ['group','Group layers',modKey+' G'],
    ['size','Canvas size'],['snap','Snap to canvas'],['fit','Fit canvas','0'],['actual','Zoom to 100%','1'],
    ['plus','Zoom in','+'],['minus','Zoom out','−'],['focus','Focus mode','F'],
    ['file','Project and canvas options'],['open','Open composition',modKey+' O'],
    ['export','Export composition',modKey+' E'],['develop','Return to Develop','Shift C'],
    ['help','Keyboard shortcuts','?']
  ]){
    if(!s.root.querySelector(`[data-cmd="${id}"]`)?.disabled)items.push({label,key,picker:id==='open',run:()=>s.command(id)})
  }
  if(s.layer.type==='text'&&!s.layer.locked){
    const linked=!!s.layer.smartId
    items.push({label:'Edit text',run:()=>s.command('edit-text')},
      {label:linked?'Make text independent':'Convert to Smart Text',tags:'smart object linked type',
        run:()=>s.command(linked?'detach-text':'smart-text')})
  }
  if(s.layer.type==='image'&&!s.layer.locked&&!s.layer.paint&&(s.layer.link||!s.layer.mask)){
    items.push({label:s.layer.link?'Update from Develop':'Link to Develop',tags:'source refresh RAW',run:()=>s.command('source')})
  }
  if(repair){
    items.push({label:'Heal selection',tags:'remove erase object patch borrar objeto',run:()=>s.command('heal-selection')})
  }
  findTools('Compose',items)
}
