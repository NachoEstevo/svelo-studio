// One full-quality development per selected X-Trans photo. Exports join
// the same job. A failed job can be retried but never returns the fast pass.
export function refinement(load, publish, status) {
  let controller, task
  function start() {
    controller?.abort()
    const {signal}=controller=new AbortController()
    status('Refining…')
    task=load(signal).then(image=>{
      signal.throwIfAborted()
      if(image.rawPreview||!image.scene)throw Error('Full quality RAW development failed.')
      publish(image)
      status('')
      return image
    })
    task.catch(error=>{
      if(signal.aborted)return
      task=null
      status('Preview only',error)
    })
    return task
  }
  start()
  async function full(signal){
    signal?.throwIfAborted()
    const pending=task??start()
    if(!signal)return pending
    // Stopping the batch stops its wait. The visible editor still needs
    // this worker, so only changing photographs should terminate it.
    let abort
    const stopped=new Promise((_,reject)=>{
      abort=()=>reject(signal.reason)
      signal.addEventListener('abort',abort,{once:true})
    })
    try {return await Promise.race([pending,stopped])}
    finally {signal.removeEventListener('abort',abort)}
  }
  return {full, cancel:()=>controller.abort()}
}
