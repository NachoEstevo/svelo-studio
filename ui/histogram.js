import {$,escape} from './shell.js'

export function graph(photo,ctx) {
  const exif=[photo.iso,photo.lens,photo.aperture,photo.shutter].filter(Boolean)
  const space=ctx.display.space==='display-p3'?'Display P3':'sRGB'
  const box=document.createElement('section')
  box.className='graph'
  box.innerHTML=`<div class="plot">
    <canvas width="600" height="184" id="hist" aria-label="${space} histogram"></canvas>
    <button class="clip dark" aria-label="Shadow clipping" title="Shadow clipping" data-flag="1"></button>
    <button class="clip light" aria-label="Highlight clipping" title="Highlight clipping" data-flag="2"></button></div>
    <div class="metadata" id="exif">${exif.length?exif.map(v=>'<span>'+escape(v)+'</span>').join(''):
      `<span>${photo.width} × ${photo.height}</span><span id="hist-space">${space}</span>`}</div>
    <div class="metadata" id="rgb" hidden><span></span><span></span><span></span><span></span></div>`
  box.querySelectorAll('.clip').forEach(b=>{
    b.onclick=()=>ctx.toggleClip(+b.dataset.flag)
    b.setAttribute('aria-pressed',!!(ctx.clipping&+b.dataset.flag))
  })
  return box
}

export function histogramSpace(space) {
  const label=space==='display-p3'?'Display P3':'sRGB'
  $('hist')?.setAttribute('aria-label',label+' histogram')
  if($('hist-space'))$('hist-space').textContent=label
  sampleRGB(null)
}

export function sampleRGB(rgba,space){
  if(!$('rgb')) return
  $('exif').hidden=!!rgba
  $('rgb').hidden=!rgba
  if(!rgba) return
  const rgb=rgba.slice(0,3)
  // Hex notation implies sRGB. Label P3 codes explicitly instead.
  const label=space==='display-p3'?'Display P3':'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()
  const values=[...rgb.map((v,i)=>'RGB'[i]+' '+v),label]
  values.forEach((value,i)=>$('rgb').children[i].textContent=value)
}

export function plot(bins) {
  if(!$('hist')||!bins) return
  const c=$('hist').getContext('2d')
  const {width,height}=c.canvas
  c.clearRect(0,0,width,height)
  const max=Math.max(1,...bins)
  c.globalCompositeOperation='lighter'
  ;['#c0424d','#34aa6a','#3653da'].forEach((color,k)=>{
    c.fillStyle=color
    c.beginPath()
    c.moveTo(0,height)
    for(let i=0;i<256;i++) {
      const n=bins[k*256+i]
      const y=height*(1-.93*Math.pow(n/max,.48))
      c.lineTo(i*width/255,y)
    }
    c.lineTo(width,height)
    c.fill()
  })
}
