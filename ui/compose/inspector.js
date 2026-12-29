import {canRepair} from '../../lib/compose/repair.js'
import {$,escape} from '../shell.js'
import {action,isSelection,options,toolNames} from './shell.js'
import {textStyleDefaults,clipping,clippedPhoto} from '../../lib/compose/document.js'

const labels={
  brightness:'Brightness',contrast:'Contrast',saturation:'Saturation',blur:'Blur',
  x:'X',y:'Y',scale:'Scale %',rotation:'Angle °',size:'Size px',weight:'Weight',lineHeight:'Leading',
  tracking:'Tracking',tolerance:'Tolerance',radius:'Size',hardness:'Hardness',flow:'Opacity',edge:'Radius',
  paintSize:'Size',paintOpacity:'Opacity',strokeWidth:'Width',strokeOpacity:'Opacity',strokeColor:'Outline',
  shadowBlur:'Blur',shadowX:'Offset X',shadowY:'Offset Y',shadowOpacity:'Opacity',shadowColor:'Shadow'
}
const names={image:'Photo',text:'Type',fill:'Color fill',adjustment:'Adjustment'}
const modes=[['replace','Replace'],['add','Add'],['subtract','Subtract'],['intersect','Intersect']]
const kinds=[['subject','Object'],['people','People'],['face','Face'],['skin','Skin'],['hair','Hair'],
  ['body','Body'],['clothes','Clothing'],['accessories','Accessories'],['sky','Sky'],['water','Water'],['vegetation','Vegetation']]
const fonts=['DM Sans','Arial','Georgia','Times New Roman','Helvetica Neue','Verdana','Courier New','serif','monospace']
const format=value=>Number(value.toFixed(2))
const isStyle=key=>Object.hasOwn(textStyleDefaults,key)
const percent=key=>['scale','strokeOpacity','shadowOpacity'].includes(key)
function valueOf(layer,key){
  const value=isStyle(key)?(layer.style||textStyleDefaults)[key]:layer[key]
  return percent(key)?value*100:value
}
function numeric(l,k,min,max,step=1){
  return `<label class="cp-number"><span>${labels[k]}</span>
    <input type="number" data-field="${k}" min="${min}" max="${max}" step="${step}" value="${format(valueOf(l,k))}"></label>`
}
function range(obj,k,min,max,unit='',step=1,pref=false){
  const name=({strokeOpacity:'Outline opacity',shadowOpacity:'Shadow opacity',shadowBlur:'Shadow blur'})[k]
  return `<label class="cp-range">${labels[k]}
    <input type="range" ${name?'aria-label="'+name+'"':''} ${pref?'data-pref':'data-field'}="${k}" value="${format(valueOf(obj,k))}" min="${min}" max="${max}" step="${step}">
    <output data-unit="${unit}">${format(valueOf(obj,k))}${unit}</output></label>`
}
function color(l,k='color'){
  const value=valueOf(l,k)
  return `<div class="cp-color"><input type="color" ${k==='paintColor'?'data-pref':'data-field'}="${k}" aria-label="${labels[k]||'Color'}" value="${value}"><output>${value}</output>
    ${action('sample-'+k,'Sample '+(labels[k]||'color').toLowerCase()+' from canvas','picker')}</div>`
}
function effects(l,s){
  return `<details data-section="style" ${s.sections.style?'open':''}>
    <summary>Outline &amp; shadow</summary>
    <div class="cp-mask-head"><h3>Outline</h3>${color(l,'strokeColor')}</div>
    ${range(l,'strokeWidth',0,128,' px',.5)+range(l,'strokeOpacity',0,100,'%')}
    <div class="cp-mask-head"><h3>Shadow</h3>${color(l,'shadowColor')}</div>
    ${range(l,'shadowOpacity',0,100,'%')+range(l,'shadowBlur',0,256,' px')}
    <div class="cp-duo">${numeric(l,'shadowX',-512,512)+numeric(l,'shadowY',-512,512)}</div>
    ${action('reset-style','Reset outline and shadow','reset','Reset style')}
  </details>`
}
function typeActions(s,l){
  const count=l.smartId?s.doc.layers.filter(layer=>layer.smartId===l.smartId).length:0
  const message=count===1?'Duplicate to share text and style.':count+' linked layers share text and style. Masks and placement stay separate.'
  return `<div class="cp-row cp-quick">
    ${action('eraser','Hide parts of the text with an editable mask (E)','brush',l.mask?'Edit mask':'Erase','outline')}
    ${l.smartId?action('detach-text','Make independent and stop sharing text and style','layers','Unlink','outline'):
      action('smart-text','Convert to Smart Text to share type edits across duplicates','layers','Smart Text','outline')}
    </div>${count?'<p>'+message+'</p>':''}`
}
function typography(l){
  return `<textarea data-field="text" id="cp-text" rows="2" maxlength="4096" spellcheck="false" aria-label="Layer text">${escape(l.text)}</textarea>
    <div class="cp-font">
      <select aria-label="Typeface" data-field="font">${options([...new Set([...fonts,l.font])],l.font)}</select>
      ${color(l)}
    </div>
    <div class="cp-duo">
      ${numeric(l,'size',1,8192)+numeric(l,'weight',100,1000,50)}
      ${numeric(l,'tracking',-1024,1024,.5)+numeric(l,'lineHeight',.5,10,.05)}
    </div>
    <div class="cp-tabs">${['left','center','right'].map(k=>action('align-'+k,'Align '+k,'',k[0].toUpperCase()+k.slice(1),l.align===k?'active':'')).join('')}</div>`
}
function transform(l){
  return `<div class="cp-duo">
    ${numeric(l,'x',-1e7,1e7)+numeric(l,'y',-1e7,1e7)}
    ${numeric(l,'scale',.1,102400,.5)+numeric(l,'rotation',-36000,36000,.5)}
  </div>
  <div class="cp-row cp-fit">
    ${action('fit-layer','Fit inside canvas','','Fit')+action('cover','Fill canvas','','Fill')+action('center','Center on canvas','target')}
    ${action('flipX','Flip horizontal','flip','',l.flipX?'active':'')+action('flipY','Flip vertical','flip','',l.flipY?'active':'')}
    ${action('rotate','Rotate 90°','rotate')}
  </div>`
}
function paintSettings(p){
  return `<div class="cp-tabs">${action('paint-on','Paint pixels','','Paint',p.paintErase?'':'active')+action('paint-off','Erase paint','','Erase',p.paintErase?'active':'')}</div>
    ${color(p,'paintColor')}
    ${range(p,'paintSize',1,320,' px',1,true)+range(p,'paintOpacity',1,100,'%',1,true)}
    <p>Paint on a transparent layer. Hold Alt to switch between paint and eraser.</p>
    ${action('new-paint','Add another paint layer','plus','New paint layer','outline')}`
}
function properties(s){
  const l=s.layer
  const grade=range(l,'brightness',-100,100)+range(l,'contrast',-100,100)+range(l,'saturation',-100,100)
  const reset=action('neutral','Reset adjustments','reset','Reset adjustments')
  if(l.type==='adjustment')return `<p>Adjust layers below this one in the same group. Use a mask to limit the effect.</p>${grade+reset}
    ${action('mask',l.mask?'Edit adjustment mask':'Mask adjustment','brush',l.mask?'Edit mask':'Mask adjustment','outline')}`
  const pair=clipping(s.doc)
  const titleTools=pair.linked?'':action('behind','Place a title behind the foreground','layers','Text behind foreground','cp-behind')+
    action('photo-type','Fill editable text with the photo','type','Photo in text','cp-behind')
  return `${clippedPhoto(s.doc)?action('replace-photo','Change the photo inside this clipping mask','image','Replace photo…','cp-behind'):''}
    ${l.type==='text'?typography(l)+typeActions(s,l)+effects(l,s):l.type==='fill'?color(l)+action('gradient','Create gradient mask','mask','Gradient mask','outline'):''}
    <details data-section="transform" ${l.type!=='text'||s.sections.transform?'open':''}>
      <summary>Transform</summary>${transform(l)}
    </details>
    <details data-section="effects" ${s.sections.effects?'open':''}>
      <summary>Adjustments</summary>
      ${grade+range(l,'blur',0,64,' px',.5)+reset}
    </details>
    ${pair.linked?`<p>${pair.anchor?'This layer shapes the layer above.':'Clipped to the layer below.'} Move each layer separately. Use Release clipping mask to separate the pair.</p>`:''}
    ${l.paint?action('paint','Edit paint layer','paint','Edit paint','outline'):l.type==='image'?`<div class="cp-row cp-quick">
      ${action('subject','Select a subject','subject','Select object','outline')+action('sky','Select sky','sky','Sky','outline')}</div>
      ${l.link||!l.mask?action('source',l.link?'Update from Develop':'Link to Develop','edit',l.link?'Update from Develop…':'Link to Develop…','outline'):''}
      ${titleTools}`:''}`
}

function selectionOptions(s){
  const p=s.prefs
  if(s.tool==='brush'){
    return `<div class="cp-tabs">${action('reveal','Reveal masked pixels','','Reveal',p.erase?'':'active')+action('erase','Hide pixels','','Hide',p.erase?'active':'')}</div>
      ${range(p,'radius',1,320,' px',1,true)+range(p,'hardness',0,100,'%',1,true)+range(p,'flow',1,100,'%',1,true)}
      <p>Paint on the mask. Hold Alt to switch sides.</p>`
  }
  if(s.tool==='wand')return `${range(p,'tolerance',0,100,'',1,true)}
    <label class="cp-check"><input type="checkbox" data-pref="contiguous" ${p.contiguous?'checked':''}>Contiguous pixels</label>
    <p>Click a color to select matching pixels.</p>`
  if(s.tool==='shape')return `<select aria-label="Selection shape" data-pref="shape">
    ${options([['rectangle','Rectangle'],['ellipse','Ellipse'],['lasso','Freehand lasso'],['linear','Linear gradient'],['radial','Radial gradient']],p.shape)}</select>
    <p>${['linear','radial'].includes(p.shape)?'Drag from visible to transparent. Use Invert to reverse the fade.':'Drag inside the layer to define the selection.'}</p>`
  const hint=p.kind==='face'?'Click one face or select all faces.':p.kind==='subject'?'Click an object or draw a box around it.':'Select this region on the active photo.'
  return `<div class="cp-row"><select aria-label="Selection type" id="cp-kind" data-pref="kind">${options(kinds,p.kind)}</select>
    ${p.kind!=='subject'?action('detect','Select '+p.kind,'',p.kind==='face'?'Select all':'Select','primary'):''}</div><p>${hint}</p>
    <label class="cp-check" title="Use original photo detail for the next selection, up to 3,072 px. Takes longer."><input type="checkbox" data-pref="highDetail" ${p.highDetail?'checked':''}>High detail</label>`
}
function selection(s){
  const {layer:l,prefs:p}=s
  const cutout=l.type==='image'&&!clipping(s.doc).linked
  return `${selectionOptions(s)}
    ${s.tool!=='brush'?`<div class="cp-tabs">${modes.map(([k,n])=>action('combine-'+k,n+' selection','',n,p.combine===k?'active':'')).join('')}</div>`:''}
    ${l.mask?`<div class="cp-mask-head"><h3>Layer mask</h3>
        ${action('overlay','Show selection (O)','eye','',s.overlay?'active':'')+action('remove-mask','Remove mask','trash')}</div>
      ${range(p,'edge',1,32,' px',1,true)}
      <div class="cp-row cp-fit">
        ${action('grow','Expand mask','','Grow')+action('shrink','Contract mask','','Shrink')+action('feather','Soften mask edges','','Feather')+action('invert','Invert mask','swap','Invert')}
      </div>
      <div class="cp-row cp-quick">${action('brush','Refine mask','brush','Refine','outline')}${cutout?action('cutout','Copy visible area onto a new layer','layers','Lift selection','outline'):''}</div>
      ${canRepair(s.doc)?action('heal-selection','Restore the full photo and cover a small object on a separate layer','repair','Heal selection','outline'):''}
      ${cutout?action('backdrop','Place an editable color behind the cutout','fill','Add color backdrop','outline'):''}`:
      '<p>Selections become editable masks. Hidden pixels stay in the original.</p>'}`
}

export function inspector(s){
  const el=$('cp-inspector'),l=s.layer
  const selecting=isSelection(s.tool)||s.tool==='paint'
  const title=selecting?toolNames[s.tool]:l.smartId?'Smart Text':l.paint?'Paint layer':names[l.type]
  const id=l.id+'/'+s.tool,scroll=el.dataset.id===id?el.scrollTop:0
  const body=l.locked?`<p>Unlock this layer to edit it.</p>${action('lock','Unlock layer','unlock','Unlock layer','outline')}`:
    !l.visible?`<p>This layer is hidden.</p>${action('show','Show layer','eye','Show layer','outline')}`:
      l.folders?.some(f=>!f.visible||!f.opacity)?'<p>This group is hidden. Check its visibility and opacity in Layers.</p>':
      s.tool==='paint'?paintSettings(s.prefs):selecting?selection(s):properties(s)
  el.innerHTML=`<div class="cp-hd"><h2>${title}</h2>${selecting?action('move','Finish masking','check','Done','cp-done'):
    action('size','Canvas size','crop','Canvas')}</div><div class="cp-fields">${body}</div>`
  el.dataset.id=id
  el.scrollTop=scroll
  el.querySelectorAll('details').forEach(item=>item.ontoggle=()=>{
    if(item.isConnected)s.sections[item.dataset.section]=item.open
  })
}

export function bindInspector(s){
  const el=$('cp-inspector')
  let group
  el.oninput=e=>{
    const f=e.target,{field,pref}=f.dataset
    if(!field&&!pref)return
    const n=f.type==='number'||f.type==='range'
    let value=n?f.valueAsNumber:f.type==='checkbox'?f.checked:f.value
    if(n&&(!Number.isFinite(value)||value<+f.min||value>+f.max))return
    const out=f.nextElementSibling
    if(out?.tagName==='OUTPUT')out.textContent=value+(out.dataset.unit||'')
    if(pref){
      s.prefs[pref]=value
      if(pref==='kind'||pref==='shape')inspector(s)
      return
    }
    if(percent(field))value/=100
    const patch=isStyle(field)?{style:{[field]:value}}:{[field]:value}
    if(field==='text'&&(s.layer.name===s.layer.text.slice(0,48)||s.layer.name==='Text'))patch.name=value.slice(0,48)||'Text'
    s.patch(patch,labels[field]||'Edit '+field,group??={},true)
    if(patch.name){
      const pick=$('cp-layers').querySelector('.cp-current .cp-pick')
      pick.querySelector('span').textContent=pick.title=patch.name
      pick.setAttribute('aria-label','Select '+patch.name)
    }
    if(field==='color'&&s.layer.type==='fill')
      $('cp-layers').querySelector('.cp-current .cp-pick i').style.background=value
  }
  const finish=e=>{
    if(e.target.dataset.field){
      group=null
      if(e.target.type==='number')e.target.value=format(valueOf(s.layer,e.target.dataset.field))
    }
  }
  el.onchange=finish
  el.onfocusout=finish
}
