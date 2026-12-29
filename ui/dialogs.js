import {preferences} from './preferences.js'
import {$,escape,modal,notify,modKey} from './shell.js'
import {button} from './icons.js'
import {dimensions} from '../render/geometry.js'

function table(items) {
  return items.filter(([,v])=>v).map(([name,v])=>`<div class="values">${escape(name)}<span>${escape(v)}</span></div>`).join('')
}
function photoInfo(p) {
  modal(p.name,`<img alt="" src="${p.thumb}">`+table([
    ['Size',p.width+' × '+p.height+' px'],['Camera',p.model],['Focal length',p.lens],
    ['Aperture',p.aperture],['Shutter speed',p.shutter],['Sensitivity',p.iso],
    ['Original color',p.rasterColor&&p.rasterColor+' · 16-bit'],
    ['RAW decoder',p.rawVersion&&'LibRaw '+p.rawVersion],['Sensor white',p.white],['Black level',p.black],
    ['Photographer',p.author],['Source',p.demo?'Unsplash':'Local file'],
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

export function destination(id,label) {
  if(typeof window.showDirectoryPicker!=='function') return ''
  return `<label>Destination<select id="${id}">
    <option value="download">${label}</option><option value="folder">Choose folder…</option>
  </select></label>`
}

export function pickDestination() {
  return window.showDirectoryPicker({id:'svelo-exports',mode:'readwrite'})
}

function exportDialog(ctx) {
  const {photo,s}=ctx
  const {width,height}=dimensions(photo.width,photo.height,s)
  const webp=document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')
  const basename=photo.name.replace(/\.[^.]+$/,'')+'-Svelo'
  modal('Export photo',`<form id="export-form">
    <div class="export-options">
      <div class="export-preview"><img alt="" src="${photo.thumb}"><div><strong id="output-size"></strong>
        <span id="download-size" class="hint"></span></div></div>
      <label>Filename<input id="base" required maxlength="180" value="${escape(basename)}"></label>
      <label>Format<select id="format"><option value="jpeg">JPEG</option><option value="png">PNG</option>
        ${ctx.highPrecision?'<option value="png16">PNG · 16-bit</option><option value="tiff16">TIFF · 16-bit</option>':''}
        ${ctx.scene?'<option value="exr">OpenEXR · 32-bit linear RAW</option>':''}
        ${webp?'<option value="webp">WebP</option>':''}</select></label>
      <label id="space-box" hidden>Color space<select id="output-space">
        <option value="srgb">sRGB · Standard</option><option value="display-p3">Display P3 · Wide gamut</option></select>
        <span id="wide-note" class="hint" hidden>${ctx.scene?'Uses the same linear camera data as the editor. Choose Display P3 in the preview to check your colors.':photo.rasterColor?'Use a color-managed viewer to check Display P3 exports.':'Re-renders the original in Display P3. Colors may differ from the standard edit.'}</span></label>
      <p id="exr-note" class="hint" hidden>Scene-linear HDR at full crop resolution. Includes camera matrix, white balance, calibration, exposure and framing. Skips lens corrections, retouching, masks, looks and tone mapping.</p>
      <label id="quality-box"><span class="quality">Quality <span id="percent">94%</span></span>
        <input type="range" id="quality" min="1" max="100" value="94"></label>
      <label id="size-box">Size<select id="edge"><option value="0">Full resolution</option>
        ${[3840,2560,2048,1920,1350,1080].filter(n=>n<Math.max(width,height)).map(n=>'<option value="'+n+'">Long edge · '+n+' px</option>').join('')}
        <option value="-1">Custom</option></select></label>
      <label hidden id="custom-box">Long edge in pixels<input type="number" min="1" max="${Math.max(width,height)}" value="${Math.min(1600,Math.max(width,height))}" id="custom"></label>
      <details id="density">
        <summary>Print resolution<span id="print-value"></span></summary>
        <select aria-label="Print resolution" id="ppi">
          <option value="0">Use browser default</option>
          <option value="240">240 ppi</option><option value="300">300 ppi</option><option value="360">360 ppi</option>
          <option value="600">600 ppi</option>
        </select>
        <p id="print-size" class="hint" hidden></p>
      </details>
      ${destination('destination','Download')}
    </div>
    <p id="export-error" class="error" role="alert"></p>
    ${button('download','Download photo','import','Download','primary')}
    </form>`,'export-dialog')
  const form=$('export-form')
  const controller=new AbortController()
  $('dialog').addEventListener('close',()=>controller.abort(),{once:true})
  if(ctx.highPrecision&&photo.rasterColor) {
    $('format').value=/\.tiff?$/i.test(photo.name)?'tiff16':'png16'
    if(photo.data.process==='p3-16') $('output-space').value='display-p3'
  }
  // An export can start while the edited filmstrip thumbnail is still pending.
  const img=form.querySelector('img')
  const thumb=$('thumb-'+photo.id)
  if(thumb) {
    const observer=new MutationObserver(()=>{img.src=thumb.src})
    observer.observe(thumb,{attributes:true,attributeFilter:['src']})
    $('dialog').addEventListener('close',()=>observer.disconnect(),{once:true})
  }
  function size(){
    return $('edge').value==='-1'?+$('custom').value:+$('edge').value
  }
  const toFolder=()=>$('destination')?.value==='folder'
  function update() {
    const submit=$('download')
    const action=toFolder()?'Choose folder…':'Download'
    submit.lastChild.textContent=action
    submit.title=action
    submit.setAttribute('aria-label',action)
    const format=$('format').value,deep=format.endsWith('16')
    const exr=format==='exr'
    $('exr-note').hidden=!exr
    $('size-box').hidden=exr
    $('quality-box').hidden=exr||deep||format==='png'
    $('ppi').options[0].textContent=format==='tiff16'?'Default · 300 ppi':'Use browser default'
    $('percent').textContent=$('quality').value+'%'
    $('custom-box').hidden=exr||$('edge').value!=='-1'
    $('custom').disabled=$('custom-box').hidden
    $('custom').required=!$('custom').disabled
    const scale=exr?1:Math.min(1,(size()||Infinity)/Math.max(width,height))
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
    const isWebP=format==='webp'
    const density=+$('ppi').value||(format==='tiff16'?300:0)
    $('output-size').textContent=w+' × '+h+' px'
    $('space-box').hidden=!(deep||exr)||(!ctx.scene&&!ctx.wide&&!photo.rasterColor)
    const wide=!$('space-box').hidden&&$('output-space').value==='display-p3'
    $('wide-note').hidden=exr||!wide
    $('download-size').textContent=(wide?'Display P3 · ':'sRGB · ')+(deep?'16':'8')+'-bit'+(isWebP?'':' · Tagged')
    if(exr){
      const mib=Math.ceil((w*h*12+h*16+420)/1048576)
      $('download-size').textContent=(wide?'Linear P3':'Linear sRGB')+' · Float32 · '+mib+' MiB'
    }
    $('density').hidden=exr||isWebP
    const value=density?density+' ppi':'Browser default'
    $('print-value').textContent=value
    if(density&&!$('density').hidden)$('download-size').textContent+=' · '+value
    $('print-size').hidden=!density
    if(density) {
      const cm=n=>(2.54*n/density).toFixed(1)
      $('print-size').textContent=cm(w)+' × '+cm(h)+' cm. Changing ppi keeps the same pixels.'
    }
  }
  update()
  form.oninput=update
  const print=$('density')
  print.ontoggle=()=>{if(print.open)print.scrollIntoView({block:'nearest'})}
  $('ppi').onchange=()=>print.scrollIntoView({block:'nearest'})
  form.onsubmit=async e=>{
    e.preventDefault()
    const format=$('format').value.replace('16',''), quality=$('quality').value/100
    const base=$('base').value.trim()||basename
    const extension='.'+(format==='jpeg'?'jpg':format)
    let name=base+extension
    const options={type:'image/'+format,quality,maxEdge:size(),bitDepth:$('format').value.endsWith('16')?16:8,ppi:Number($('ppi').value)}
    options.signal=controller.signal
    if((options.bitDepth===16||format==='exr')&&!$('space-box').hidden) options.colorSpace=$('output-space').value
    const submit=$('download')
    $('export-error').textContent=''
    submit.lastChild.textContent=ctx.rawStatus?'Developing at full quality…':'Exporting…'
    for(const el of form.elements) el.disabled=true
    try{
      const folder=toFolder()?await pickDestination():null
      if(!form.isConnected||!$('dialog').open) return
      let blob
      if(format==='exr'){
        const {linearRaw}=await import('../render/linear-raw.js')
        const source=await ctx.fullSource(options.signal)
        options.onProgress=f=>{submit.lastChild.textContent='Exporting HDR · '+Math.round(f*100)+'%'}
        blob=await linearRaw(ctx.engine,source,s,options)
      }else{
        const [rendered,{tagOutput}]=await Promise.all([ctx.exportPhoto(options),import('../render/metadata.js')])
        blob=await tagOutput(rendered,options.ppi)
      }
      if(!form.isConnected||!$('dialog').open) return
      if(folder){
        const {exportBase,saveToFolder}=await import('../lib/folder-output.js')
        name=await saveToFolder(folder,exportBase(base)+extension,blob,controller.signal)
      }else download(blob,name)
      if(!form.isConnected||!$('dialog').open) return
      $('dialog').close()
      notify(name+' · '+(blob.size/1048576).toFixed(2)+' MB')
    }catch(err){
      if(!form.isConnected) return
      $('export-error').textContent=err.name==='AbortError'?'':err.message
      for(const el of form.elements) el.disabled=false
      update()
    }
  }
}

export function shortcuts(){
  modal('Keyboard shortcuts',table([
    ['Find tools',modKey+' K'],['Develop / Compose','Shift C'],
    ['Edit / Crop / Masks','E / R / M'],['Presets / LUTs / History','P / L / H'],
    ['Point Color','D'],['Selection preview / Change style','O / Shift O'],['Compare / Show original','C / Hold \\'],['Clipping warnings','J'],['Inspect color','I / Shift-click'],['Focus / Filmstrip / Library','F / G / B'],
    ['Open or close Retouch','Q'],['Brush or patch width','Alt/Option + scroll · [ ]'],['Pan while zoomed','Hold Space and drag'],
    ['Previous / Next photo','← →'],['Rate / Clear rating','1–5 / 0'],
    ['Copy / Paste settings',modKey+' C / '+modKey+' V'],['Undo / Redo',modKey+' Z / Shift '+modKey+' Z'],
    ['Save or open a project',modKey+' S'],['Import / Export',modKey+' O / '+modKey+' E'],['Reset a slider','Double-click its label'],
  ]))
}

function about(){
  modal('About Svelo',`<p>Svelo is a local photo editor. The color engine runs on Blood 0.0.24 and WebAssembly. WebGL 2 renders the preview and export.</p>
    <p>Your photos and edits live in this browser. Clearing site data removes your library. Keep your originals and download finished work.</p>
    <p class="hint">Import supported camera RAW files, JPEG, PNG, 16-bit RGB TIFF, WebP and AVIF. HEIC and HEIF depend on your browser. Sample photos courtesy of Unsplash.</p>
    <p><a href="/guide/" target="_blank" rel="noopener">Read the studio guide ↗</a></p>
    <p><a href="/guide/compose/" target="_blank" rel="noopener">Work with layers in Compose ↗</a></p>
    <p><a href="/docs/examples/" target="_blank" rel="noopener">Explore five editable photos ↗</a></p>
    <p><a href="/portrait/" target="_blank" rel="noopener">Compare skin texture on a RAW portrait ↗</a></p>
    <p><a href="/LICENSE.txt" target="_blank" rel="noopener">Svelo license ↗</a> · <a href="/credits/" target="_blank" rel="noopener">Third-party credits ↗</a></p>`)
}

export function dialogs(ctx,library,select) {
  $('settings').onclick=()=>preferences(shortcuts,about)
  $('info').onclick=()=>photoInfo(ctx.photo)
  $('export').onclick=()=>exportDialog(ctx)
  $('remove').onclick=async()=>{
    const photo=ctx.photo
    const storage=await import('../lib/compose/storage.js').catch(()=>null)
    const revision=await storage?.compositionRevision(photo.id).catch(()=>undefined)
    if(photo!==ctx.photo||$('dialog').open)return
    modal('Remove photo',`<p>Remove “${escape(photo.name)}” and its edit history from the studio? Your original file stays on your computer.</p>
      ${revision!==null?'<p>This also deletes any composition saved with this photo. Save a separate copy in Compose first if you want to keep your layers.</p>':''}
      ${library.photos.length===1?'<p>Removing the last photo restores the samples.</p>':''}
      <p id="remove-error" class="error" role="alert"></p>
      ${button('confirm-remove','Remove photo','trash','Remove photo','danger')}`)
    $('confirm-remove').onclick=async()=>{
      const button=$('confirm-remove')
      button.disabled=true
      let removed=false
      const removePhoto=async()=>{
        if(!button.isConnected||!$('dialog').open)return false
        removed=await library.remove(photo.id)
        return removed
      }
      let message='Could not remove this photo. Save your work and reload before trying again.'
      try{
        if(revision!==undefined)await storage.removeComposition(photo.id,{revision,removePhoto})
        else if(!library.canRetry||library.status(photo)==='temporary')await removePhoto()
        else message='Could not check for saved layers. Reload before removing this photo.'
      }catch(error){
        if(removed)notify('Could not clear local composition data.')
        else message=error.message||message
      }
      if (!removed) {
        if (button.isConnected) {
          button.disabled=false
          $('remove-error').textContent=message
        }
        return
      }
      if (button.isConnected) $('dialog').close()
      ctx.compositions?.delete(photo.id)
      if (ctx.photo===photo) await select(library.photos.find(p=>p.id===library.activeId)||library.photos[0])
      else ctx.gallery()
    }
  }
}
