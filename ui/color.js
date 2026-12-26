import {slider,swatches,tabs} from './controls.js'
import {clamp,drag} from './shell.js'

const primaries=[['RGB','#e7e9eb'],['Rojo','#ff6e76'],['Verde','#69e295'],['Azul','#7598ff']]
const bands=[['Rojo',0],['Naranja',30],['Amarillo',55],['Verde',119],['Aguamarina',177],['Azul',225],['Púrpura',270],['Magenta',315]]

export function toneCurve(parent,ctx) {
  let channel=0
  const canvas=document.createElement('canvas')
  canvas.className='curve'
  canvas.width=600
  canvas.height=448
  canvas.title='Clic para añadir un punto. Doble clic para quitarlo.'
  const c=canvas.getContext('2d')
  function paint(){
    const points=ctx.s.curves[channel]
    const color=primaries[channel][1]
    const samples=ctx.engine.curve(points)
    c.clearRect(0,0,600,448)
    c.strokeStyle='#44464a'
    c.lineWidth=1.5
    c.beginPath()
    for(let i=1;i<4;i++){
      c.moveTo(i*150,0);c.lineTo(i*150,448)
      c.moveTo(0,i*112);c.lineTo(600,i*112)
    }
    c.moveTo(0,448);c.lineTo(600,0);c.stroke()
    c.strokeStyle=color
    c.lineWidth=4
    c.beginPath()
    samples.forEach((v,i)=>c.lineTo(i*600/1024,(1-v)*448))
    c.stroke()
    for(const [x,y] of points) {
      c.beginPath()
      c.arc(x*600,(1-y)*448,9,0,Math.PI*2)
      c.fillStyle='#202124'
      c.fill()
      c.stroke()
    }
  }
  swatches(parent,primaries,0,i=>{channel=i;paint()})
  parent.append(canvas)
  paint()
  function position(e) {
    const rect=canvas.getBoundingClientRect()
    return [clamp((e.clientX-rect.left)/rect.width,0,1),clamp((rect.bottom-e.clientY)/rect.height,0,1)]
  }
  const nearest=(points,[x,y])=>points.findIndex(([u,v])=>Math.hypot(x-u,(y-v)*.75)<.046)
  drag(canvas,e=>{
    const points=ctx.s.curves[channel]
    const [x,y]=position(e)
    let index=nearest(points,[x,y])
    if(index===-1) {
      if(points.length>=24) return
      const at=points.findIndex(([u])=>Math.abs(x-u)<.012)
      if(at!==-1) index=at
      else {
        index=points.findIndex(([u])=>u>x)
        points.splice(index,0,[x,y])
      }
      points[index][1]=y
      paint();ctx.draw()
    }
    return {
      move(ev){
        let [u,v]=position(ev)
        if(!index||index===points.length-1) u=points[index][0]
        else u=clamp(u,points[index-1][0]+.01,points[index+1][0]-.01)
        points[index]=[u,v]
        paint();ctx.draw()
      },
      end(){ctx.commit('Curva · '+primaries[channel][0])}
    }
  })
  canvas.ondblclick=e=>{
    const points=ctx.s.curves[channel]
    const i=nearest(points,position(e))
    if(i<0) return
    if(i===0||i===points.length-1) points[i][1]=points[i][0]
    else points.splice(i,1)
    paint();ctx.commit('Quitar punto de curva')
  }
  parent.insertAdjacentHTML('beforeend','<p class="hint">Clic para añadir un punto. Doble clic para quitarlo.</p>')
}

export function mixer(parent,ctx){
  const area=document.createElement('div')
  ctx.band??=0
  function select(i){
    ctx.band=i
    area.replaceChildren()
    const [band,h]=bands[i]
    const color=`hsl(${h} 80% 55%)`
    const tracks=[`hsl(${h-35} 85% 56%),${color},hsl(${h+35} 85% 56%)`,`#777,${color}`,`#111,${color},#fff`]
    ;['Tono','Saturación','Luminancia'].forEach((name,j)=>{
      slider(area,ctx,ctx.s.hsl[i],j,{name,label:name+' · '+band,track:'linear-gradient(90deg,'+tracks[j]+')'})
    })
  }
  swatches(parent,bands.map(([name,h])=>[name,`hsl(${h} 90% 60%)`]),ctx.band,select)
  parent.append(area)
  select(ctx.band)
}

export function grade(parent,ctx) {
  const area=document.createElement('div')
  const ranges=['Sombras','Medios','Luces']
  ctx.zone??=0
  function select(i) {
    ctx.zone=i
    const values=ctx.s.grading[i]
    area.innerHTML='<div class="wheel"><div></div></div>'
    const wheel=area.firstChild
    function point(){
      const theta=values[0]*Math.PI/180
      const r=values[1]/2
      wheel.firstChild.style.left=(50+Math.cos(theta)*r)+'%'
      wheel.firstChild.style.top=(50-Math.sin(theta)*r)+'%'
    }
    const sync=['Tono','Saturación','Luminancia'].map((name,j)=>
      slider(area,ctx,values,j,{name,label:name+' · '+ranges[i],cls:['hue','amount','luminance'][j],
        range:[[0,360],[0,100],[-100,100]][j],onInput:point}))
    function update(e) {
      const rect=wheel.getBoundingClientRect()
      const x=(e.clientX-rect.x)/rect.width-.5,y=.5-(e.clientY-rect.y)/rect.height
      values[0]=Math.round((Math.atan2(y,x)*180/Math.PI+360)%360)
      values[1]=Math.min(100,Math.round(Math.hypot(x,y)*200))
      point();sync.forEach(f=>f());ctx.draw()
    }
    drag(wheel,e=>{
      update(e)
      return {move:update,end:()=>ctx.commit('Gradación · '+ranges[i])}
    })
    wheel.ondblclick=()=>{values.fill(0);point();sync.forEach(f=>f());ctx.commit('Restablecer gradación · '+ranges[i])}
    point()
  }
  tabs(parent,ranges,ctx.zone,select)
  parent.append(area)
  slider(parent,ctx,ctx.s,'balance')
  select(ctx.zone)
}
