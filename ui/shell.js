import {icon,button} from './icons.js'
export const $ = id => document.getElementById(id)
export const modes = {edit:'Editar',crop:'Recortar',masks:'Máscaras',presets:'Estilos',history:'Historial'}
export {clamp} from "../lib/settings.js"
export const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let timer
export function notify(text, delay=3000) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => $('toast').hidden = true,delay)
}

export function mount() {
  $('studio').innerHTML = `
  <header>
    <div class="head-group">
      <div class="brand"><img alt="" src="./assets/luma.svg">Luma</div>
      <i class="divider"></i>
      ${button('import','Importar fotos (⌘ O)','plus','<span>Importar</span>','outline')}
    </div>
    <div class="filename">
      <button id="file-menu" aria-label="Opciones de la foto" aria-expanded="false"><span id="filename"></span>${icon('down',14)}</button>
      <div id="menu" hidden class="popover">
        ${button('info','Información de la foto','info','Información de la foto')}
        ${button('copy','Copiar ajustes','copy','Copiar ajustes')}
        ${button('paste','Pegar ajustes','paste','Pegar ajustes')}
        ${button('examples','Mostrar u ocultar ejemplos','eye','<span></span>')}
        ${button('remove','Quitar del estudio','trash','Quitar del estudio','danger')}
      </div>
    </div>
    <div class="head-group end">
      ${button('undo','Deshacer (⌘ Z)','undo','', '',20)}
      ${button('redo','Rehacer (⇧ ⌘ Z)','redo','', '',20)}
      <i class="divider"></i>
      ${button('export','Exportar foto (⌘ E)','export','<span>Exportar</span>','primary')}
    </div>
  </header>
  <nav aria-label="Herramientas">
    ${Object.entries(modes).map(([key,label],i)=>button(key,label+' ('+'ERMPH'[i]+')',key,'','tool',22)).join('')}
    <div class="flex"></div>
    ${button('keys','Atajos de teclado (?)','keyboard','','',21)}
    ${button('about','Acerca de Luma','info','','',21)}
  </nav>
  <main>
    <section id="stage" aria-label="Vista previa">
      <div id="surface"><canvas id="preview"></canvas><div id="overlay"></div></div>
      <div id="busy" hidden></div>
      <div id="problem" hidden></div>
    </section>
    <div id="tools">
      <div class="tool-group">
        ${button('film','Mostrar u ocultar galería (G)','film','','',20)}
        <i class="divider"></i>
        <div id="stars" aria-label="Calificación">${[1,2,3,4,5].map(n=>button('star'+n,n+(n===1?' estrella':' estrellas'),'star','','',17)).join('')}</div>
      </div>
      <div class="tool-group zoom">
        ${button('minus','Alejar (-)','minus')}
        <div class="zoom-choice"><button id="zoom-label"><span>Ajustar</span>${icon('down',14)}</button>
          <select id="zoom" aria-label="Zoom">${[0,25,50,75,100,150,200,300,400].map(n=>`<option value="${n}">${n?n+'%':'Ajustar'}</option>`).join('')}</select>
        </div>
        ${button('plus','Acercar (+)','plus')}
      </div>
      <div class="tool-group end">
        ${button('compare','Comparar antes y después (C)','compare','','',20)}
        <i class="divider"></i>
        ${button('full','Vista ampliada (F)','full','','',20)}
      </div>
    </div>
    <section id="strip" aria-label="Galería de fotos"><div id="photos"></div>
      ${button('add','Agregar fotos','plus','','',23)}
    </section>
  </main>
  <aside aria-label="Panel de edición">
    <div id="panel-title"></div>
    <div id="panel"></div>
  </aside>`
}

export function modal(title, html) {
  const dialog = $('dialog')
  dialog.innerHTML = `<div class="row"><h2>${escape(title)}</h2>${button('close','Cerrar','x')}</div>${html}`
  $('close').onclick = () => dialog.close()
  dialog.onclick = e => { if(e.target===dialog && !dialog.matches(':hover')) dialog.close() }
  dialog.showModal()
}

export function drag(node, start) {
  node.onpointerdown = e => {
    if(e.button !== 0) return
    const handlers = start(e)
    if(!handlers) return
    e.preventDefault()
    node.setPointerCapture(e.pointerId)
    node.onpointermove = ev => { if(ev.pointerId === e.pointerId) handlers.move(ev) }
    node.onlostpointercapture = ev => {
      if(ev.pointerId !== e.pointerId) return
      node.onpointermove = node.onlostpointercapture = null
      handlers.end?.()
    }
  }
}
