import {$,escape,modal,notify} from './shell.js'
import {button} from './icons.js'
import {dimensions} from '../render/geometry.js'

function table(items) {
  return items.filter(([,v])=>v).map(([name,v])=>`<div class="values">${escape(name)}<span>${escape(v)}</span></div>`).join('')
}
function photoInfo(p) {
  modal(p.name,`<img alt="" src="${p.thumb}">`+table([
    ['Tamaño',p.width+' × '+p.height+' px'],['Cámara',p.model],['Distancia focal',p.lens],
    ['Apertura',p.aperture],['Obturación',p.shutter],['Sensibilidad',p.iso],
    ['Autoría',p.author],['Origen',p.demo?'Unsplash':'Archivo local'],
  ]))
}

export function download(blob,name) {
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}

function exportDialog(ctx) {
  const {photo,s}=ctx
  const {width,height}=dimensions(photo.width,photo.height,s)
  const webp=document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')
  const basename=photo.name.replace(/\.[^.]+$/,'')+'-Luma'
  modal('Exportar foto',`<form id="export-form">
    <label>Nombre del archivo<input id="base" required maxlength="180" value="${escape(basename)}"></label>
    <label>Formato<select id="format"><option value="jpeg">JPEG</option><option value="png">PNG</option>
      ${webp?'<option value="webp">WebP</option>':''}</select></label>
    <label id="quality-box"><span class="quality">Calidad <span id="percent">94%</span></span>
      <input type="range" id="quality" min="1" max="100" value="94"></label>
    <label>Tamaño<select id="edge"><option value="0">Resolución completa</option>
      ${[3840,2560,2048,1920,1350,1080].filter(n=>n<Math.max(width,height)).map(n=>'<option value="'+n+'">Lado largo de '+n+' px</option>').join('')}
      <option value="-1">Personalizado</option></select></label>
    <label hidden id="custom-box">Lado largo en píxeles<input type="number" min="1" max="${Math.max(width,height)}" value="${Math.min(1600,Math.max(width,height))}" id="custom"></label>
    <div id="download-size" class="hint"><span></span>sRGB · 8 bits</div>
    <p id="export-error" class="error"></p>
    ${button('download','Descargar foto','import','Descargar','primary')}
    </form>`)
  const form=$('export-form')
  function size(){
    return $('edge').value==='-1'?+$('custom').value:+$('edge').value
  }
  function update() {
    $('quality-box').hidden=$('format').value==='png'
    $('percent').textContent=$('quality').value+'%'
    $('custom-box').hidden=$('edge').value!=='-1'
    $('custom').disabled=$('custom-box').hidden
    $('custom').required=!$('custom').disabled
    const scale=Math.min(1,(size()||Infinity)/Math.max(width,height))
    $('download-size').firstElementChild.textContent=Math.max(1,Math.round(width*scale))+' × '+Math.max(1,Math.round(height*scale))+' px'
  }
  update()
  form.oninput=update
  form.onsubmit=async e=>{
    e.preventDefault()
    const format=$('format').value, quality=$('quality').value/100
    const name=($('base').value.trim()||basename)+'.'+(format==='jpeg'?'jpg':format)
    const options={type:'image/'+format,quality,maxEdge:size()}
    const submit=$('download')
    submit.textContent='Exportando…'
    for(const el of form.elements) el.disabled=true
    try{
      const blob=await ctx.exportPhoto(options)
      if(!form.isConnected||!$('dialog').open) return
      download(blob,name)
      $('dialog').close()
      notify(name+' · '+(blob.size/1048576).toFixed(2)+' MB')
    }catch(err){
      if(!form.isConnected) return
      $('export-error').textContent=err.message
      submit.textContent='Reintentar'
      for(const el of form.elements) el.disabled=false
      update()
    }
  }
}

export function dialogs(ctx,library,select) {
  $('keys').onclick=()=>modal('Atajos de teclado',table([
    ['Editar / Recortar','E / R'],['Máscaras / Estilos / Historial','M / P / H'],
    ['Comparar / Ver original','C / Mantener \\'],['Aviso de recorte','J'],['Vista ampliada / Galería','F / G'],
    ['Foto anterior o siguiente','← →'],['Calificar / Quitar estrellas','1–5 / 0'],
    ['Copiar / Pegar ajustes','⌘ C / ⌘ V'],['Deshacer / Rehacer','⌘ Z / ⇧ ⌘ Z'],
    ['Importar / Exportar','⌘ O / ⌘ E'],['Restablecer un control','Doble clic'],
  ])+'<p class="hint">En Windows y Linux, usá Ctrl en lugar de ⌘.</p>')
  $('about').onclick=()=>modal('Luma',`<p>Estudio de fotografía local. El motor de color usa Blood 0.0.24 y WebAssembly. La vista previa y la exportación se procesan con WebGL 2.</p>
    <p>Las fotos y sus ajustes se guardan en este navegador. Si borrás los datos del sitio, se pierde la biblioteca. Conservá tus originales y exportá las fotos terminadas.</p>
    <p class="hint">Importá JPEG, PNG, WebP o AVIF. La compatibilidad con HEIC y HEIF depende del navegador. Las fotos de muestra son de Unsplash.</p>`)
  $('info').onclick=()=>photoInfo(ctx.photo)
  $('export').onclick=()=>exportDialog(ctx)
  $('remove').onclick=()=>{
    const photo=ctx.photo
    modal('Quitar del estudio',`<p>Se quitará «${escape(photo.name)}» con su historial de ajustes. El archivo original en tu equipo queda intacto.</p>
      ${library.photos.length===1?'<p>Al quitar la última foto volverán los ejemplos.</p>':''}
      ${button('confirm-remove','Quitar foto','trash','Quitar foto','danger')}`)
    $('confirm-remove').onclick=async()=>{
      $('dialog').close()
      await library.remove(photo.id)
      await select(library.photos.find(p=>p.id===library.activeId)||library.photos[0])
    }
  }
}
