import {snapshot} from './document-layer.js'

// Count each immutable asset once. Keep at least one undo when replacing a
// large original. Older states may retain 128 MiB beyond the current stack.
function trim(steps) {
  if(steps.length>81)steps.shift()
  const seen=new Set()
  let bytes=0
  for(let i=steps.length-1;i>=0;i--){
    for(const layer of steps[i].doc.layers){
      for(const asset of [layer.asset,layer.mask]){
        if(!asset||seen.has(asset))continue
        seen.add(asset)
        if(i<steps.length-1)bytes+=asset.size
      }
    }
    if(bytes>128*1024*1024){
      steps.splice(0,Math.min(i+1,steps.length-2))
      return
    }
  }
}

export function createHistory(doc) {
  const steps=[{doc:snapshot(doc)}]
  let cursor=0,lastGroup
  const current=()=>steps[cursor].doc
  return {
    get current(){return current()},
    get canUndo(){return cursor>0},
    get canRedo(){return cursor<steps.length-1},
    get undoLabel(){return steps[cursor].label||''},
    get redoLabel(){return steps[cursor+1]?.label||''},
    commit(next,label='Edit',group) {
      if(next===current())return current()
      const entry={doc:snapshot(next),label}
      if(group!=null&&group===lastGroup)steps[cursor]=entry
      else{
        steps.splice(cursor+1,steps.length,entry)
        trim(steps)
        cursor=steps.length-1
      }
      lastGroup=group
      return current()
    },
    // Selecting a layer should preserve redo, even midway through history.
    replace(next) {
      steps[cursor].doc=snapshot(next)
      lastGroup=undefined
      return current()
    },
    undo() {
      if(cursor>0)cursor--
      lastGroup=undefined
      return current()
    },
    redo() {
      if(cursor<steps.length-1)cursor++
      lastGroup=undefined
      return current()
    },
    reset(next) {
      steps.splice(0,steps.length,{doc:snapshot(next)})
      cursor=0
      lastGroup=undefined
      return current()
    },
  }
}
