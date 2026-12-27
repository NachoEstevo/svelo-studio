import {inflate} from './raster-core.js'

function invalid() {throw Error('Invalid compressed TIFF strip or tile.')}

// TIFF 6.0 LZW uses MSB-first codes, clear/EOI, and an early code-width
// change. A prefix dictionary bounds memory independently of strip length.
function lzw(bytes,emit) {
  const prefix=new Uint16Array(4096), suffix=new Uint8Array(4096), stack=new Uint8Array(4096)
  let offset=0, value=0, bits=0, width=9, next=258, previous=-1, first
  for (;;) {
    while (bits<width) {
      if (offset>=bytes.length) invalid()
      value=value<<8|bytes[offset++]
      bits+=8
    }
    const code=value>>>(bits-=width)&((1<<width)-1)
    if (code===257) return
    if (code===256) {width=9;next=258;previous=-1;continue}
    if (code>next||previous<0&&code>=256) invalid()
    let entry=code, n=0
    if (entry===next) {stack[n++]=first;entry=previous}
    while (entry>=258) {
      stack[n++]=suffix[entry]
      entry=prefix[entry]
    }
    first=entry
    emit(first)
    while (n>0) emit(stack[--n])
    if (previous>=0&&next<4096) {
      prefix[next]=previous
      suffix[next++]=first
      if (width<12&&next===(1<<width)-1) width++
    }
    previous=code
  }
}

function packbits(bytes,emit) {
  for (let i=0;i<bytes.length;) {
    const run=bytes[i++]
    if (run===128) continue
    if (run<128) {
      if (i+run>=bytes.length) invalid()
      for (let j=0;j<=run;j++) emit(bytes[i++])
    } else {
      if (i>=bytes.length) invalid()
      const value=bytes[i++]
      for (let j=0;j<257-run;j++) emit(value)
    }
  }
}

// Reuse one row even for a whole photo stored as a single compressed strip.
export async function tiffRows(compression,bytes,stride,rows,consume) {
  const length=stride*rows
  if (compression===1) {
    if (bytes.length!==length) invalid()
    for (let y=0;y<rows;y++) consume(bytes.subarray(y*stride,(y+1)*stride),y)
    return
  }
  const row=new Uint8Array(stride)
  let x=0,y=0
  function finishRow() {
    if (y>=rows) invalid()
    consume(row,y++)
    x=0
  }
  if (compression===8||compression===32946) {
    await inflate([bytes],length,part=>{
      for (let i=0;i<part.length;) {
        const n=Math.min(stride-x,part.length-i)
        row.set(part.subarray(i,i+n),x)
        i+=n
        x+=n
        if (x===stride) finishRow()
      }
    })
  } else {
    const decode=compression===5?lzw:packbits
    decode(bytes,byte=>{
      row[x++]=byte
      if (x===stride) finishRow()
    })
  }
  if (x||y!==rows) invalid()
}
