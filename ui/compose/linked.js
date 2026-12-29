import {$,modal,escape,notify} from '../shell.js'
import {addLayer} from '../../lib/compose/document.js'
import {aligned,linkedTargets,refreshLinked} from '../../lib/compose/linked.js'
import {developedLayer} from './media.js'

function thumbnail(canvas,source){
  const ratio=Math.min(1,480/Math.max(source.width,source.height))
  canvas.width=Math.max(1,Math.round(source.width*ratio))
  canvas.height=Math.max(1,Math.round(source.height*ratio))
  const ctx=canvas.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,0,0,canvas.width,canvas.height)
}

export async function sourceDialog(s){
  const {doc,layer,ctx}=s
  if(layer.type!=='image'||layer.locked||layer.paint)return
  const linked=ctx.library.photos.find(photo=>photo.id===layer.link?.id)
  const photo=linked||ctx.photo
  const source=await s.run('Comparing Develop edits',async(signal,progress)=>{
    const image=await developedLayer(ctx,photo,signal,progress,doc)
    const ratio=Math.min(1,480/Math.max(image.width,image.height))
    const bitmap=await createImageBitmap(image.asset,{resizeWidth:Math.max(1,Math.round(image.width*ratio)),
      resizeHeight:Math.max(1,Math.round(image.height*ratio)),resizeQuality:'high'})
    if(signal.aborted){bitmap.close();return}
    return {image,bitmap}
  })
  if(!source)return
  const {image,bitmap}=source
  if(s.signal.aborted||s.doc!==doc){bitmap.close();return}
  const copies=linkedTargets(doc,layer)
  const safe=l=>!l.mask||aligned(l,image)
  const batch=linked&&copies.length>1&&copies.every(safe)
  const note=!safe(layer)?'Framing changed or the link is missing. Place the new photo separately to keep this mask aligned.':
    !linked?'This layer has no matching library source. Link it to the current photo and replace its pixels.':
    !aligned(layer,image)?'Framing changed. The replacement keeps the center and longest edge.':
    'The update keeps the layer position, adjustments and mask.'
  modal(linked?'Update from Develop':'Link to Develop',`<form id="cp-revision">
    <p class="cp-file-summary">${escape(photo.name)} · ${image.width} × ${image.height} px</p>
    <div class="cp-source-pair">
      <div><canvas aria-label="Current source"></canvas>Current source</div>
      <div><canvas aria-label="Develop preview"></canvas>Latest edit</div>
    </div>
    <p>${note}</p>
    ${batch?`<label><input type="checkbox" id="cp-linked-all" checked>Update all ${copies.length} unlocked layers from this photo</label>`:''}
    <button class="primary">${!safe(layer)?'Add as new layer':!linked?'Link and replace':'Update layer'}</button>
    ${layer.link?'<button type="button" id="cp-unlink">Unlink and keep current pixels</button>':''}
    </form>`,'cp-modal')
  const form=$('cp-revision'),[before,after]=form.querySelectorAll('canvas')
  try{
    thumbnail(before,s.sources.get(layer.asset))
    thumbnail(after,bitmap)
  }finally{bitmap.close()}
  const dialog=$('dialog')
  if(batch){
    const all=$('cp-linked-all')
    all.onchange=()=>{form.querySelector('.primary').textContent=all.checked?'Update layers':'Update layer'}
    all.onchange()
  }
  if(layer.link)$('cp-unlink').onclick=()=>{
    dialog.close()
    s.patch({link:null},'Unlink photo')
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(doc!==s.doc)return dialog.close()
    try{
      const next=safe(layer)?refreshLinked(doc,image,!!$('cp-linked-all')?.checked):addLayer(doc,image)
      dialog.close()
      s.run('Updating layers',signal=>s.load(next,safe(layer)?'Update from Develop':'Add Develop edit',signal))
    }catch(error){notify(error.message)}
  }
  // Release the candidate's encoded bytes even if this dialog stays mounted.
  dialog.addEventListener('close',()=>form.remove(),{once:true})
}
