import { $, escape } from './shell.js'
import { button } from './icons.js'
import { download } from './dialogs.js'
import { batchJobs, exportNames, runBatch } from '../lib/project-batch.js'
import { zipPhotos } from '../lib/project-zip.js'

function fields(photos,highPrecision) {
  const webp=document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')
  return `<div class="row"><h2 id="batch-heading">Export ${photos.length} ${photos.length===1?'photo':'photos'}</h2>
    ${button('batch-close','Close batch export','x')}</div>
    <form id="batch-form">
      <label>File names<input type="text" id="batch-name" value="{name}-Svelo" required maxlength="120" spellcheck="false"></label>
      <p class="hint">Use {name}, {n} for sequence or {stars} for rating.</p>
      <div class="batch-options">
        <label>Format<select id="batch-format">
          <option value="jpeg">JPEG</option><option value="png">PNG</option>
          ${highPrecision?'<option value="png16">PNG · 16-bit</option><option value="tiff16">TIFF · 16-bit</option>':''}
          ${webp?'<option value="webp">WebP</option>':''}</select></label>
        <label>Long edge<select id="batch-edge">
          <option value="0">Full resolution</option>
          ${[3840,2560,2048,1920,1350,1080].map(n=>'<option value="'+n+'">'+n+' px</option>').join('')}
          <option value="-1">Custom</option></select></label>
        <label hidden>Pixels<input id="batch-size" type="number" min="1" max="65535" value="1600" required></label>
        <label>Quality (%)<input type="number" id="batch-quality" min="1" max="100" value="94" required></label>
        <label hidden>Color space<select id="batch-space">
          <option value="srgb">sRGB</option><option value="display-p3">Display P3</option></select></label>
        <label>Print resolution<select id="batch-ppi">
          <option value="0">Default</option>${[240,300,360,600].map(n=>'<option value="'+n+'">'+n+' ppi</option>').join('')}</select></label>
      </div>
      <ol class="batch-list">${photos.map(photo=>`<li><img alt="" loading="lazy" src="${escape(photo.thumb)}"><span></span></li>`).join('')}</ol>
      <button class="primary" id="batch-start">Start export</button>
    </form>`
}

function configure(ctx,dialog,photos) {
  dialog.innerHTML=fields(photos,ctx.highPrecision)
  const form=$('batch-form'), pattern=$('batch-name'), format=$('batch-format')
  const size=$('batch-size'), quality=$('batch-quality'), resolution=$('batch-ppi'), edge=$('batch-edge')
  const space=$('batch-space')
  const wide=ctx.wide||photos.every(p=>p.rasterColor||p.data?.process==='scene')
  if(ctx.highPrecision&&photos.every(p=>p.rasterColor)) {
    format.value=photos.every(p=>/\.tiff?$/i.test(p.name))?'tiff16':'png16'
    if(photos.every(p=>p.data.process==='p3-16'))space.value='display-p3'
  }
  const rows=form.querySelectorAll('li span')
  const update=()=>{
    const deep=format.value.endsWith('16')
    resolution.options[0].textContent=format.value==='tiff16'?'Default · 300 ppi':'Default'
    for (const [input,disabled] of [[quality,deep||format.value==='png'],[space,!deep||!wide],
      [resolution,format.value==='webp'],[size,edge.value!=='-1']]) {
      input.disabled=input.parentElement.hidden=disabled
    }
    const names=exportNames(photos,pattern.value,format.value)
    rows.forEach((row,i)=>row.textContent=row.title=names[i])
  }
  form.oninput=update
  update()
  $('batch-close').onclick=()=>dialog.close()
  form.onsubmit=e=>{
    e.preventDefault()
    const jobs=batchJobs(photos,pattern.value,format.value)
    queue(ctx,dialog,jobs,{
      type:'image/'+format.value.replace('16',''),bitDepth:format.value.endsWith('16')?16:8,quality:+quality.value/100,
      colorSpace:space.disabled?'srgb':space.value,
      maxEdge:edge.value==='-1'?+size.value:+edge.value,ppi:resolution.disabled?0:+resolution.value,
    })
  }
}

function queue(ctx,dialog,jobs,options) {
  dialog.innerHTML=`<div class="row"><h2 id="batch-heading">Batch export</h2>
    ${button('batch-close','Close batch export','x')}</div>
    <div id="batch-summary" role="status"></div>
    <progress id="batch-progress" max="${jobs.length}" value="0"></progress>
    <ol class="batch-list batch-results">${jobs.map(job=>`
      <li><img alt="" loading="lazy" src="${escape(job.photo.thumb)}">
        <div><span title="${escape(job.name)}">${escape(job.name)}</span><small>Waiting</small></div>
        <button disabled title="Save this photo">Save</button></li>`).join('')}</ol>
    <p id="batch-error" class="error" role="alert"></p>
    <div class="project-actions">
      <button class="outline" id="batch-cancel">Cancel</button>
      <button class="outline" id="batch-retry" hidden>Retry</button>
      <button class="primary" id="batch-zip" disabled>Download ZIP</button>
    </div>`
  const close=$('batch-close'), cancel=$('batch-cancel'), retry=$('batch-retry'), zip=$('batch-zip')
  const rows=new Map()
  dialog.querySelectorAll('li').forEach((row,i)=>{
    const job=jobs[i]
    rows.set(job,row)
    row.querySelector('button').onclick=()=>download(job.blob,job.name)
  })
  const progress=$('batch-progress'), summary=$('batch-summary')
  let controller
  function update(job) {
    const row=rows.get(job)
    row.querySelector('button').disabled=!job.blob
    row.querySelector('small').textContent=job.status+(job.error?' · '+job.error:
      job.blob?' · '+(job.blob.size/1048576).toFixed(2)+' MiB':' · '+Math.floor(job.progress*100)+'%')
    progress.value=jobs.reduce((sum,item)=>sum+item.progress,0)
    summary.textContent=jobs.filter(j=>j.blob).length+' of '+jobs.length+' ready'
  }
  async function start() {
    controller=new AbortController()
    close.disabled=zip.disabled=retry.hidden=true
    cancel.disabled=cancel.hidden=false
    cancel.textContent='Cancel'
    await runBatch(ctx,jobs,options,controller.signal,update)
    const ready=jobs.filter(j=>j.blob).length
    summary.textContent=ready+' of '+jobs.length+' ready'+(controller.signal.aborted?' · Stopped':ready<jobs.length?' · Some files failed':'')
    close.disabled=false
    zip.disabled=!ready
    cancel.hidden=true
    retry.hidden=ready===jobs.length
    retry.textContent=controller.signal.aborted?'Resume':'Retry failed'
    controller=null
  }
  close.onclick=()=>dialog.close()
  dialog.oncancel=e=>{
    if (controller) {e.preventDefault();cancel.click()}
  }
  cancel.onclick=()=>{
    controller.abort()
    cancel.disabled=true
    cancel.textContent='Stopping…'
  }
  retry.onclick=start
  zip.onclick=()=>{
    try {
      const done=jobs.filter(j=>j.blob)
      download(zipPhotos(done),'Svelo-'+done.length+'.zip')
    } catch (error) { $('batch-error').textContent=error.message }
  }
  start()
}

export function openBatch(ctx,photos) {
  const dialog=document.createElement('dialog')
  dialog.className='batch-dialog'
  dialog.setAttribute('aria-labelledby','batch-heading')
  $('dialog').append(dialog)
  dialog.onclose=()=>dialog.remove()
  configure(ctx,dialog,photos)
  dialog.showModal()
}
