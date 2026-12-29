import {$,notify} from '../shell.js'

// Read only the composite. The checkerboard, handles and mask overlay live
// outside this canvas. Use a separate 1 px surface to keep the preview on GPU.
export function colorPicker(s){
  const board=$('cp-board')
  const sample=document.createElement('canvas')
  sample.width=sample.height=1
  // Document swatches are sRGB hex. Convert from the active preview
  // before sampling so wide RGB bytes are never interpreted as sRGB.
  const ctx=sample.getContext('2d',{colorSpace:'srgb',willReadFrequently:true})
  const chip=document.createElement('div')
  chip.className='cp-swatch'
  chip.hidden=true
  board.append(chip)
  let field,raf,button,active
  function stop(){
    cancelAnimationFrame(raf)
    if(active!=null&&board.hasPointerCapture(active))board.releasePointerCapture(active)
    button?.classList.remove('active')
    board.classList.remove('cp-sampling')
    chip.hidden=true
    field=button=active=null
  }
  function start(target){
    const same=field===target
    stop()
    if(same)return
    field=target
    button=s.root.querySelector('[data-cmd="sample-'+target+'"]')
    board.classList.add('cp-sampling')
    $('cp-cursor').hidden=true
    button?.classList.add('active')
    board.focus({preventScroll:true})
    notify('Pick a color on the canvas. Esc cancels.',1800)
  }
  function read(e){
    const canvas=$('cp-canvas')
    const r=canvas.getBoundingClientRect()
    const x=Math.floor((e.clientX-r.left)/r.width*canvas.width)
    const y=Math.floor((e.clientY-r.top)/r.height*canvas.height)
    if(x<0||x>=canvas.width||y<0||y>=canvas.height)return
    ctx.clearRect(0,0,1,1)
    ctx.drawImage(canvas,x,y,1,1,0,0,1,1)
    const rgba=ctx.getImageData(0,0,1,1).data
    if(!rgba[3])return
    return '#'+[...rgba.slice(0,3)].map(n=>n.toString(16).padStart(2,'0')).join('')
  }
  function update(e){
    const hex=read(e),r=board.getBoundingClientRect()
    chip.hidden=!hex
    if(!hex)return
    chip.style.setProperty('--chip',hex)
    chip.textContent=hex.toUpperCase()
    chip.style.left=Math.max(5,Math.min(r.width-102,e.clientX-r.left-50))+'px'
    chip.style.top=Math.max(4,e.clientY-r.top-64)+'px'
  }
  function event(e){
    if(!field||active!=null&&e.pointerId!==active)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.type==='pointerdown'){
      active=e.pointerId
      board.setPointerCapture(active)
    }
    if(e.type==='pointercancel')return stop()
    cancelAnimationFrame(raf)
    if(e.type!=='pointerup'){
      raf=requestAnimationFrame(()=>update(e))
      return
    }
    const target=field,hex=read(e)
    stop()
    if(!hex)return notify('Choose a visible pixel.')
    if(target==='paintColor')s.prefs.paintColor=hex
    else s.patch(target==='color'?{color:hex}:{style:{[target]:hex}},'Sample color')
    if(target==='paintColor')s.refresh()
    notify(hex.toUpperCase(),1000)
  }
  for(const name of ['pointerdown','pointermove','pointerup','pointercancel'])
    board.addEventListener(name,event,{capture:true,signal:s.signal})
  board.addEventListener('pointerleave',()=>{chip.hidden=true},{signal:s.signal})
  s.signal.addEventListener('abort',stop)
  return {start,stop,get active(){return !!field}}
}
