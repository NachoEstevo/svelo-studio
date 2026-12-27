// Some WebGL implementations accept drawingBufferColorSpace but present the
// same sRGB pixels. Test a color that lies inside both gamuts so the result
// is independent of gamut mapping. Never touch a photo or the live GL state.
function verifySurface(gl) {
  const attrs=gl.getContextAttributes()
  const doc=gl.canvas.ownerDocument
  const canvas=doc.createElement('canvas')
  canvas.width=canvas.height=8
  const probe=canvas.getContext('webgl2',{
    alpha:attrs.alpha, antialias:attrs.antialias, depth:attrs.depth,
    premultipliedAlpha:attrs.premultipliedAlpha, preserveDrawingBuffer:attrs.preserveDrawingBuffer,
  })
  if(!probe)return false
  try {
    const copy=doc.createElement('canvas')
    copy.width=copy.height=8
    const ctx=copy.getContext('2d',{colorSpace:'srgb',willReadFrequently:true})
    function patch(space,expected) {
      if(!switchSpace(probe,space))return false
      probe.clearColor(102/255,178/255,77/255,1)
      probe.clear(probe.COLOR_BUFFER_BIT)
      ctx.drawImage(canvas,0,0)
      const pixel=ctx.getImageData(4,4,1,1).data
      return expected.every((v,i)=>Math.abs(pixel[i]-v)<=3)
    }
    return patch('display-p3',[71,180,59])&&patch('srgb',[102,178,77])
  } finally {
    probe.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

function switchSpace(gl,space) {
  if(gl.drawingBufferColorSpace===space)return true
  gl.drawingBufferColorSpace=space
  // Reallocate the drawing buffer. Chrome can keep the old color tag when
  // the next frame has the same size. A mode change always schedules a draw.
  gl.canvas.width=gl.canvas.width
  return gl.drawingBufferColorSpace===space
}

// Offscreen renderers stay in sRGB. Only the editor activates display
// negotiation, once at startup and again after a context restoration.
export function createDisplay(gl,media=globalThis.matchMedia?.('(color-gamut: p3)'),probe=verifySurface) {
  let active=false, supported=false, mode='srgb', space='srgb'
  const display={
    get space(){return space},
    get mode(){return mode},
    get wideScreen(){return !!media?.matches},
    get supported(){return supported},
    onchange:null,
    set(next){
      mode=next==='srgb'||next==='display-p3'?next:'auto'
      if(!active) {
        active=true
        media?.addEventListener?.('change',update)
        restore()
      } else update()
    },
    restore,
    dispose(){
      media?.removeEventListener?.('change',update)
      display.onchange=null
      active=false
    },
  }
  function restore(){
    if(!active)return
    try {
      supported='drawingBufferColorSpace' in gl && probe(gl)
    } catch {supported=false}
    update()
  }
  function update(){
    if(gl.isContextLost?.())return
    const wide=mode==='display-p3'||mode==='auto'&&display.wideScreen
    if(supported) {
      try {supported=switchSpace(gl,wide?'display-p3':'srgb')}
      catch {supported=false}
    }
    if(!supported&&gl.drawingBufferColorSpace==='display-p3') {
      try {switchSpace(gl,'srgb')} catch { /* Match the buffer reported below. */ }
    }
    space=gl.drawingBufferColorSpace==='display-p3'?'display-p3':'srgb'
    display.onchange?.()
  }
  return display
}
