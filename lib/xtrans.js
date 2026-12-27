// LibRaw's 512-pixel tiles overlap by 16. Each one reads a three-pixel
// halo and writes the center, including pixels used by later tiles.
const step = 496
const origin = n => n === 3 ? 3 : 9 + (n-3)%6 // preserve edge tests and 6 × 6 CFA phase
const tileCount = length => Math.ceil((length-22)/step)

export function tileQueue(width,height) {
  const cols = tileCount(width), rows = tileCount(height)
  const done = new Int32Array(rows)
  const busy = new Set()
  let remaining = rows*cols
  function next() {
    let row = -1
    for (let i=0; i<rows; i++) {
      if (busy.has(i) || done[i]===cols) continue
      // Wait for the left tile and the row above through the upper-right
      // neighbor. These are the same input pixels as a raster-order pass.
      if (i && done[i-1]<Math.min(done[i]+2,cols)) continue
      if (row<0 || done[i]+2*i < done[row]+2*row) row = i
    }
    if (row<0) return null
    busy.add(row)
    const top = 3+step*row, left = 3+step*done[row]
    const x = origin(left), y = origin(top)
    const w = x+Math.min(515,width-left), h = y+Math.min(515,height-top)
    return {row,top,left,x,y,w,h}
  }
  function finish({row}) {
    busy.delete(row)
    done[row]++
    return --remaining === 0
  }
  // Only finished tiles have changed the sensor buffer. After the pool
  // stops, any in-flight work can be picked up in dependency order.
  return {next,finish,retryPending:()=>busy.clear()}
}

function readTile({top,left,x,y,w,h},buffer,pixels,width) {
  for (let j=y-3; j<h; j++) {
    const i = ((top+j-y)*width + left-3)*4
    buffer.set(pixels.subarray(i,i+(w-x+3)*4),(j*w+x-3)*4)
  }
}

function writeTile({top,left,x,y,w},buffer,pixels,width,height) {
  // Match the exceptional outer six pixels in xtrans_interpolate.
  const endX = width-left<516 ? width-left-6 : 504
  const endY = height-top<516 ? height-top-6 : 504
  const startX = left===3 ? 3 : 8
  for (let j=top===3?3:8; j<endY; j++) {
    const i = ((j+y)*w+x)*4
    pixels.set(buffer.subarray(i+startX*4,i+endX*4),((top+j)*width+left+startX)*4)
  }
}

async function parallelTiles(queue,pixels,width,height,config,compiled,threads) {
  const workers = [], idle = []
  let timer
  try {
    await new Promise((resolve,reject) => {
      const fail = event => {
        // A nested worker load error would otherwise also reach the outer
        // RAW worker and abort the local retry.
        event?.preventDefault()
        reject(Error('X-Trans worker unavailable.'))
      }
      function dispatch() {
        clearTimeout(timer)
        timer = setTimeout(fail,15000)
        while (idle.length) {
          const tile = queue.next()
          if (!tile) break
          const {worker,buffer} = idle.pop()
          readTile(tile,buffer,pixels,width)
          worker.postMessage({tile,buffer},[buffer.buffer])
        }
      }
      for (let i=0; i<threads; i++) {
        const worker = new Worker(new URL('./xtrans-worker.js',import.meta.url),{type:'module'})
        workers.push(worker)
        worker.onerror = worker.onmessageerror = fail
        worker.onmessage = ({data:{tile,buffer}}) => {
          try {
            if (!buffer) return fail()
            writeTile(tile,buffer,pixels,width,height)
            if (queue.finish(tile)) return resolve()
            idle.push({worker,buffer})
            dispatch()
          } catch (error) { reject(error) }
        }
        worker.postMessage({config,compiled})
        idle.push({worker,buffer:new Uint16Array(528*528*4)})
      }
      dispatch()
    })
  } finally {
    clearTimeout(timer)
    for (const worker of workers) {
      worker.onmessage=null
      worker.terminate()
    }
  }
}

async function interpolate(pixels,width,height,config,compiled,threads) {
  const queue=tileQueue(width,height)
  if(threads>1) {
    try {
      await parallelTiles(queue,pixels,width,height,config,compiled,threads)
      return threads
    } catch {
      queue.retryPending()
    }
  }
  // On a tight device or after a pool failure, run the same three passes
  // inside the existing RAW worker, without a child or a transfer buffer.
  const {tileDecoder}=await import('./xtrans-module.js')
  const decoder=await tileDecoder(config,compiled)
  try {
    for(let tile=queue.next();tile;tile=queue.next()) {
      readTile(tile,decoder.data,pixels,width)
      decoder.process(tile)
      writeTile(tile,decoder.data,pixels,width,height)
      queue.finish(tile)
    }
    return 1
  } finally { decoder.dispose() }
}

// LibRaw flip_index, applied after the eight-pixel border interpolation.
export function orientedFrame(pixels,width,height,flip) {
  if (!flip) return {width,height,rgba:pixels.slice()}
  const rgba = new Uint16Array(pixels.length)
  const stride = flip&4 ? height : width
  // Copy pairs of channels as bits. Portrait transposition updates only
  // 16 destination rows at once so their cache lines stay hot.
  const aligned = pixels.byteOffset%4 ? pixels.slice() : pixels
  const src = new Uint32Array(aligned.buffer,aligned.byteOffset,pixels.length/2)
  const dst = new Uint32Array(rgba.buffer)
  const block = flip&4 ? 16 : width
  const dx = (flip&1 ? -2 : 2) * (flip&4 ? stride : 1)
  for (let x=0; x<width; x+=block) {
    const end = Math.min(width,x+block)
    const col = flip&1 ? width-1-x : x
    for (let y=0; y<height; y++) {
      const row = flip&2 ? height-1-y : y
      let from = (y*width+x)*2
      let to = (flip&4 ? col*stride+row : row*stride+col)*2
      for (let i=x; i<end; i++,from+=2,to+=dx) {
        dst[to] = src[from]
        dst[to+1] = src[from+1]
      }
    }
  }
  return {width:stride,height:flip&4?width:height,rgba}
}

export function workerCount(width,height,{deviceMemory,hardwareConcurrency},maxWorkers) {
  const cpus=Number.isInteger(hardwareConcurrency)?hardwareConcurrency:2
  // A single local decoder still owns a Wasm heap while the final sensor
  // frame is copied. Two workers had a similar or smaller measured peak.
  const limited=deviceMemory<=4 || (!deviceMemory && cpus<=4)
  const cap=Number.isInteger(maxWorkers)&&maxWorkers>0?maxWorkers:6
  return Math.max(1,Math.min(limited?2:6,cap,cpus-1,tileCount(height),Math.ceil(tileCount(width)/2)))
}

export async function developXTrans(input,{width,height,flip},balance,{preview,sites,maxWorkers,owned}) {
  const threads = workerCount(width,height,navigator,maxWorkers)
  if (width<512 || height<512 || width>16383 || height>16383 ||
      ![0,3,5,6].includes(flip)) return null
  const url = new URL('../assets/raw/xtrans/decoder.wasm',import.meta.url)
  const [{instantiate},compiled] = await Promise.all([
    import('./xtrans-module.js'),WebAssembly.compileStreaming(fetch(url)),
  ])
  const mod = await instantiate(compiled)
  const base = mod._config_ptr()
  const size = mod._config_size()
  if (sites && (sites.samples.length!==width*height || sites.config.length!==size)) return null
  const bytes = mod._malloc(sites ? sites.samples.byteLength : input.byteLength)
  if (!bytes) return null
  try {
    let ptr
    if (sites) {
      mod.HEAPU8.set(sites.config,base)
      mod.HEAPU16.set(sites.samples,bytes/2)
      sites.samples.buffer.transfer?.(0)
      ptr = mod._resume(width,height,bytes)
    } else {
      const length=input.byteLength
      mod.HEAPU8.set(input instanceof Uint8Array?input:new Uint8Array(input),bytes)
      // Only release the worker's own temporary file buffer. The stock
      // decoder already retains its private input for any fallback.
      if(owned)input.transfer?.(0)
      ptr = mod._prepare(bytes,length,width,height,flip,preview,...balance)
    }
    if (!ptr) return null
    const pixels = mod.HEAPU16.subarray(ptr/2,ptr/2+width*height*4)
    const config = mod.HEAPU8.slice(base,base+size)
    const rawThreads=preview?1:await interpolate(pixels,width,height,config,compiled,threads)
    mod._finish(preview)
    const frame = orientedFrame(pixels,width,height,flip)
    if (!preview) return {...frame,rawThreads}
    mod._pack_sites()
    return {...frame,sites:{config,samples:pixels.slice(0,width*height)}}
  } finally {
    mod._close_raw()
    mod._free(bytes)
  }
}
