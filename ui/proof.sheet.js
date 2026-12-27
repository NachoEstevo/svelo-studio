import {$,escape,modal,notify} from './shell.js'
import {download} from './dialogs.js'
import {icon} from './icons.js'
import {checkPatch,proofDetails} from '../lib/proof-sheet.js'

const drafts=new WeakMap()
const fields=[
  ['lab','Lab or order','Lab name, job number'],
  ['stock','Paper and finish','Stock, surface or coating'],
  ['size','Print size','30 × 45 cm'],
  ['date','Print date'],
  ['light','Viewing light','Booth, illuminant, lux'],
  ['corrections','Lab color correction'],
  ['instrument','Instrument','Meter and calibration date'],
  ['condition','Measurement condition','M1 · D50 · 2° · backing'],
]
const places=['Target','Measured']

function field([id,title,placeholder]) {
  const tag=id==='corrections'?'<select name="corrections"><option>Unconfirmed</option><option>Off</option><option>Applied</option></select>':
    `<input name="${id}" type="${id==='date'?'date':'text'}" maxlength="180" placeholder="${placeholder??''}">`
  return `<label>${title}${tag}</label>`
}

function appendPatch(patch={}) {
  const el=document.createElement('div')
  el.className='proof-patch'
  el.innerHTML=`<div>
      <input aria-label="Patch name" maxlength="100" placeholder="Patch name" value="${escape(patch.name??'')}">
      <output aria-live="polite"></output>
      <button type="button" title="Remove patch" aria-label="Remove patch">${icon('x',15)}</button>
    </div>
    ${places.map(place=>`<div><span>${place}</span>
      ${['L*','a*','b*'].map((axis,i)=>`<input type="number" step="any" ${i===0?'min="0" max="100"':''}
        placeholder="${axis}" aria-label="${place} ${axis}" value="${escape(patch[place.toLowerCase()]?.[i]??'')}">`).join('')}
    </div>`).join('')}`
  $('proof-patches').append(el)
  return el
}

function reading(el) {
  const values=Array.from(el.querySelectorAll('input'),i=>i.value)
  return {name:values[0],target:values.slice(1,4),measured:values.slice(4)}
}

function review(el) {
  const out=el.querySelector('output')
  try {
    const {delta}=checkPatch(reading(el))
    out.textContent='ΔE00 '+(delta?.toFixed(2)??'—')
    out.removeAttribute('title')
  } catch (error) {
    out.textContent='Incomplete'
    out.title=error.message
  }
}

function report(proof,values,patches) {
  const pairs=items=>items.map(([key,value])=>
    `<div><dt>${escape(key)}</dt><dd>${escape(value||'—')}</dd></div>`).join('')
  const lab=values=>values?.map(v=>v.toString()).join(' / ')??'—'
  const rows=patches.map((p,i)=>`<tr><td>${escape(p.name||'Patch '+(i+1))}</td><td>${lab(p.target)}</td>
    <td>${lab(p.measured)}</td><td>${p.delta?.toFixed(2)??'—'}</td></tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <title>${escape(proof[0][1])} · Svelo print check</title>
  <style>
  *{box-sizing:border-box}body{font:14px/1.48 system-ui,sans-serif;max-width:840px;margin:40px auto;padding:0 4%;color:#16211f;overflow-wrap:anywhere}
  header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;border-bottom:2px solid #14675e;padding-bottom:12px}
  strong{font:600 24px Georgia,serif;color:#14675e;letter-spacing:-.03em}h1{font:500 23px Georgia,serif;margin:0}
  h2{font-weight:650;font-size:15px;color:#14675e;margin:24px 0 10px;break-after:avoid}
  dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 24px;margin:0}
  dl div,tr{break-inside:avoid}dt,th,footer{color:#51605d;font-weight:500;font-size:12px}dd{margin:1px 0 0}
  table{width:100%;border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums;table-layout:fixed}
  th,td{border-bottom:1px solid #d7dfdc;padding:5px 8px 5px 0}th:last-child{width:14%}
  p{white-space:pre-wrap;min-height:3em}footer{margin-top:22px;padding-top:12px;border-top:1px solid #d7dfdc}
  @page{margin:16mm}@media print{body{margin:0;max-width:none;padding:0;font-size:10pt}dt,th,footer{font-size:8pt}}
  @media screen and (max-width:500px){body{font-size:13px}dl{grid-template-columns:1fr}h1{font-size:19px}}
  </style></head><body>
  <header><strong>Svelo</strong><h1>Print check sheet</h1></header>
  <h2>Photo and proof</h2><dl>${pairs(proof)}</dl>
  <h2>Print and viewing conditions</h2><dl>${pairs(fields.map(([key,title])=>[title,values[key]]))}</dl>
  ${rows?`<h2>CIELAB readings</h2><table><thead><tr><th>Patch</th><th>Target L* / a* / b*</th>
    <th>Measured L* / a* / b*</th><th>ΔE00</th></tr></thead><tbody>${rows}</tbody></table>`:''}
  <h2>Observations and corrections</h2><p>${escape(values.notes||'—')}</p>
  <footer>Saved ${new Date().toISOString().replace('T',' ').slice(0,16)} UTC · Soft proof settings describe the preview.
    Print details and readings are user entries. ΔE00 requires the same white, observer and measurement conditions.</footer>
  </body></html>`
}

export function openPrintCheck(ctx,saved,back) {
  const {photo}=ctx
  const proof=proofDetails(photo,ctx.s,saved)
  const revision=photo.data.history[photo.data.cursor]
  const draftsForEdit=drafts.get(revision)??new Map()
  drafts.set(revision,draftsForEdit)
  const key=JSON.stringify(proof)
  const draft=draftsForEdit.get(key)
  const details=Object.fromEntries(proof)
  modal('Print check sheet',`<form id="proof-sheet" autocomplete="off">
    <div class="proof-summary">
      <strong>${escape(photo.name)} · ${details['Proof input']}</strong>
      <p class="hint">${escape(saved.file.name)} · ${details.Intent}</p>
    </div>
    <div class="proof-fields">${fields.slice(0,6).map(field).join('')}</div>
    <details id="proof-readings">
      <summary>CIELAB measurements <span>Optional</span></summary>
      <p class="hint">Use the same white, observer and measurement conditions for both readings. Leave a row blank if pending.</p>
      <div class="proof-fields">${fields.slice(6).map(field).join('')}</div>
      <div id="proof-patches"></div>
      <button class="outline" type="button" id="proof-add-patch">${icon('plus',14)}Add patch</button>
    </details>
    <label>Observations and corrections<textarea name="notes" rows="3" maxlength="5000"
      placeholder="Lab changes, shadow detail, skin tone, next print…"></textarea></label>
    <p class="hint">Save a printable HTML file beside your project. The draft stays in this tab.</p>
    <p class="error" id="sheet-error" role="alert"></p>
    <div class="proof-actions"><button type="button" class="outline" id="proof-back">Back</button>
      <button class="primary" id="proof-save-sheet">Save sheet</button></div>
  </form>`,'proof-sheet-dialog')
  const form=$('proof-sheet'),group=$('proof-readings'),patches=$('proof-patches')
  const error=$('sheet-error')
  for (const [k,v] of Object.entries(draft?.values??{})) form.elements.namedItem(k).value=v
  for (const patch of draft?.patches??[]) review(appendPatch(patch))
  group.open=!!draft?.expanded
  function snapshot() {
    const state={values:Object.fromEntries(new FormData(form)),patches:Array.from(patches.children,reading),expanded:group.open}
    draftsForEdit.set(key,state)
    return state
  }
  group.ontoggle=()=>{
    if (!form.isConnected) return
    if (group.open&&!patches.childElementCount) review(appendPatch())
    snapshot()
  }
  $('proof-back').onclick=back
  $('proof-add-patch').onclick=()=>{
    const el=appendPatch()
    review(el)
    el.querySelector('input').focus()
    snapshot()
  }
  patches.onclick=e=>{
    const patch=e.target.closest('button')?.closest('.proof-patch')
    if (!patch) return
    patch.remove()
    error.textContent=''
    snapshot()
  }
  form.oninput=e=>{
    const patch=e.target.closest('.proof-patch')
    if (patch) review(patch)
    error.textContent=''
    snapshot()
  }
  form.addEventListener('invalid',()=>{group.open=true},true)
  form.onsubmit=e=>{
    e.preventDefault()
    const {values,patches:rows}=snapshot()
    const checked=[]
    for (const [index,row] of rows.entries()) {
      try {
        const patch=checkPatch(row)
        if (patch.name||patch.target||patch.measured) checked.push(patch)
      } catch (err) {
        group.open=true
        error.textContent=`Patch ${index+1} · ${err.message}`
        patches.children[index].scrollIntoView({block:'center'})
        return
      }
    }
    const filename=photo.name.replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,96)
    download(new Blob([report(proof,values,checked)],{type:'text/html;charset=utf-8'}),filename+' - Print check.html')
    notify('Print check sheet prepared.')
  }
  $('dialog').scrollTop=0
}
