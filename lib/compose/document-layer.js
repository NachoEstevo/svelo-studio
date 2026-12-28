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
const keys=new Set(['type','id','name','asset','x','y','paint','style','clipTo','inkBounds',...Object.keys(defaults)])
const color=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)

export function check(ok,message='This composition has invalid layer settings.') {
  if(!ok)throw Error(message)
}

export function validateSize(width,height) {
  check(Number.isInteger(width)&&Number.isInteger(height)&&range(width,1,16384)&&
    range(height,1,16384)&&width*height<=100000000,'Use a canvas up to 16,384 px per side and 100 megapixels.')
}

function validateLayer(layer) {
  const {type,id,name,asset,mask,width,height}=layer
  check(Object.keys(layer).every(key=>keys.has(key)))
  check(typeof type==='string'&&Object.hasOwn(names,type)&&typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id))
  check(typeof name==='string'&&name.length<=256)
  if(layer.clipTo!=null)check(typeof layer.clipTo==='string'&&type!=='adjustment')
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
    check(asset instanceof Blob&&range(asset.size,1,256*1024*1024)&&
      ['image/jpeg','image/png','image/webp','image/avif'].includes(asset.type),
    'Choose a JPEG, PNG, WebP or AVIF image up to 256 MiB.')
  }else check(asset==null)
  if(Object.hasOwn(layer,'paint'))check(type==='image'&&typeof layer.paint==='boolean'&&
    (!layer.paint||asset.type==='image/png'),'Paint layers require a PNG image.')
  if(type==='adjustment')check(mask===null&&layer.blend==='source-over'&&layer.blur===0&&
    layer.scale===1&&layer.rotation===0&&!layer.flipX&&!layer.flipY,
    'Adjustments apply to the entire canvas. Use opacity to control their strength.')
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
    const below=layers[i-1]
    if(layer.clipTo!=null)check(below&&layer.clipTo===below.id&&below.type!=='adjustment'&&!below.clipTo,
      'A clipping mask must use the layer directly below it.')
    ids.add(layer.id)
    if(layer.asset)assets.add(layer.asset)
    if(layer.mask)assets.add(layer.mask)
    return validLayers.has(layer)?layer:validateLayer({...layer})
  })
  check(ids.has(activeId))
  let total=0
  for(const asset of assets)total+=asset.size
  check(total<=maxBytes,'The images and masks in this composition exceed 512 MiB.')
  const result={width,height,activeId,layers:Object.freeze(stack)}
  validDocs.add(result)
  return Object.freeze(result)
}
