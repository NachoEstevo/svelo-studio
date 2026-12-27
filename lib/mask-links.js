// A layer can refer to any other mask. The renderer evaluates each shape
// once, with its sources first, then applies local edits in display order.
export const operations=['add','subtract','intersect']

export function maskPlan(masks) {
  const order=[],links=[],done=new Set(),path=new Set()
  function visit(i){
    if(done.has(i))return true
    if(path.has(i))return false
    path.add(i)
    const inputs=masks[i]?.links
    const used=new Set()
    if(inputs!==undefined){
      if(!Array.isArray(inputs)||inputs.length>=masks.length)return false
      for(const item of inputs){
        if(!item||!operations.includes(item.op))return false
        const j=item.index
        if(!Number.isInteger(j)||j<0||j>=masks.length||used.has(j)||!visit(j))return false
        used.add(j)
      }
    }
    order.push(i,links.length/2,used.size)
    for(const item of inputs||[])links.push(item.index,operations.indexOf(item.op))
    path.delete(i)
    done.add(i)
    return true
  }
  for(let i=0;i<masks.length;i++)if(!visit(i))return null
  return {order,links}
}

// Include indirect dependencies. Removing part of an intersection must not
// silently expand a sky, a Point Color selection or a local exposure.
function dependents(masks,index) {
  const used=new Set([index])
  for(const id of used){
    masks.forEach((m,i)=>{
      if(m.links?.some(link=>link.index===id))used.add(i)
    })
  }
  return used
}

export function availableMasks(masks,index) {
  const unavailable=dependents(masks,index)
  for(const item of masks[index].links||[])unavailable.add(item.index)
  return masks.map((_,i)=>i).filter(i=>!unavailable.has(i))
}

export function detachMask(masks,index) {
  const affected=dependents(masks,index)
  let hidden=0
  masks.forEach((m,i)=>{
    if(i===index)return
    if(affected.has(i)&&m.enabled){m.enabled=false;hidden++}
    if(!m.links)return
    m.links=m.links.filter(link=>link.index!==index)
    if(!m.links.length){delete m.links;return}
    for(const link of m.links)if(link.index>index)link.index--
  })
  return hidden
}
