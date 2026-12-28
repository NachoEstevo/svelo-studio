// Never let a slow write finish after a newer revision. Selection changes by
// themselves don't cause a disk write. The next edit includes the active layer.
export function autoSave(storage,show,signal) {
  let pending,writing,timeout,failure
  const dirty=()=>!!(pending||writing)
  function report(){
    const label=failure?'Save a copy':dirty()?'Saving…':'Saved locally'
    show(label,failure?.message)
  }
  function enqueue(doc){
    pending=doc
    failure=null
    if(!timeout&&!writing)timeout=setTimeout(flush,500)
    report()
  }
  async function drain(){
    while(pending){
      const doc=pending
      pending=null
      try{
        if(!storage)throw Error('Browser storage is unavailable. Save a project before leaving.')
        await storage.save(doc)
        failure=null
      }catch(error){
        pending??=doc
        failure=error
        return
      }
    }
  }
  async function flush(){
    clearTimeout(timeout)
    timeout=null
    if(!writing&&pending){
      writing=drain().finally(()=>{writing=null;report()})
    }
    if(writing)await writing
    return !dirty()
  }
  window.addEventListener('beforeunload',e=>{
    if(dirty()){e.preventDefault();e.returnValue=true}
  },{signal})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&pending)flush()
  },{signal})
  signal.addEventListener('abort',()=>clearTimeout(timeout))
  return {enqueue,flush,get failed(){return failure},get dirty(){return dirty()}}
}
