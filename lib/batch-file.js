// A batch has one outstanding operation. The worker owns the CRC calculation
// and payload buffers. Only metadata and file-backed references come back.
export async function openBatchFile(dir) {
  const worker=new Worker(new URL('./batch-file-worker.js',import.meta.url),{type:'module'})
  const cancel=()=>worker.postMessage({cancel:true})
  async function send(message,signal,onProgress) {
    signal?.throwIfAborted()
    signal?.addEventListener('abort',cancel,{once:true})
    try {
      return await new Promise((resolve,reject)=>{
        worker.onmessage=({data})=>{
          if (data.progress!==undefined) return onProgress?.(data.progress)
          if (data.error) return reject(new DOMException(data.error,data.name))
          resolve(data)
        }
        worker.onmessageerror=worker.onerror=()=>reject(Error('The local ZIP writer stopped.'))
        worker.postMessage(message)
      })
    } finally {
      signal?.removeEventListener('abort',cancel)
    }
  }
  try {
    await send({dir})
    return {
      append:(blob,entry,signal,progress)=>send({blob,entry},signal,progress),
      stop:()=>worker.terminate(),
    }
  } catch (error) {
    worker.terminate()
    throw error
  }
}
