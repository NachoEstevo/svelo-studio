// Folder access is temporary. Only the display name and local library IDs
// survive a reload. Keep the current tab usable if storage is unavailable.
const key='svelo-albums'
const state={albums:[],active:null}
try {
  const saved=JSON.parse(globalThis.window?.localStorage.getItem(key)??'null')
  if(Array.isArray(saved?.albums)) {
    state.albums=saved.albums.filter(a=>typeof a?.name==='string'&&typeof a.id==='string'&&Array.isArray(a.ids))
    state.active=saved.active
  }
} catch {}

export function albums(photos) {
  const available=new Set(photos.filter(p=>!p.demo).map(p=>p.id))
  return state.albums.map(({id,name,ids})=>({id,name,ids:ids.filter(i=>available.has(i))}))
    .filter(a=>a.ids.length)
}

export function activeAlbum(photos) {
  return state.active?albums(photos).find(a=>a.id===state.active)??null:null
}

export function selectAlbum(id) {
  state.active=id
  try {globalThis.window?.localStorage.setItem(key,JSON.stringify(state))} catch {}
}

export function openAlbum(photos,name,ids,rescanId,activate=true) {
  const available=new Set(photos.filter(p=>!p.demo).map(p=>p.id))
  const members=new Set(ids.filter(id=>available.has(id)))
  if(!members.size)return null
  const list=albums(photos)
  // Folder names are not unique. Recognize the live handle on rescan, or
  // require an original in common before reusing a name after a reload.
  let album=list.find(a=>a.id===rescanId)
  if(!album)album=list.find(a=>a.name===name&&a.ids.some(id=>members.has(id)))
  if(!album){
    album={id:'album-'+crypto.getRandomValues(new Uint32Array(3)).join('-'),name,ids:[]}
    list.push(album)
  }
  album.ids=[...new Set([...album.ids,...members])]
  state.albums=list
  selectAlbum(activate?album.id:state.active)
  return album
}
