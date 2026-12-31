import {brush,combineMask,createMask} from '../../lib/compose/selection.js'
import {outlineStroke} from '../../lib/compose/outline-stroke.js'
import {notify} from '../shell.js'

export function removalBrush(s,first,alt,toLocal,changed,commit){
  const d=s.removal,l=s.layer,tool=s.prefs.removeTool
  const quick=tool==='quick'&&!d?.mask
  const erase=!quick&&((tool==='erase')!==alt)
  if(erase&&!d?.mask)return notify('Mark the object before erasing part of the selection.')
  const mask=d?.mask?combineMask(null,d.mask):createMask(l.width,l.height,false,true)
  const shield=d?.protection?combineMask(null,d.protection):erase?createMask(mask.width,mask.height,false,true):null
  const radius=s.prefs.removeSize*.5*mask.width/(l.width*l.scale*s.board.view.k)
  const box={left:mask.width,top:mask.height,right:0,bottom:0}
  let last=first
  function draw(to){
    if(quick){
      const x=to.x*mask.width,y=to.y*mask.height
      box.left=Math.min(box.left,x)
      box.top=Math.min(box.top,y)
      box.right=Math.max(box.right,x)
      box.bottom=Math.max(box.bottom,y)
    }
    brush(mask,last,to,{radius,erase,hardness:1})
    if(shield)brush(shield,last,to,{radius,erase:!erase,hardness:1})
    last=to
    s.removeShield=shield
    s.removeBrush=mask
    s.board.paint()
  }
  draw(first)
  return {
    update:p=>draw(toLocal(p)),
    finish(cancel){
      s.removeShield=s.removeBrush=null
      if(cancel||changed()){
        mask.width=mask.height=0
        if(shield)shield.width=shield.height=0
        return
      }
      let local
      if(quick){
        try{
          local=outlineStroke(s.ctx.engine,s.sources.get(l.asset),mask,box,radius)
        }catch{
          notify('Edge detection unavailable. Using the painted area.')
        }
      }
      return commit(mask,shield,quick,local)
    }
  }
}
