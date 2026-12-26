import {$,escape} from './shell.js'

export function graph(photo,ctx) {
  const exif=[photo.iso,photo.lens,photo.aperture,photo.shutter].filter(Boolean)
  const box=document.createElement('section')
  box.className='graph'
  box.innerHTML=`<div class="plot">
    <canvas width="600" height="184" id="hist"></canvas>
    <button class="clip dark" aria-label="Aviso de recorte de sombras y luces" title="Aviso de recorte (J)"></button>
    <button class="clip light" aria-label="Aviso de recorte de luces y sombras" title="Aviso de recorte (J)"></button></div>
    <div class="metadata">${(exif.length?exif:[photo.width+' × '+photo.height,'sRGB']).map(v=>'<span>'+escape(v)+'</span>').join('')}</div>`
  box.querySelectorAll('.clip').forEach(b=>b.onclick=()=>ctx.toggleClip())
  box.classList.toggle('warning',ctx.clipping)
  return box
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
