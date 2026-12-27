import {createRenderer} from '../render/index.js'
import {decodePhoto} from '../lib/library.js'
import {defaults} from '../lib/settings.js'
import {fingerprint} from '../lib/fingerprint.js'

const log=message=>document.querySelector('pre').textContent+=message+'\n'
function check(value,label) {
  if (!value) throw Error(label)
  log('✓ '+label)
}

const colors=[[0,0,0],[16,16,16],[100,100,100],[255,255,255],[250,19,32],[35,164,58],[40,110,235],[183,137,108]]

function chart() {
  const c=document.createElement('canvas')
  c.width=2560
  c.height=1600
  const g=c.getContext('2d')
  const image=g.createImageData(c.width,c.height)
  // The first two gratings stay under the 1024 px delivery's Nyquist
  // limit. The third reveals folded detail above that cutoff.
  const cycles=[.06,.15,.37]
  for (let x=0;x<c.width;x++) {
    const rgb=colors[Math.floor(x/320)]
    const waves=cycles.map(f=>Math.round(128+102*Math.sin(Math.PI*2*f*(x+.5))))
    for (let y=0;y<c.height;y++) {
      const i=(y*c.width+x)*4,v=waves[Math.floor(y/400)-1]
      for (let k=0;k<3;k++) image.data[i+k]=v??rgb[k]
      image.data[i+3]=255
    }
  }
  g.putImageData(image,0,0)
  return c
}

function checkChart({data,width}) {
  const patch=colors.every((rgb,i)=>rgb.every((v,k)=>Math.abs(v-data[(79*width+i*128+64)*4+k])<=1))
  check(patch,'Eight neutral and chromatic patches stay within one code value')
  const levels=[240,400,560].map(y=>{
    let energy=0
    for (let x=12;x<width-12;x++) energy+=(data[(y*width+x)*4]-128)**2
    return Math.sqrt(2*energy/(width-24))
  })
  check(levels[0]>86&&levels[1]>60&&levels[2]<50,'Grating amplitudes · '+levels.map(v=>v.toFixed(1)).join(' / '))
}

async function pixels(blob) {
  const image=await createImageBitmap(blob)
  const c=document.createElement('canvas')
  c.width=image.width
  c.height=image.height
  const g=c.getContext('2d',{willReadFrequently:true})
  g.drawImage(image,0,0)
  image.close()
  const value=g.getImageData(0,0,c.width,c.height)
  c.width=0
  return value
}

async function compareSize(renderer,file,name) {
  const s=defaults()
  const outputs=[]
  for (const previous of [0,1536,2560,512]) {
    const image=await decodePhoto(file)
    if (previous) await renderer.exportImage(image,s,{type:'image/png',maxEdge:previous})
    const delivered=await renderer.exportImage(image,s,{type:'image/png',maxEdge:1024})
    const result=await pixels(delivered)
    if (!previous&&name==='PNG') checkChart(result)
    outputs.push(await fingerprint(result.data))
  }
  check(new Set(outputs).size===1,name+' · 1024 px pixels match after small, medium and native exports')
}

async function checkNative(renderer,canvas,file) {
  const image=await decodePhoto(file),s=defaults()
  const {width,height}=image
  const gl=canvas.getContext('webgl2')
  const output=await pixels(await renderer.exportImage(image,s,{type:'image/png'}))
  const proxy=document.createElement('canvas')
  proxy.width=480
  proxy.height=320
  proxy.getContext('2d').drawImage(image,0,0,480,320)
  for (const zoom of [false,true]) {
    renderer.setSource(zoom?proxy:image,zoom?image:null)
    const region=renderer.draw(s,zoom?{viewport:{x:.2,y:.24,w:.37,h:.4}}:{})
    if (zoom&&!region) throw Error('Missing native window')
    const left=Math.round((region?.x||0)*width),top=Math.round((region?.y||0)*height)
    const w=canvas.width,h=canvas.height
    const preview=new Uint8Array(4*w*h)
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,preview)
    let peak=0,total=0
    for(let y=0;y<h;y++) {
      const src=(h-1-y)*4*w,dst=((top+y)*width+left)*4
      for(let i=0;i<w*4;i++) {
        const diff=Math.abs(output.data[dst+i]-preview[src+i])
        peak=Math.max(peak,diff)
        total+=diff
      }
    }
    check(peak<=1&&total/(w*h*3)<.02,(zoom?'Native zoom':'Direct upload')+' agrees with exported RGB · peak '+peak)
  }
}

const canvas=document.createElement('canvas')
let renderer
try {
  renderer=await createRenderer(canvas)
  const samples=location.search.includes('stress')?[1,2,3,4,5,6,7,8]:[5]
  for (const n of samples) {
    const file=await (await fetch('../assets/photos/'+n+'.jpg')).blob()
    await compareSize(renderer,file,'JPEG '+n)
    if (n===5) await checkNative(renderer,canvas,file)
  }
  const pattern=chart()
  for (const type of ['png','webp']) {
    const blob=await new Promise(resolve=>pattern.toBlob(resolve,'image/'+type,.97))
    if(blob.type==='image/'+type) await compareSize(renderer,blob,type.toUpperCase())
    else log('No built-in '+type+' encoder for this chart')
  }
  pattern.width=0
  document.body.dataset.result='pass'
} catch(error) {
  log('ERROR '+error.message+'\n'+error.stack)
  document.body.dataset.result='fail'
} finally { renderer?.dispose() }
