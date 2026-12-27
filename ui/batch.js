import { $, escape } from './shell.js'
import { button } from './icons.js'
import { download, destination, pickDestination } from './dialogs.js'
import { batchJobs, exportNames, runBatch } from '../lib/project-batch.js'
import { createBatchArchive } from '../lib/batch-archive.js'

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
        ${destination('batch-destination','Download ZIP')}
      </div>
      <p class="error" role="alert" id="batch-pick-error"></p>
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
  form.onsubmit=async e=>{
    e.preventDefault()
    const jobs=batchJobs(photos,pattern.value,format.value)
    const options={
      type:'image/'+format.value.replace('16',''),bitDepth:format.value.endsWith('16')?16:8,quality:+quality.value/100,
      colorSpace:space.disabled?'srgb':space.value,
      maxEdge:edge.value==='-1'?+size.value:+edge.value,ppi:resolution.disabled?0:+resolution.value,
    }
    let folder
    if ($('batch-destination')?.value==='folder') {
      const button=$('batch-start')
      button.disabled=true
      try {folder=await pickDestination()}
      catch (error) {
        button.disabled=false
        if (dialog.open) $('batch-pick-error').textContent=error.name==='AbortError'?'':error.message
        return
      }
    }
    if (dialog.open) queue(ctx,dialog,jobs,options,folder)
  }
}

function queue(ctx,dialog,jobs,options,folder) {
  dialog.innerHTML=`<div class="row"><h2 id="batch-heading">Batch export</h2>
    ${button('batch-close','Close batch export','x')}</div>
    <div id="batch-summary" role="status"></div>
    <progress id="batch-progress" max="${jobs.length}" value="0"></progress>
    <p id="batch-mode" class="hint"></p>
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
  const progress=$('batch-progress'), summary=$('batch-summary'), mode=$('batch-mode'), error=$('batch-error')
  const rows=new Map()
  zip.hidden=!!folder
  const resultLabel=folder?' saved':' ready'
  let controller,archive=folder?null:createBatchArchive(),part=1,used=false,limit=''
  let total=0,ready=0
  dialog.querySelectorAll('li').forEach((row,i)=>{
    const job=jobs[i]
    rows.set(job,{row,progress:0,ready:0})
    row.querySelector('button').onclick=()=>{
      download(job.blob,job.name)
      used=true
    }
  })

  function update(job) {
    const state=rows.get(job)
    const done=Number(!!(job.saved||job.blob))
    ready+=done-state.ready
    total+=job.progress-state.progress
    state.ready=done
    state.progress=job.progress
    state.row.querySelector('button').disabled=!job.blob
    state.row.querySelector('button').hidden=!!job.saved
    if (folder&&done) {
      const label=state.row.querySelector('span')
      label.textContent=label.title=job.name
    }
    const size=job.blob?.size
    const detail=job.error||(!done?Math.floor(job.progress*100)+'%':size?(size/1048576).toFixed(2)+' MiB':'')
    state.row.querySelector('small').textContent=job.status+(detail?' · '+detail:'')
    progress.value=total
    summary.textContent=ready+' of '+jobs.length+resultLabel
    mode.textContent=folder?'Saving to '+folder.name+' · Existing names get a number.':archive.streaming?'Writing ZIP to local browser storage.':
      'Local streaming unavailable. Each ZIP can hold up to '+Math.round(archive.limit/1048576)+' MiB.'
  }

  function release(file) {
    if (!file) return
    // Object URLs for a download stay valid for one minute. Give the browser
    // that interval to finish reading its backing file before removing it.
    if (used&&file.streaming) setTimeout(()=>file.remove(),65000)
    else file.remove()
  }
  async function start() {
    controller=new AbortController()
    close.disabled=zip.disabled=retry.hidden=true
    cancel.disabled=cancel.hidden=false
    cancel.textContent='Cancel'
    error.textContent=''
    if (limit) {
      for (const job of jobs) if (job.blob) {
        job.saved=true
        job.status='In ZIP '+part
        delete job.blob
        update(job)
      }
      await archive.remove()
      archive=createBatchArchive()
      part++
      used=false
      limit=''
    }
    try {
      const result=await runBatch(ctx,jobs,options,controller.signal,update,archive,folder)
      limit=result.limit
      if (limit) error.textContent=limit+' Download this ZIP. When it finishes, choose Next ZIP to continue.'
    } catch (cause) {error.textContent=cause.message}
    if (!dialog.open) return release(archive)
    const stopped=controller.signal.aborted
    summary.textContent=ready+' of '+jobs.length+resultLabel+(stopped?' · Stopped':limit?' · ZIP '+part:
      ready<jobs.length?' · Some files failed':'')
    if (archive?.streaming) mode.textContent=archive.count?'ZIP stored locally until you close this dialog.':''
    close.disabled=false
    zip.disabled=!archive?.count
    cancel.hidden=true
    retry.hidden=ready===jobs.length
    retry.disabled=!!limit
    retry.textContent=limit?'Next ZIP':stopped?'Resume':'Retry failed'
    controller=null
  }
  close.onclick=()=>dialog.close()
  dialog.addEventListener('close',()=>controller?controller.abort():release(archive),{once:true})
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
      const suffix=limit||part>1?'-part-'+part:''
      download(archive.download(),'Svelo-'+archive.count+suffix+'.zip')
      used=true
      if (limit) retry.disabled=false
    } catch (cause) {error.textContent=cause.message}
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
