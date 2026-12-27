import {photos} from '../../lib/examples/photos.js'

const get=id=>document.getElementById(id)
const nav=document.querySelector('nav'),photo=get('photo'),split=get('split')
const before=get('before'),after=get('after'),download=get('download')
const archive=window.sveloExamples
let current=-1,detail=false,request=0,loading=Promise.resolve()
const buttons=photos.map((example,index)=>{
  const button=document.createElement('button')
  const thumb=document.createElement('img')
  thumb.alt=''
  thumb.src=archive?.[index].thumb||'../../assets/photos/'+example.file+(example.file==='portrait'?'.jpg':'-small.jpg')
  button.append(thumb,example.tool)
  button.onclick=()=>show(index)
  nav.append(button)
  return button
})

function layout() {
  if(!after.naturalWidth||current<0)return
  const {center:[x,y],zoom}=photos[current]
  const w=photo.clientWidth,h=photo.clientHeight
  const rw=w/after.naturalWidth,rh=h/after.naturalHeight
  const scale=detail?Math.max(rw*zoom,rh):Math.min(rw,rh)
  const width=scale*after.naturalWidth,height=scale*after.naturalHeight
  const place=(size,frame,focus)=>Math.min(0,Math.max(frame-size,frame/2-focus*size))
  const left=detail?place(width,w,x):(w-width)/2
  const top=detail?place(height,h,y):(h-height)/2
  for(const img of [before,after])Object.assign(img.style,{
    left:left+'px',top:top+'px',width:width+'px',height:height+'px',
  })
  get('zoom').setAttribute('aria-pressed',detail)
  get('zoom').querySelector('span').textContent=detail?'Show full photo':'View detail'
}
new ResizeObserver(layout).observe(photo)
get('zoom').onclick=()=>{detail=!detail;layout()}
get('previous').onclick=()=>show((current+photos.length-1)%photos.length)
get('next').onclick=()=>show((current+1)%photos.length)
get('retry').onclick=()=>show(current)
// Safari can leave focus on the previous button after dragging a range.
split.onclick=()=>split.focus({preventScroll:true})
split.oninput=()=>{
  photo.style.setProperty('--split',split.value+'%')
  split.setAttribute('aria-valuetext',split.value+'% original, '+(100-split.value)+'% edited')
  document.querySelector('.left').hidden=split.valueAsNumber<14
  document.querySelector('.right').hidden=split.valueAsNumber>86
}
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.target===split||e.altKey||e.metaKey||e.ctrlKey)return
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault()
    get(e.key==='ArrowRight'?'next':'previous').click()
  }
})

// Keep just one uncompressed pair in memory. Skip superseded requests so
// a fast trip across the filmstrip never runs several GPU renders at once.
const urls=[]
const url=blob=>{
  if(typeof blob==='string')return blob
  const ref=URL.createObjectURL(blob)
  urls.push(ref)
  return ref
}
function show(index) {
  current=index
  const id=++request
  const example=photos[index]
  const studio=archive?'http://127.0.0.1:4173/':'../../'
  document.querySelector('.studio').href=studio+'?example='+example.key
  detail=example.key!=='sky'&&example.key!=='water'
  document.querySelector('h1').textContent=example.title
  get('text').textContent=example.text
  get('tip').textContent=example.tip
  get('credit').textContent=example.name+' · '+example.author
  get('count').textContent='0'+(index+1)+' / 0'+photos.length+'　'+example.tool
  for(const [i,btn] of buttons.entries())btn.setAttribute('aria-current',i===index)
  photo.setAttribute('aria-busy','true')
  photo.style.setProperty('--handle',example.key==='patch'?'76%':'50%')
  split.disabled=true
  get('zoom').disabled=true
  const status=get('status')
  status.hidden=false
  status.textContent='Rendering the edit…'
  download.setAttribute('aria-disabled','true')
  download.removeAttribute('href')
  download.querySelector('small').textContent=''
  get('retry').hidden=true
  for(const ref of urls.splice(0))URL.revokeObjectURL(ref)
  loading=loading.then(async()=>{
    if(id!==request)return
    const pair=archive?.[index]??await (await import('../../lib/examples/recipes.js')).renderExample(example)
    if(id!==request)return
    before.src=url(pair.before)
    after.src=url(pair.after)
    after.alt=example.name+' · '+example.title
    await Promise.all([before.decode(),after.decode()])
    if(id!==request)return
    const file=pair.project
    download.href=url(file)
    download.download='Svelo - '+example.name+'.svelo'
    download.removeAttribute('aria-disabled')
    download.querySelector('small').textContent=((file.size??pair.size)/1000000).toFixed(2)+' MB'
    split.value=example.split
    split.oninput()
    layout()
    split.disabled=get('zoom').disabled=false
    status.hidden=true
    photo.setAttribute('aria-busy','false')
  }).catch(error=>{
    if(id!==request)return
    status.textContent=error.message||'Could not render this edit.'
    get('retry').hidden=false
  })
}
show(0)
