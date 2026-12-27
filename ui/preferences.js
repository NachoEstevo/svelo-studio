import {$,modal,notify} from './shell.js'
import {tabs,swatches} from './controls.js'
import {button} from './icons.js'
import {displayPreferences} from './display.js'

// Stored preferences use the swatch index. Keep the other choices in place.
const colors=[
  ['Laguna','#89dfd4'],['Glacier','#89d4fa'],['Apricot','#ffba88'],
  ['Lavender','#c9afff'],['Silver','#e4e5e7'],['Meadow','#bbed83'],
]
const mattes=['Charcoal','Black','Gray','White']
let prefs={accent:0,matte:0,motion:0}
try { Object.assign(prefs,JSON.parse(localStorage.getItem('luma-preferences'))) }catch{}
function apply(){
  const html=document.documentElement
  html.style.setProperty('--accent',(colors[prefs.accent]||colors[0])[1])
  html.dataset.matte=(mattes[prefs.matte]||mattes[0]).toLowerCase()
  html.dataset.motion=prefs.motion?'off':'system'
}
apply()
function change(key,value){
  prefs[key]=value
  apply()
  try{localStorage.setItem('luma-preferences',JSON.stringify(prefs))}
  catch{notify('Preference applied for this session only.')}
}
export function preferences(shortcuts,about) {
  modal('Studio settings',`<div id="prefs">
    <h3>Accent color</h3><div id="accents"></div>
    <h3>Canvas background</h3><div id="mattes"></div>
    <div id="display-controls"></div>
    <h3>Motion</h3><div id="motion"></div>
    <svelo-install></svelo-install>
    <div class="row">${button('keys','Keyboard shortcuts','keyboard','Shortcuts','outline')}${button('about','About Svelo','info','About','outline')}</div>
    <p class="hint">Appearance is saved in this browser. The canvas background stays outside your export.</p></div>`)
  swatches($('accents'),colors,prefs.accent,i=>change('accent',i))
  tabs($('mattes'),mattes,prefs.matte,i=>change('matte',i))
  displayPreferences($('display-controls'))
  tabs($('motion'),['Follow system','Reduced'],prefs.motion,i=>change('motion',i))
  $('keys').onclick=shortcuts
  $('about').onclick=about
}
