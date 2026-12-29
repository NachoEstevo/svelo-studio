// The GPU renders into a private readback target. Wait for each write before
// drawing again so the worker holds at most one float tile and one PNG band.
export function createBackgroundPng(width,height,colorSpace,signal){
  signal?.throwIfAborted()
  const worker=new Worker(new URL('./png-worker.js',import.meta.url),{type:'module'})
  let pending,closed
  function close(reason){
    if(closed)return
    closed=reason||Error('PNG encoder closed.')
    signal?.removeEventListener('abort',abort)
    worker.terminate()
    pending?.reject(closed)
    pending=null
  }
  function abort(){close(signal?.reason)}
  signal?.addEventListener('abort',abort,{once:true})
  worker.onerror=worker.onmessageerror=()=>close(Error('Could not encode this 16-bit PNG.'))
  worker.onmessage=({data})=>{
    if(data.error)return close(Error(data.error))
    pending?.resolve(data.blob)
    pending=null
  }

  function send(message,transfer){
    if(closed)throw closed
    if(pending)throw Error('Wait for the previous PNG tile.')
    return new Promise((resolve,reject)=>{
      pending={resolve,reject}
      try{worker.postMessage(message,transfer)}
      catch(error){close(error)}
    })
  }
  function write(tile,pixels){
    if(!(pixels instanceof Float32Array)||pixels.byteLength!==pixels.buffer.byteLength)
      throw Error('Expected a disposable float readback tile.')
    return send({width,height,colorSpace,tile,pixels},[pixels.buffer])
  }
  async function finish(){
    try{return await send({finish:true},[])}
    finally{close()}
  }
  return {write,finish,abort}
}
