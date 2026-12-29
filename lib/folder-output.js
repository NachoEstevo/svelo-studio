export function exportBase(value) {
  const stripped=value.replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g,'-').trim().replace(/^\.+|[. ]+$/g,'')
  const short=Array.from(stripped).slice(0,54).join('')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short)?'_'+short:short||'Photo'
}

// File System Access has no create-exclusive flag. Serialize writes from Svelo
// tabs, skip existing files and directories, then check again before writing.
export async function saveToFolder(directory,name,blob,signal) {
  const dot=name.lastIndexOf('.')
  if (dot<=0||/[\\/\x00-\x1f]/.test(name)) throw Error('Invalid export filename.')
  async function write() {
    for (let n=1;n<=10000;n++) {
      signal?.throwIfAborted()
      const candidate=n===1?name:name.slice(0,dot)+' ('+n+')'+name.slice(dot)
      try {
        await directory.getFileHandle(candidate)
        continue
      } catch (error) {
        if (error.name==='TypeMismatchError') continue
        if (error.name!=='NotFoundError') throw error
      }
      signal?.throwIfAborted()
      const file=await directory.getFileHandle(candidate,{create:true})
      if ((await file.getFile()).size) continue
      const stream=await file.createWritable({mode:'exclusive'})
      try {
        signal?.throwIfAborted()
        await stream.write(blob)
        signal?.throwIfAborted()
        if ((await file.getFile()).size) throw Error('The destination changed. Try again.')
        await stream.close()
        return candidate
      } catch (error) {
        await stream.abort().catch(()=>{})
        throw error
      }
    }
    throw Error('Too many files with this name. Choose another filename.')
  }
  const locks=globalThis.navigator?.locks
  return locks?locks.request('svelo-folder-export',write):write()
}
