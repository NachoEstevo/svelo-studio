import {parseCube,encodeCube,cubes,MAX_CUBE_BYTES} from '../engine/cube.js'
import {escape,notify} from './shell.js'
import {button} from './icons.js'
import {slider} from './controls.js'
import {download} from './dialogs.js'

export function profiles(parent,ctx) {
  const names=Array.from(cubes.values(),cube=>`<option value="${cube.id}">${escape(cube.name)}</option>`)
  parent.innerHTML=`
    <div class="profile row">
      <select aria-label="Perfil LUT"><option value="">Sin perfil</option>${names.join('')}</select>
      ${button('load-cube','Importar LUT .cube','plus','Importar','outline',15)}
    </div>
    <input type="file" accept=".cube" hidden>
    <div class="strength"></div>
    ${button('save-cube','Exportar LUT .cube','export','Exportar LUT .cube','outline',16)}
    <p class="hint">El archivo incluye la luz y el color globales. Los ajustes locales, el encuadre y los efectos quedan en la foto.</p>`
  const select=parent.querySelector('select')
  const input=parent.querySelector('[type=file]')
  select.value=ctx.s.lutId||''
  const apply=id=>{
    ctx.s.lutId=id
    ctx.s.lutAmount=100
    ctx.commit(id?'LUT · '+cubes.get(id).name:'Quitar LUT')
    ctx.refresh()
  }
  select.onchange=()=>apply(select.value)
  const load=parent.querySelector('#load-cube')
  load.onclick=()=>input.click()
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file) return
    try{
      load.disabled=true
      if(file.size>MAX_CUBE_BYTES) throw Error('El archivo .cube debe tener hasta 32 MB.')
      const table=parseCube(await file.text())
      const id=await ctx.storeCube(file.name,table)
      if(parent.isConnected) apply(id)
      else notify('LUT guardada en Perfiles LUT.')
    }catch(e){notify(e.message)}
    finally{load.disabled=false;input.value=''}
  }
  if(ctx.s.lutId) slider(parent.querySelector('.strength'),ctx,ctx.s,'lutAmount',{
    name:'Intensidad de LUT',range:[0,100],reset:100,
  })
  parent.querySelector('#save-cube').onclick=()=>{
    const text=encodeCube(ctx.engine.lut(ctx.s))
    const name=ctx.photo.name.replace(/\.[^.]+$/,'')+'-Luma.cube'
    download(new Blob([text],{type:'application/octet-stream'}),name)
  }
}
