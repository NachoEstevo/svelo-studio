import {$,escape,modal} from './shell.js'

export function findShortcut(e){
  if(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey||e.isComposing||e.key.toLowerCase()!=='k')return false
  e.preventDefault()
  return !e.repeat
}

export function findTools(workspace,items){
  modal('Find tools · '+workspace,`
    <input id="tool-query" type="text" role="combobox" aria-label="Find tools and actions"
      aria-autocomplete="list" aria-expanded="true" aria-controls="tool-results"
      placeholder="Search tools and actions" autocomplete="off" spellcheck="false" autofocus>
    <div id="tool-results" role="listbox" aria-label="Tools and actions"></div>
    <div id="tool-empty" role="status" hidden>No matching tools</div>
    <div class="tool-hint">↑ ↓ Navigate &nbsp; · &nbsp; Enter Choose &nbsp; · &nbsp; Esc Close</div>
  `,'palette')
  const dialog=$('dialog'),query=$('tool-query'),list=$('tool-results')
  let matches,index
  function select(next){
    if(!matches.length)return
    list.children[index]?.setAttribute('aria-selected','false')
    index=(next+matches.length)%matches.length
    const option=list.children[index]
    option.setAttribute('aria-selected','true')
    query.setAttribute('aria-activedescendant',option.id)
    option.scrollIntoView({block:'nearest'})
  }
  function render(){
    const term=query.value.trim().toLowerCase()
    const words=term.split(/\s+/)
    matches=items.filter(({label,tags=''})=>{
      const text=(label+' '+tags).toLowerCase()
      return words.every(word=>text.includes(word))
    })
    const rank=item=>item.label.toLowerCase().startsWith(term)?0:1
    matches.sort((a,b)=>rank(a)-rank(b))
    list.innerHTML=matches.map(({label,key},i)=>`
      <div id="tool-result-${i}" role="option" aria-selected="false" data-index="${i}">
        ${escape(label)}${key?'<kbd>'+escape(key)+'</kbd>':''}
      </div>`).join('')
    $('tool-empty').hidden=!!matches.length
    query.removeAttribute('aria-activedescendant')
    select(0)
  }
  function choose(i){
    const item=matches[i]
    if(!item)return
    // Let the shared dialog finish closing before an action attaches new
    // close listeners. File pickers require the original user gesture.
    if(!item.picker)dialog.addEventListener('close',item.run,{once:true})
    dialog.close()
    if(item.picker)item.run()
  }
  query.oninput=render
  query.onkeydown=e=>{
    if(e.isComposing)return
    if(e.key==='Enter'){
      e.preventDefault()
      e.stopPropagation()
      if(!e.repeat)choose(index)
    }else if(['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault()
      select(index+(e.key==='ArrowUp'?-1:1))
    }
  }
  list.onclick=e=>{
    const option=e.target.closest('[role=option]')
    if(option)choose(+option.dataset.index)
  }
  dialog.addEventListener('close',()=>{
    if(!dialog.open&&query.isConnected)dialog.replaceChildren()
  },{once:true})
  render()
  query.focus()
}
