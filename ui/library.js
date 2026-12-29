import { $, escape, modal } from './shell.js'
import { icon, button } from './icons.js'
import { openBatch } from './batch.js'
import { defaults, styleFrom } from '../lib/settings.js'
import {sameEdit} from '../lib/edit-media.js'
import {statusLabel} from './library-status.js'
import {activeAlbum,albums,selectAlbum} from '../lib/albums.js'
import {openFolder} from './folders.js'

const initial = defaults()
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const count = n => n + (n === 1 ? ' photo' : ' photos')
const stars = n => n === 1 ? '1 star' : n + ' stars'
const ratingOptions = [1, 2, 3, 4, 5]

function edited(photo) {
  const data = photo.data
  if (!data?.cursor) return false
  // RAW originals can start with an embedded profile and Adaptive detail.
  const original = data.process === 'scene' ? { ...initial, ...data.history[0].settings } : initial
  return !sameEdit({ ...initial, ...data.history[data.cursor].settings },original)
}

function controls() {
  return `<div class="library-tools">
    <div id="library-source" role="group" aria-label="Photo source">
      <button data-source="all">All photos</button>
      <button data-source="mine">My photos</button>
      <button data-source="samples">Samples</button>
      <button data-source="layers" id="library-layered" hidden>Layers</button>
      <button data-source="unsaved" id="library-unsaved" hidden>Unsaved</button>
    </div>
    <select id="library-album" aria-label="Photo source or folder album" hidden></select>
    <label class="library-search">${icon('search', 16)}
      <input type="search" id="library-search" placeholder="Search photos" aria-label="Search by filename, camera or photographer">
    </label>
    <select id="library-rating" aria-label="Filter by rating">
      <option value="">All ratings</option><option value="0">Unrated</option>
      ${ratingOptions.map(n => `<option value="${n}">${stars(n)}${n < 5 ? ' & up' : ''}</option>`).join('')}
    </select>
    <select id="library-sort" aria-label="Sort photos">
      <option value="order">Import order</option><option value="newest">Newest first</option>
      <option value="name">Name A–Z</option><option value="rating">Top rated</option>
      <option value="edited">Edited first</option>
    </select>
  </div>
  <div id="library-grid" aria-label="Photos"></div>
  <div class="library-bottom">
    <label><input id="library-all" type="checkbox">Select all</label>
    <span id="library-status" role="status"></span>
    <button id="library-clear" hidden>Clear</button>
    ${button('library-export','Export selected photos','export','Export','outline',16)}
    ${button('library-apply','Apply settings from the current photo','paste','Apply settings','primary',16)}
  </div>
  <dialog id="library-confirm" aria-labelledby="sync-heading"></dialog>`
}

function tile(p, index, current, checked, changed, status, layered) {
  const name = escape(p.name)
  return `<div class="library-tile" data-index="${index}">
    <button class="library-open" aria-label="Open ${name}" aria-current="${current}" title="${name}">
      <img alt="" loading="lazy" decoding="async" draggable="false" src="${escape(p.thumb)}">
      <strong>${name}</strong>
      <small class="${status?'storage-alert':''}">${statusLabel[status]??(changed?'Edited':'Original')}${p.demo?' · Sample':''}</small>
    </button>
    ${layered ? '<button class="library-resume" aria-label="Open composition for '+name+'" title="Open composition">'+icon('layers',17)+'</button>' :
      current ? '<span class="library-current">Editing</span>' : ''}
    <label class="library-check"><input type="checkbox" aria-label="Select ${name}" ${checked ? 'checked' : ''}></label>
    <label class="library-stars ${p.rating ? 'rated' : ''}">
      ${icon('star',15)}<span>${p.rating || '–'}</span>
      <select aria-label="Rate ${name}" title="Rate ${name}">
        <option value="0">Unrated</option>
        ${ratingOptions.map(n => `<option value="${n}" ${p.rating === n ? 'selected' : ''}>${stars(n)}</option>`).join('')}
      </select>
    </label>
  </div>`
}

function confirmSettings(ctx, targets, onDone) {
  const confirm = $('library-confirm')
  const reset = JSON.stringify(styleFrom(ctx.s)) === JSON.stringify(styleFrom(initial))
  const future = targets.some(p => p.data && p.data.cursor < p.data.history.length - 1)
  confirm.innerHTML = `<h2 id="sync-heading">Apply settings to ${count(targets.length)}?</h2>
    <p>${reset ? 'The current photo has no global edits. This will reset global settings on the selected photos.' :
      'Replace light, color, LUT, detail and effects with the settings from <strong>'+escape(ctx.photo.name)+'</strong>.'}</p>
    <ul>${targets.map(p => `<li><img src="${escape(p.thumb)}" loading="lazy" alt=""><span>${escape(p.name)}</span></li>`).join('')}</ul>
    <p>Each photo keeps its crop, rotation, masks and rating. You can undo this in each photo’s history.</p>
    ${future ? '<p>New edits replace any redo steps.</p>' : ''}
    <p id="sync-error" class="error" role="alert"></p>
    <div class="row"><button id="sync-cancel" class="outline" autofocus>Cancel</button>
      <button id="sync-submit" class="primary">Apply settings</button></div>`
  const submit = $('sync-submit')
  const cancel = $('sync-cancel')
  cancel.onclick = () => confirm.close()
  confirm.oncancel = event => { if (submit.disabled) event.preventDefault() }
  submit.onclick = async () => {
    submit.disabled = cancel.disabled = true
    submit.textContent = 'Applying…'
    try {
      const n = await ctx.applySettings(targets)
      confirm.close()
      onDone(n)
    } catch (error) {
      $('sync-error').textContent = error.message
      submit.disabled = cancel.disabled = false
      submit.textContent = 'Retry'
    }
  }
  confirm.showModal()
}

export function openLibraryGrid(ctx,unsaved=false) {
  const { photos } = ctx.library
  const selected = new Set()
  const query = new Map()
  const folders=albums(photos)
  let source = unsaved?'unsaved':activeAlbum(photos)?.id??(ctx.photo.demo?'all':'mine'), visible = []
  modal('Photo library', controls(), 'library-dialog')
  $('dialog-heading').insertAdjacentHTML('afterend', `<span id="library-count" aria-live="polite"></span>
    ${button('library-shoot','Save a shoot with linked originals','save','Save shoot','outline',16)}
    ${button('library-folder','Open folder','folder','<span>Open folder</span>','outline',16)}
    ${button('library-import','Import photos','plus','Import','outline',16)}`)
  const grid = $('library-grid')
  const picker=$('library-album')
  const sources=$('library-source')
  if(folders.length){
    sources.hidden=true
    picker.hidden=false
    const group=document.createElement('optgroup')
    group.label='Folder albums'
    for(const album of folders)group.append(new Option(album.name+' · '+album.ids.length,album.id))
    for(const b of sources.children)picker.add(new Option(b.textContent,b.dataset.source))
    picker.append(group)
  }
  const search = $('library-search')
  const rating = $('library-rating')
  const sort = $('library-sort')
  const selectAll = $('library-all')
  const apply = $('library-apply')
  const clear = $('library-clear')
  const batch = $('library-export')
  function targetsInOrder() {
    const targets = visible.filter(p=>selected.has(p))
    for (const p of selected) if (!visible.includes(p)) targets.push(p)
    return targets
  }
  batch.onclick=()=>openBatch(ctx,targetsInOrder())
  $('library-shoot').onclick=async()=>{
    const {saveShoot}=await import('./project-shoot.js')
    if (grid.isConnected&&$('dialog').open) saveShoot(ctx,targetsInOrder())
  }

  function updateSelection(message) {
    let total = 0, shown = 0
    for (const p of visible) {
      total++
      if (selected.has(p)) shown++
    }
    selectAll.disabled = !total
    selectAll.checked = total > 0 && total === shown
    selectAll.indeterminate = shown > 0 && shown < total
    const hidden = selected.size - shown
    $('library-shoot').hidden=selected.size<2
    $('library-folder').hidden=selected.size>=2
    $('library-import').hidden=selected.size>=2
    clear.hidden = batch.disabled = !selected.size
    apply.disabled = selected.size === Number(selected.has(ctx.photo))
    $('library-status').textContent = message || (selected.size
      ? selected.size+' selected'+(hidden ? ' · '+hidden+' hidden' : '')
      : 'Select photos to export or copy settings from '+ctx.photo.name)
  }

  function refresh(scrollTop = 0) {
    $('library-unsaved').hidden=!ctx.library.unsaved
    $('library-layered').hidden=!ctx.compositions?.size
    if(!ctx.compositions?.size&&source==='layers')source='all'
    if (!ctx.library.unsaved&&source==='unsaved') source='all'
    const members=new Set(folders.find(a=>a.id===source)?.ids)
    if(folders.length){
      picker.value=source
      for(const [i,b] of [...sources.children].entries())picker.options[i].hidden=b.hidden
    }
    const term = fold(search.value.trim())
    const changed = new Set()
    visible = photos.filter(p => {
      if (members.size&&!members.has(p.id))return false
      if (source==='layers'&&!ctx.compositions.has(p.id)) return false
      if (source==='unsaved'&&!ctx.library.status(p)) return false
      if (source==='mine'&&p.demo||source==='samples'&&!p.demo) return false
      if (rating.value === '0' ? p.rating : p.rating < +rating.value) return false
      if (term) {
        if (!query.has(p)) query.set(p,fold([p.name,p.model,p.author].join(' ')))
        if (!query.get(p).includes(term)) return false
      }
      if (edited(p)) changed.add(p)
      return true
    })
    if (sort.value === 'name') visible.sort((a,b) => collator.compare(a.name,b.name))
    if (sort.value === 'newest') visible.reverse()
    if (sort.value === 'rating') visible.sort((a,b) => b.rating - a.rating)
    if (sort.value === 'edited') visible.sort((a,b) => changed.has(b) - changed.has(a))
    for (const b of $('library-source').children) b.setAttribute('aria-pressed', b.dataset.source === source)
    $('library-count').textContent = count(visible.length)
    if (visible.length) {
      grid.innerHTML = visible.map((p,i) => tile(p,i,p===ctx.photo,selected.has(p),changed.has(p),ctx.library.status(p),ctx.compositions?.has(p.id))).join('')
    } else {
      const mine = source === 'mine' && !photos.some(p => !p.demo)
      grid.innerHTML = `<div class="library-empty">${icon(mine?'folder':'search',25)}
        <strong>${mine ? 'No imported photos yet' : 'No matching photos'}</strong>
        <button class="outline">${mine ? 'Import photos' : 'Clear filters'}</button></div>`
      grid.querySelector('button').onclick = mine ? importPhotos : () => {
        search.value = rating.value = ''
        refresh()
      }
    }
    grid.scrollTop = scrollTop
    updateSelection()
  }

  function importPhotos() {
    $('dialog').close()
    $('import').click()
  }
  $('library-import').onclick = importPhotos
  $('library-folder').onclick = event => { if (event.isTrusted) openFolder(ctx) }
  sources.onclick = e => {
    if (!e.target.dataset.source) return
    source = e.target.dataset.source
    refresh()
  }
  picker.onchange=async()=>{
    source=picker.value
    const album=folders.find(a=>a.id===source)
    selectAlbum(album?.id??null)
    selected.clear()
    search.value=rating.value=''
    refresh()
    if(album&&!album.ids.includes(ctx.photo.id))await ctx.select(visible[0])
    ctx.gallery()
    if(grid.isConnected&&$('dialog').open)refresh()
  }
  search.oninput = rating.onchange = sort.onchange = () => refresh()
  grid.onclick = async e => {
    const tile = e.target.closest('.library-open,.library-resume')
    if (!tile) return
    $('dialog').close()
    const photo=visible[tile.parentElement.dataset.index]
    await ctx.select(photo)
    if(tile.matches('.library-resume')&&photo===ctx.photo)ctx.compose()
  }
  grid.onchange = e => {
    const input = e.target
    const p = visible[input.closest('.library-tile').dataset.index]
    if (input.type === 'checkbox') {
      if (input.checked) selected.add(p)
      else selected.delete(p)
      updateSelection()
    } else {
      p.rating = Number(input.value)
      const status=ctx.library.status(p)
      ctx.library.save(p).then(()=>{
        if (status!==ctx.library.status(p)&&grid.isConnected&&$('dialog').open) refresh(grid.scrollTop)
      })
      ctx.gallery()
      refresh(grid.scrollTop)
      grid.children[visible.indexOf(p)]?.querySelector('select')?.focus({preventScroll:true})
    }
  }
  selectAll.onchange = () => {
    for (const p of visible) {
      if (selectAll.checked) selected.add(p)
      else selected.delete(p)
    }
    for (const box of grid.querySelectorAll('input')) box.checked = selectAll.checked
    updateSelection()
  }
  clear.onclick = () => {
    selected.clear()
    for (const box of grid.querySelectorAll('input')) box.checked = false
    updateSelection()
  }
  apply.onclick = () => confirmSettings(ctx, [...selected].filter(p=>p!==ctx.photo), changed => {
    selected.clear()
    refresh(grid.scrollTop)
    updateSelection(changed ? 'Updated '+count(changed) : 'The selected photos already match.')
  })

  // A pending editor thumbnail can finish after the grid has opened.
  const observer = new MutationObserver(() => {
    if (!$('dialog').open) return
    for (const [i, p] of visible.entries()) {
      const image = grid.children[i]?.querySelector('img')
      if (image && image.src !== p.thumb) image.src = p.thumb
    }
  })
  observer.observe($('photos'), { subtree:true, childList:true, attributes:true, attributeFilter:['src'] })
  $('dialog').addEventListener('close', () => observer.disconnect(), { once:true })
  refresh()
}
