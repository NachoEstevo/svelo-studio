import {$,escape} from './shell.js'

export function graph(photo,ctx) {
  const exif=[photo.iso,photo.lens,photo.aperture,photo.shutter].filter(Boolean)
  const box=document.createElement('section')
  box.className='graph'
  box.innerHTML=`<div class="plot">
    <canvas width="600" height="184" id="hist" aria-label="RGB histogram"></canvas>
    <button class="clip dark" aria-label="Shadow clipping" title="Shadow clipping" data-flag="1"></button>
    <button class="clip light" aria-label="Highlight clipping" title="Highlight clipping" data-flag="2"></button></div>
    <div class="metadata" id="exif">${(exif.length?exif:[photo.width+' × '+photo.height,'sRGB']).map(v=>'<span>'+escape(v)+'</span>').join('')}</div>
    <div class="metadata" id="rgb" hidden><span></span><span></span><span></span><span></span></div>`
  box.querySelectorAll('.clip').forEach(b=>{
    b.onclick=()=>ctx.toggleClip(+b.dataset.flag)
    b.setAttribute('aria-pressed',!!(ctx.clipping&+b.dataset.flag))
  })
  return box
}

export function sampleRGB(rgba){
  if(!$('rgb')) return
  $('exif').hidden=!!rgba
  $('rgb').hidden=!rgba
  if(!rgba) return
  const values=[...rgba.slice(0,3).map((v,i)=>'RGB'[i]+' '+v),'#'+rgba.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()]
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
