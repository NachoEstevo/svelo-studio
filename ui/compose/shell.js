import {escape,modKey} from '../shell.js'
import {icon} from '../icons.js'
import {imageTypes} from './media.js'
import {blendModes} from '../../lib/compose/document.js'

export const toolNames={
  move:'Move',hand:'Pan',subject:'Object selection',wand:'Color selection',shape:'Shapes & gradients',retouch:'Retouch',brush:'Mask brush',paint:'Paint'
}
export const keys={v:'move',h:'hand',w:'subject',a:'wand',l:'shape',q:'retouch',b:'brush',p:'paint',t:'text'}
const captions={move:'Move',hand:'Pan',subject:'Object',wand:'Color',shape:'Shape',retouch:'Retouch',brush:'Mask',paint:'Paint'}
export const isSelection=tool=>['subject','wand','shape','brush'].includes(tool)
export const supportsMask=(layer,tool)=>layer.type==='image'||['fill','adjustment','text'].includes(layer.type)&&['brush','shape'].includes(tool)

export function action(command,title,glyph,label='',style=''){
  return `<button type="button" data-cmd="${command}" class="${style}" title="${escape(title)}" aria-label="${escape(title)}">
    ${glyph?icon(glyph,18):''}${label?'<span>'+label+'</span>':''}</button>`
}
export function options(values,current){
  return values.map(o=>{
    const [id,name]=Array.isArray(o)?o:[o,o]
    return `<option value="${escape(id)}" ${id===current?'selected':''}>${escape(name)}</option>`
  }).join('')
}
export const blendOptions=options(blendModes.map(mode=>[mode,mode==='source-over'?'Normal':
  mode.replace('-',' ').replace(/^./,v=>v.toUpperCase())]))
const line='<i class="divider"></i>'
const text='Add text (T)'
const grip=name=>`<i data-grip="${name}"></i>`

export function shell(name){
  const tools=Object.entries(toolNames).map(([tool,title])=>{
    const key=Object.keys(keys).find(key=>keys[key]===tool)
    const button=action(tool,title+' ('+key.toUpperCase()+')',({move:'pointer',shape:'marquee',retouch:'repair'})[tool]||tool,captions[tool])
    return (['subject','retouch'].includes(tool)?line:'')+button+
      (tool==='brush'?action('eraser','Erase on the selected layer (E)','eraser','Erase'):'')
  }).join('')
  return `<div class="cp-top">
    <div class="cp-group">
      <a href="/guide/compose/" class="brand" target="_blank" rel="noopener" title="Compose guide" aria-label="Compose guide">Svelo</a>
      <div class="cp-mode">${action('develop','Return to Develop (Shift C)','edit','Develop')}
        <span>${icon('layers',17)}Compose</span></div>
    </div>
    <div class="cp-heading">
      <button type="button" data-cmd="file" title="Composition options"><span>${escape(name)}</span>${icon('down',14)}</button>
      <small id="cp-status" role="status"></small>
    </div>
    <div class="cp-group">
      <div class="actions">${action('undo','Undo ('+modKey+' Z)','undo')+action('redo','Redo','redo')}</div>
      ${action('file','Project and canvas options','folder','Project','cp-project outline')}
      ${action('export','Export composition ('+modKey+' E)','export','Export','primary cp-export')}
    </div>
  </div>
  <div class="cp-rail" role="toolbar" aria-label="Compose tools">
    ${tools+action('text',text,'type','Text')+action('image','Place photo','image','Photo')+action('fill','Add color fill','fill','Fill')}
    <div class="flex"></div>${action('help','Keyboard shortcuts (?)','keyboard')}
  </div>
  <div class="cp-viewport">
    <div id="cp-board" role="region" aria-label="Composition preview" tabindex="0">
      <div id="cp-page">
        <canvas id="cp-canvas" role="img" aria-label="Composite image"></canvas>
        <div id="cp-tint" hidden></div>
        <svg id="cp-retouch-mark" hidden aria-hidden="true" fill="none" stroke-linecap="round">
          <path stroke="var(--accent)" opacity=".56"/>
          <g hidden stroke="white" stroke-width="1.5"><circle r="7"/><path d="M-11 0h7M4 0h7M0-11v7M0 4v7"/></g>
        </svg>
        <div id="cp-frame" hidden>
          ${['nw','ne','se','sw','rotate'].map(grip).join('')}
        </div>
        <i id="cp-snap-x" hidden></i><i id="cp-snap-y" hidden></i>
      </div>
      <svg id="cp-boundary" hidden aria-hidden="true"><path/><path/></svg>
      <i id="cp-cursor" hidden></i>
      <output id="cp-diameter" aria-hidden="true" hidden></output>
    </div>
    <div class="cp-bottom">
      <div class="cp-geometry"><button type="button" data-cmd="size" id="cp-size" title="Canvas size"></button>
        <div class="cp-display"><span id="cp-space"></span></div></div>
      <div class="cp-zoom">${action('minus','Zoom out (−)','minus')}<button data-cmd="fit" title="Fit canvas (0)" id="cp-zoom"></button>${action('plus','Zoom in (+)','plus')}</div>
      <div>${action('snap','Snap to canvas','snap')+action('focus','Focus mode (F)','full')}</div>
    </div>
  </div>
  <div class="cp-side">
    <div class="cp-panes">
      <button id="cp-properties-tab" aria-pressed="true" aria-controls="cp-inspector" data-cmd="properties">Properties</button>
      <button id="cp-stack-tab" aria-pressed="false" aria-controls="cp-stack" data-cmd="layers">${icon('layers',15)} Layers <span id="cp-badge">1</span></button>
      <small id="cp-mobile-state"></small>
    </div>
    <div id="cp-inspector"></div>
    <div class="cp-stack" id="cp-stack">
      <div class="cp-hd"><h2>Layers <small id="cp-count"></small></h2>
        <div>${action('group','Group layers ('+modKey+' G)','folder')+action('adjustment','Add adjustment layer','edit')+action('copy','Duplicate layer ('+modKey+' J)','copy')+action('add','Add layer','plus')}</div>
      </div>
      <div class="cp-blend">
        <select id="cp-blend" aria-label="Blend mode">${blendOptions}</select>
        <label>Opacity<input id="cp-opacity" type="range" min="0" max="100" value="100"><output id="cp-percent">100%</output></label>
      </div>
      <div id="cp-layers" role="list" aria-label="Layer stack"></div>
      <div class="cp-layer-actions">
        ${action('up','Move up','up')+action('down','Move down','down')+action('rename','Rename layer','rename')+action('clip','Clip to layer below','clipTo')}
        <div class="flex"></div>
        ${action('mask','Edit layer mask','mask')+action('lock','Lock layer','unlock')+action('delete','Delete layer','trash')}
      </div>
    </div>
  </div>
  <input hidden type="file" multiple id="cp-images" accept="${imageTypes}">
  <input hidden type="file" id="cp-replacement" accept="${imageTypes}">
  <input hidden type="file" id="cp-archive" accept=".svelo-compose">`
}

export function busyBar(){
  return `<div id="cp-busy" hidden><div role="status"><i></i><span></span>
    <button type="button" id="cp-stop">Cancel</button></div></div>`
}
