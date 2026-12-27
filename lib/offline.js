const script=new URL('/sw.js',location.origin).href
let service
try{service=navigator.serviceWorker}catch{}
let installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone
let prompt,registration,observed,progress=0
let phase=service?'checking':'unavailable'

const states={
  unavailable:['Unavailable','Offline editing needs HTTPS or localhost and a browser that allows site storage.'],
  checking:['Checking…','Checking the saved editor on this device.'],
  idle:['','Save Svelo, RAW tools, masks and sample photos on this device (about 50 MB).'],
  saving:['Saving…','Keep this window open until the download finishes. You can keep editing.'],
  ready:['Ready offline','RAW tools, masks and sample photos are saved on this device.'],
  update:['Ready offline','An update is ready. Close all Svelo tabs and windows when you finish editing, then reopen Svelo.'],
  error:['Incomplete','Check your connection and free space, then try saving again.']
}

function refresh(next=phase) {
  phase=next
  for(const view of document.querySelectorAll('svelo-install'))view.render()
}

function check(worker,repair) {
  return new Promise(resolve=>{
    const channel=new MessageChannel()
    const done=ok=>{
      clearTimeout(timer)
      channel.port1.close()
      resolve(ok)
    }
    const timer=setTimeout(()=>done(false),repair?300000:5000)
    channel.port1.onmessage=event=>done(event.data)
    worker.postMessage(repair?'svelo-repair':'svelo-check',[channel.port2])
  })
}

async function inspect(repair=false) {
  const worker=registration?.installing||registration?.waiting||registration?.active
  if(!worker)return refresh('idle')
  if(worker!==observed){
    observed=worker
    worker.addEventListener('statechange',()=>{
      if(worker!==observed)return
      if(worker.state==='redundant'&&!registration.active)refresh('error')
      else inspect()
    })
  }
  if(worker.state==='installed'&&registration.active)return refresh('update')
  if(worker.state!=='activated')return refresh('saving')
  const complete=await check(worker,repair).catch(()=>false)
  if(worker===observed)refresh(complete?'ready':'error')
}

async function save() {
  if(!service||['ready','update','saving'].includes(phase))return
  progress=0
  refresh('saving')
  try{
    connect(await service.register(script,{updateViaCache:'none'}))
    await inspect(true)
  }catch{refresh('error')}
}

function connect(current) {
  if(registration===current)return
  registration=current
  current.addEventListener('updatefound',()=>{
    progress=0
    inspect()
  })
}

async function start() {
  if(!service)return
  try{
    const current=await service.getRegistration('/')
    if(current)connect(current)
    await inspect()
    if(installed&&phase==='idle')await save()
  }catch{refresh('unavailable')}
}

// Download the full editor only on explicit request or when the app is installed.
function onInstalled() {
  installed=true
  prompt=null
  refresh()
  save()
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  prompt=event
  refresh()
})
window.addEventListener('appinstalled',onInstalled)
service?.addEventListener('message',event=>{
  if(event.source?.scriptURL===script&&event.data?.type==='svelo-progress'&&phase==='saving'){
    progress=event.data.progress
    refresh()
  }
})

async function install() {
  const invitation=prompt
  if(!invitation)return
  prompt=null
  refresh()
  try{
    await invitation.prompt()
    if((await invitation.userChoice).outcome==='accepted')onInstalled()
  }catch{refresh()}
}

customElements.define('svelo-install',class extends HTMLElement {
  connectedCallback() {
    this.innerHTML=`<h3>Offline editing <span role="status"></span></h3>
      <p class="hint"></p>
      <div class="offline-actions">
        <button class="outline" type="button" data-save>Save offline</button>
        <button class="outline" type="button" data-install>Install Svelo</button>
      </div>
      <p class="hint" data-manual></p>`
    this.querySelector('[data-save]').onclick=save
    this.querySelector('[data-install]').onclick=install
    this.render()
    if(registration&&phase!=='saving')inspect()
  }

  render() {
    const [status,detail]=states[phase]
    this.dataset.phase=phase
    this.querySelector('[role="status"]').textContent=phase==='saving'&&progress?'Saving '+progress+'%':status
    this.querySelector('.hint').textContent=detail
    const button=this.querySelector('[data-save]')
    button.hidden=phase!=='idle'&&phase!=='error'
    button.textContent=phase==='error'?'Try again':'Save offline'
    const install=this.querySelector('[data-install]')
    install.hidden=installed||!prompt
    this.querySelector('.offline-actions').hidden=install.hidden&&button.hidden
    const manual=this.querySelector('[data-manual]')
    manual.hidden=installed||!!prompt||phase==='unavailable'
    manual.textContent='To install, look for Install app in your browser menu or Add to Home Screen in Share.'
  }
})
start()
