import {dngFixture} from './raw-fixture.js'

// Generated camera data. The two forward matrices map unit white to D50.
// The daylight ColorMatrix matches the original synthetic mosaic.
const tags = {
  50708:[2,'Luma Generated RGGB'],
  50721:[10,[3,-1.33,-.48,-.9,1.74,.14,.08,-.23,1.04]],
  50722:[10,[3.24045,-1.53714,-.49853,-.96927,1.87601,.04156,.05564,-.20403,1.05723]],
  50778:[3,[17]], 50779:[3,[21]],
  50936:[2,'Luma Dual'],
  50941:[4,[3]],
  50964:[10,[.4982,.342,.124,.234,.700,.066,.014,.118,.6929]],
  50965:[10,[.436,.385,.1432,.2225,.7169,.0606,.014,.097,.7139]],
}

export function profileFixture(overrides = {}, little = true) {
  return build({...tags,...overrides},little)
}

export function dualDngFixture(overrides = {}) {
  return build({...tags,...overrides},true,dngFixture())
}

// Synthetic DNG data. Each callback receives integer hue, saturation and
// value indices. A compact fixture omits saturation index zero in every row.
export function mapTags({dims=[6,3,2], encoding=0, compact=false, tables=[
  (h,s,v)=>[h*4-10,v ? 1.2 : .9,1+s*.05],
  (h,s,v)=>[12-h*5,v ? .8 : 1.1,1-s*.02],
]}={}) {
  const [H,S,V]=dims
  const result={50937:[4,dims],51107:[4,[encoding]]}
  tables.forEach((sample,i)=>{
    if(!sample)return
    const data=[]
    for(let v=0;v<V;v++)for(let h=0;h<H;h++)for(let s=compact?1:0;s<S;s++)data.push(...sample(h,s,v))
    result[50938+i]=[11,data]
  })
  return result
}

function build(entries, little, mosaic) {
  // Append an updated IFD to a complete DNG so pixel and metadata offsets stay valid.
  const start = mosaic ? mosaic.byteLength : 8
  const floats = Object.values(entries).reduce((n,tag)=>n+(tag?.[0]===11?tag[1].length:0),0)
  const buffer = new ArrayBuffer(start+4096+4*floats)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const word = (p,v) => view.setUint16(p,v,little)
  const long = (p,v) => view.setUint32(p,v,little)
  if (mosaic) {
    bytes.set(new Uint8Array(mosaic))
    for (let n=0; n<view.getUint16(8,true); n++) {
      const p = 10+n*12
      const id = view.getUint16(p,true)
      if (!(id in entries)) entries[id] = bytes.subarray(p,p+12)
    }
  }
  word(0,little ? 0x4949 : 0x4d4d)
  word(2,mosaic ? 42 : 0x4352)
  long(4,start)
  const list = Object.entries(entries).filter(([,data]) => data)
  word(start,list.length)
  let payload = start+2+12*list.length+4
  list.forEach(([id,data],index) => {
    const p = start+2+12*index
    if (data instanceof Uint8Array) return bytes.set(data,p)
    const [type,raw] = data
    const values = typeof raw === 'string' ? new TextEncoder().encode(raw+'\0') : raw
    const size = {1:1,2:1,3:2,4:4,5:8,7:1,10:8,11:4}[type]
    const length = size*values.length
    word(p,id)
    word(p+2,type)
    long(p+4,values.length)
    let target = p+8
    if (length>4) {
      long(target,payload)
      target = payload
      payload += length+length%2
    }
    values.forEach((x,i) => {
      const q = target+i*size
      if (size === 1) bytes[q] = x
      if (size === 2) word(q,x)
      if (type === 4) long(q,x)
      if (type === 11) view.setFloat32(q,x,little)
      if (size === 8) {
        long(q,Math.round(x*100000))
        long(q+4,100000)
      }
    })
  })
  return buffer.slice(0,payload)
}
