import {checkSmartText} from './smart-text.js'
import {isDeveloping} from './original.js'

export const blendModes=Object.freeze([
  'source-over','multiply','screen','overlay','darken','lighten','color-dodge','color-burn',
  'hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity'
])
export const maxLayers=64
export const maxBytes=512*1024*1024
export const textStyleDefaults=Object.freeze({
  strokeWidth:0,strokeColor:'#000000',strokeOpacity:1,
  shadowBlur:12,shadowX:0,shadowY:8,shadowColor:'#000000',shadowOpacity:0
})
const names={image:'Image',text:'Text',fill:'Fill',adjustment:'Adjustment'}
const defaults={
  width:1,height:1,scale:1,rotation:0,flipX:false,flipY:false,opacity:1,blend:'source-over',
  visible:true,locked:false,mask:null,brightness:0,contrast:0,saturation:0,blur:0,
  text:'',font:'DM Sans',size:80,weight:700,align:'center',color:'#ffffff',tracking:0,lineHeight:1.15,
}
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
const validLayers=new WeakSet(),validDocs=new WeakSet()
const keys=new Set(['type','id','name','asset','x','y','paint','style','repairOf','clipTo','smartId','inkBounds','folders','link',...Object.keys(defaults)])
const color=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)

export function check(ok,message='This composition has invalid layer settings.') {
  if(!ok)throw Error(message)
}

export function validateSize(width,height) {
  check(Number.isInteger(width)&&Number.isInteger(height)&&range(width,1,16384)&&
    range(height,1,16384)&&width*height<=100000000,'Use a canvas up to 16,384 px per side and 100 megapixels.')
}

export const maxDepth=4
const folderKeys=['name','id','visible','opacity','blend']
const maskKeys=['shape','x','y','width','height','rotation','feather','invert']
function freezeGroupMask(m){
  check(m&&typeof m==='object'&&Object.keys(m).length===maskKeys.length&&maskKeys.every(k=>Object.hasOwn(m,k))&&
    (m.shape==='rectangle'?m.feather===0:m.shape==='ellipse'&&range(m.feather,0,1))&&typeof m.invert==='boolean'&&
    range(m.x,-1e7,1e7)&&range(m.y,-1e7,1e7)&&range(m.width,.001,1e8)&&range(m.height,.001,1e8)&&
    range(m.rotation,-36000,36000),'Invalid group mask.')
  return Object.freeze({...m})
}
function sameMask(a,b){
  return a===b||a&&b&&maskKeys.every(k=>a[k]===b[k])
}
export const samePath=(a,b)=>(a.folders?.length??0)===(b.folders?.length??0)&&
  (!a.folders||a.folders.every((f,i)=>b.folders[i].id===f.id))
const shown=layer=>layer.visible!==false&&layer.opacity!==0
export const isShown=layer=>shown(layer)&&(!layer.folders||layer.folders.every(shown))

function freezePath(path){
  check(Array.isArray(path)&&path.length<=maxDepth,'Use at most four nested groups.')
  return Object.freeze(path.map(f=>{
    check(f&&typeof f==='object'&&Object.keys(f).every(k=>k==='mask'||folderKeys.includes(k))&&
      typeof f.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(f.id)&&
      typeof f.name==='string'&&f.name.length>0&&f.name.length<=256&&typeof f.visible==='boolean'&&
      range(f.opacity,0,1)&&blendModes.includes(f.blend),'Invalid group settings.')
    if(f.mask!=null)return Object.freeze({...f,mask:freezeGroupMask(f.mask)})
    return Object.isFrozen(f)?f:Object.freeze({...f})
  }))
}

// A group occupies exactly one consecutive run at a fixed depth and parent.
// This also checks duplicate descriptions restored from a portable project.
function checkFolders(stack,ids){
  const seen=new Map()
  stack.forEach((layer,i)=>{
    if(layer.clipTo)check(samePath(layer,stack[i-1]),'Clipped layers must stay in the same group.')
    layer.folders?.forEach((f,depth)=>{
      const first=seen.get(f.id)
      check(!ids.has(f.id))
      if(!first)seen.set(f.id,f)
      else check(stack[i-1]?.folders?.[depth]?.id===f.id&&
        layer.folders.slice(0,depth).every((p,j)=>p.id===stack[i-1].folders[j].id)&&
        folderKeys.every(key=>first[key]===f[key])&&sameMask(first.mask,f.mask),'Invalid layer group order.')
    })
  })
}

export function layerTree(doc,resolve=layer=>({layer})){
  const entries=[],parents=new Map()
  // Resolve pairs before visibility, so hiding the base never exposes a child.
  for(let i=0;i<doc.layers.length;i++){
    const layer=doc.layers[i],next=doc.layers[i+1]
    const clip=next?.clipTo&&next.clipTo===layer.id?doc.layers[++i]:null
    if(layer.clipTo||clip&&(layer.type==='adjustment'||clip.type==='adjustment'||!samePath(layer,clip))){
      throw Error('A clipping mask needs its original layer directly below it.')
    }
    if(!isShown(layer))continue
    let list=entries
    for(const folder of layer.folders||[]){
      if(!parents.has(folder.id)){
        const children=[]
        list.push({layer:folder,children})
        parents.set(folder.id,children)
      }
      list=parents.get(folder.id)
    }
    const entry=resolve(layer)
    if(clip&&isShown(clip))entry.clip=resolve(clip)
    list.push(entry)
  }
  return entries
}

function validateLayer(layer) {
  const {type,id,name,asset,mask,width,height}=layer
  check(Object.keys(layer).every(key=>keys.has(key)))
  check(typeof type==='string'&&Object.hasOwn(names,type)&&typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id))
  check(typeof name==='string'&&name.length<=256)
  if(layer.folders!=null)layer.folders=freezePath(layer.folders)
  if(layer.link!=null){
    const {id,geometry}=layer.link
    check(type==='image'&&!layer.paint&&typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)&&
      typeof geometry==='string'&&geometry.length<=384&&Object.keys(layer.link).length===2,
      'Invalid Develop link.')
    layer.link=Object.freeze({id,geometry})
  }
  if(Object.hasOwn(layer,'repairOf'))check(type==='image'&&!layer.paint&&typeof layer.repairOf==='string'&&
    /^[a-zA-Z0-9_-]{1,128}$/.test(layer.repairOf)&&layer.repairOf!==id,'Invalid retouch source.')
  if(layer.clipTo!=null)check(typeof layer.clipTo==='string'&&type!=='adjustment')
  if(Object.hasOwn(layer,'smartId')){
    check(type==='text'&&typeof layer.smartId==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(layer.smartId)&&
      layer.smartId!==id,'Invalid Smart Text source ID.')
  }
  if(layer.inkBounds!=null)check(type==='text'&&typeof layer.inkBounds==='boolean')
  check(['visible','locked','flipX','flipY'].every(key=>typeof layer[key]==='boolean'))
  check(range(width,.001,100000)&&range(height,.001,100000))
  check(range(layer.scale,.001,1024)&&range(layer.rotation,-36000,36000))
  check(range(layer.x,-1e7,1e7)&&range(layer.y,-1e7,1e7))
  check(range(layer.opacity,0,1)&&blendModes.includes(layer.blend))
  check(['brightness','contrast','saturation'].every(key=>range(layer[key],-100,100)))
  check(range(layer.blur,0,64))
  check(typeof layer.text==='string'&&layer.text.length<=4096,'Text layers can contain up to 4,096 characters.')
  check(typeof layer.font==='string'&&/^[\p{L}\p{N} _-]{1,80}$/u.test(layer.font))
  check(['left','right','center'].includes(layer.align)&&range(layer.weight,100,1000))
  check(range(layer.size,1,8192)&&range(layer.lineHeight,.5,10)&&range(layer.tracking,-1024,1024))
  check(color(layer.color))
  if(layer.style!=null){
    check(type==='text'&&typeof layer.style==='object'&&!Array.isArray(layer.style)&&
      Object.keys(layer.style).every(k=>Object.hasOwn(textStyleDefaults,k)))
    const style={...textStyleDefaults,...layer.style}
    check(range(style.strokeWidth,0,128)&&range(style.strokeOpacity,0,1)&&color(style.strokeColor))
    check(range(style.shadowBlur,0,256)&&range(style.shadowX,-512,512)&&range(style.shadowY,-512,512)&&
      range(style.shadowOpacity,0,1)&&color(style.shadowColor))
    layer.style=Object.freeze(style)
  }
  if(type==='image'){
    check(isDeveloping(asset)&&!layer.paint||asset instanceof Blob&&range(asset.size,1,256*1024*1024)&&
      ['image/jpeg','image/png','image/webp','image/avif'].includes(asset.type),
    'Choose a JPEG, PNG, WebP or AVIF image up to 256 MiB.')
  }else check(asset==null)
  if(Object.hasOwn(layer,'paint'))check(type==='image'&&typeof layer.paint==='boolean'&&
    (!layer.paint||asset.type==='image/png'),'Paint layers require a PNG image.')
  if(type==='adjustment')check(layer.blend==='source-over'&&layer.blur===0&&
    layer.scale===1&&layer.rotation===0&&!layer.flipX&&!layer.flipY,
    'Adjustments support masks and opacity. Use Normal blend without transforms.')
  check(mask===null||mask instanceof Blob&&mask.type==='image/png'&&range(mask.size,1,64*1024*1024),
    'Choose a PNG mask up to 64 MiB.')
  validLayers.add(layer)
  return Object.freeze(layer)
}

export function createLayer(type,options={}) {
  const {width=1,height=1,id=crypto.randomUUID()}=options
  check(!Object.hasOwn(options,'type')||type===options.type)
  return validateLayer({
    ...defaults,id,name:names[type],x:width/2,y:height/2,...options,type
  })
}

// Immutable layers can share the same encoded image and mask across history.
// Validate external snapshots before allowing any resource into the renderer.
export function snapshot(doc) {
  if(validDocs.has(doc))return doc
  const {width,height,layers,activeId}=doc
  validateSize(width,height)
  check(Array.isArray(layers)&&layers.length>0&&layers.length<=maxLayers,'Use between 1 and 64 layers.')
  const ids=new Set(),assets=new Set()
  const stack=layers.map((layer,i)=>{
    check(layer&&typeof layer==='object'&&!ids.has(layer.id))
    // Older unmasked adjustments carried the default 1 × 1 layer bounds.
    if(layer.type==='adjustment'&&!layer.mask&&(layer.width!==width||layer.height!==height||
      layer.x!==width/2||layer.y!==height/2))layer={...layer,width,height,x:width/2,y:height/2}
    const below=layers[i-1]
    if(layer.clipTo!=null)check(below&&layer.clipTo===below.id&&below.type!=='adjustment'&&!below.clipTo,
      'A clipping mask must use the layer directly below it.')
    ids.add(layer.id)
    if(layer.asset)assets.add(layer.asset)
    if(layer.mask)assets.add(layer.mask)
    return validLayers.has(layer)?layer:validateLayer({...layer})
  })
  check(ids.has(activeId))
  if(stack.some(l=>l.folders))checkFolders(stack,ids)
  if(stack.some(l=>l.smartId))checkSmartText(stack,ids)
  let total=0
  for(const asset of assets)total+=asset.size
  check(total<=maxBytes,'The images and masks in this composition exceed 512 MiB.')
  const result={width,height,activeId,layers:Object.freeze(stack)}
  validDocs.add(result)
  return Object.freeze(result)
}
