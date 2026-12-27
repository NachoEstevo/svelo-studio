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
  return {full:()=>task??start(), cancel:()=>controller.abort()}
}
