import {createRenderer} from '../render/index.js'
import {geometry} from '../render/geometry.js'
import {p3Context} from '../render/p3.js'
import {decodePhoto} from '../lib/library.js'
import {isRaw,releaseRawFrame} from '../lib/raw.js'
import {hasP3Profile} from '../lib/p3-input.js'
import {defaults,newEdits,record} from '../lib/settings.js'
import {transform} from '../lib/geo.js'
import {sensorToFrame} from '../lib/optics.js'
import {movePatch,patchPins} from '../lib/patch.js'
import {wireSignal} from '../lib/wire-signal.js'
import {packProject,readProject,prepareProject} from '../lib/project.js'
import {fingerprintBlob} from '../lib/fingerprint.js'
import {readRows} from './read-png.js'
import {rawTransmission} from './patch-transmission.js'

const tick=()=>new Promise(requestAnimationFrame)
const now=()=>performance.now()
const clamp=(x,max=1)=>Math.max(0,Math.min(x,max))
function check(ok,message) {
  if(!ok)throw Error(message)
}

function repairs(w,h,diameter,n,dense) {
  const radius=diameter/2
  return Array.from({length:16},(_,i)=>{
    const line=!dense && [2,6,9,14].includes(i)
    const count=line?2:n
    const points=Array.from({length:count},(_,j)=>{
      const t=j/(count-1)
      const curve=line?0:.066*Math.sin(3*Math.PI*t+i*.37)
      const y=.05+.9*i/16+(.8-1.6*i/16)*t+curve+(dense?.005*Math.sin(31*Math.PI*t):0)
      return [.035+.93*t,clamp(y)]
    })
    // Retain every control point in the dense test, as in an imported path.
    const pins=patchPins(points,w,h,radius)
    if(dense)pins.path=points
    return {...pins,mode:'auto',wireDetail:true,enabled:true,radius:1000*radius/Math.min(w,h),
      feather:24,opacity:100,match:85}
  })
}

async function timePin(renderer,source,w,h,settings,log) {
  log('Moving one pin, draw plus one pixel readback. Median / p95, 25 samples after warmup.')
  // The last case reproduces a fractional radius where sqrt(r²) / r
  // rounds below one on a 2560 × 1707 proxy of a 4416 × 2944 JPEG.
  const cases=[[8,34],[8,128],[48,128]]
  if(Math.min(w,h)!==2944)cases.push([48,128,2944])
  for(const [width,n,shortSide] of cases) {
    const relative=shortSide?Math.min(w,h)/shortSide:1
    const marks=repairs(w,h,width*relative,n,true)
    for(const mark of marks)mark.wireSignal=wireSignal(mark,source)
    for(const count of [8,16]) {
      const heals=marks.slice(0,count)
      const last=heals.at(-1),times=[]
      for(let i=0;i<28;i++) {
        await tick()
        const start=now()
        heals[count-1]={...last,...movePatch(last,last.x,last.y+(i%2)/h)}
        renderer.draw({...settings,heals})
        renderer.sample(.5,.5)
        if(i>=3)times.push(now()-start)
      }
      times.sort((a,b)=>a-b)
      const ms=q=>times[Math.ceil(q*times.length)-1].toFixed(1)
      const label=width+' px'+(shortSide?' on a '+shortSide+' px short side':'')
      log(count+' paths × '+n+' points, '+label+'     '+ms(.5)+' / '+ms(.95)+' ms')
    }
  }
}

function bind(renderer,source) {
  const {naturalWidth:w,naturalHeight:h}=source
  if(source.sceneProxy)return renderer.setSource(source.sceneProxy,source)
  const scale=2560/Math.max(w,h)
  if(scale>=1)return renderer.setSource(source)
  const proxy=document.createElement('canvas')
  proxy.width=Math.round(w*scale)
  proxy.height=Math.round(h*scale)
  proxy.p3=source.p3
  const ctx=source.p3?p3Context(proxy):proxy.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,0,0,proxy.width,proxy.height)
  renderer.setSource(proxy,source)
}

// Include photo structure under each repair and both sides of PNG16 tile
// boundaries. Keep the readback small even on high-resolution camera files.
function nativeProbes(renderer,canvas,view,settings) {
  const {width:w,height:h}=view
  const points=[]
  function add(x,y) {
    if(x>=0&&y>=0&&x<w&&y<h)points.push({x,y,u:(x+.5)/w,v:(y+.5)/h})
  }
  for(const {path} of settings.heals) {
    for(const step of [.35,.5,.65]) {
      const a=step*(path.length-1),i=Math.floor(a)
      const [x,y]=path[i].map((v,j)=>v+(a-i)*(path[i+1][j]-v))
      const [u,v]=sensorToFrame(view,x,y)
      add(Math.floor(u*w),Math.floor(v*h))
    }
  }
  for(let y=768;y<h;y+=768)for(const dy of [-1,0])add(Math.floor(w/2),y+dy)
  for(let x=768;x<w;x+=768)for(const dx of [-1,0])add(x+dx,Math.floor(h/2))
  const pending=points.slice()
  const width=Math.min(1,1040/w),height=Math.min(1,800/h)
  while(pending.length) {
    const {u,v}=pending[0]
    const viewport={x:clamp(u-width/2,1-width),y:clamp(v-height/2,1-height),w:width,h:height}
    const area=renderer.draw(settings,{viewport})||{x:0,y:0,w:1,h:1}
    check(canvas.width===Math.round(area.w*w)&&canvas.height===Math.round(area.h*h),'Expected native zoom')
    const before=pending.length
    for(let i=pending.length-1;i>=0;i--) {
      const p=pending[i]
      if(p.u<area.x||p.v<area.y||p.u>=area.x+area.w||p.v>=area.y+area.h)continue
      p.rgb=renderer.sample(p.u,p.v).slice(0,3)
      pending.splice(i,1)
    }
    check(pending.length<before,'Native window missed the probe')
  }
  return points
}

async function output(renderer,canvas,source,settings,log) {
  const view=geometry(source.naturalWidth,source.naturalHeight,settings)
  const points=nativeProbes(renderer,canvas,view,settings)
  check(points.length>=16,'Too few visible samples')
  const colorSpace=renderer.display.space
  const start=now()
  const png=await renderer.exportImage(source,settings,{type:'image/png',bitDepth:16,colorSpace})
  log('Exported '+view.width+' × '+view.height+' PNG16 in '+((now()-start)/1000).toFixed(2)+' s.')
  const rows=await readRows(png,view.width,points.map(p=>p.y),colorSpace==='display-p3')
  let gap=0
  for(const {x,y,rgb} of points) {
    const row=rows.get(y)
    for(let c=0;c<3;c++)gap=Math.max(gap,Math.abs(rgb[c]-row[4*x+c]/257))
  }
  log(points.length+' native samples. Largest difference '+gap.toFixed(2)+' of an 8-bit level.')
  check(gap<=2,'Preview and output disagree by over two levels')
  return fingerprintBlob(png)
}

export async function runPatchStress(canvas,file,log) {
  log('Opening '+file.name)
  const renderer=await createRenderer(canvas)
  let source
  try {
    check(renderer.highPrecision,'PNG16 unavailable')
    renderer.display.set('display-p3')
    check(isRaw(file)||file.type==='image/jpeg','Choose a JPEG or RAF')
    const process=isRaw(file)?'scene':await hasP3Profile(file)?'p3':undefined
    source=await decodePhoto(file,process)
    const {naturalWidth:w,naturalHeight:h}=source
    check(Math.min(w,h)>=256,'Choose a photo at least 256 pixels on each side')
    bind(renderer,source)
    log(w+' × '+h+', '+renderer.display.space)
    const settings={...defaults(),exposure:.17}
    if(source.scene)Object.assign(settings,{rawDetail:true,sharpen:17,denoise:31})
    await timePin(renderer,source,w,h,settings,log)
    const data=newEdits('patch-test')
    if(process)data.process=process
    for(const patch of repairs(w,h,source.scene?16:8,35,false)) {
      const signal=wireSignal(patch,source)
      if(signal)patch.wireSignal=signal
      settings.heals.push(patch)
      record(data,settings,'Add patch')
    }
    Object.assign(settings.optics,{vertical:-24,horizontal:18,distortion:-21,redCA:1,blueCA:-2})
    settings.straighten=2.15
    record(data,settings,'Perspective')
    for(const action of ['right','flipX']) {
      transform(settings,action)
      record(data,settings,action)
    }
    log('Checking 12 curves and four lines after perspective, rotation and mirroring. '+
      settings.heals.filter(p=>p.wireSignal).length+' stored wire signals.')
    const before=await output(renderer,canvas,source,settings,log)
    const photo={name:file.name,width:w,height:h,rating:0,data}
    const parsed=await readProject(await packProject(photo,file))
    const {project,original}=await prepareProject(parsed,parsed.original)
    const restored=project.data.history[project.data.cursor].settings
    check(project.data.history.length===20&&JSON.stringify(restored.heals)===JSON.stringify(settings.heals),
      'Project changed repair history')
    log('Project and source verified. Decoding the embedded original.')
    releaseRawFrame(source)
    source=await decodePhoto(original,project.data.process)
    bind(renderer,source)
    const after=await output(renderer,canvas,source,restored,log)
    check(before===after,'Restored project changed PNG bytes')
    log('✓ Restored project reproduced the exact PNG.')
    if(source.scene) {
      await rawTransmission(renderer,canvas,source,log)
      bind(renderer,source)
    }
    renderer.draw(restored)
  } finally {
    renderer.dispose()
    releaseRawFrame(source)
  }
}
