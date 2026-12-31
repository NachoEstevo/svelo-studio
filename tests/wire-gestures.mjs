// Simulate the preset after releasing the mouse. Use only the two ends of
// each trace. The middle vertices stay private to the coverage scorer.
export async function prepareGestures(){
  const {patchPins}=await import('/lib/patch.js')
  const {snapWire,fitWireStroke}=await import('/lib/wire-snap.js')
  const {wireSignal}=await import('/lib/wire-signal.js')
  const engine=window.renderer?.engine??await (await import('/engine/index.js')).createEngine()
  const clamp=x=>Math.min(1,Math.max(x,0))
  window.guidedWires=(image,spans,id,shift)=>{
    const {width:w,height:h}=image
    const size=Math.min(w,h)*.001
    const radius=Math.min(8,Math.floor(200*size))/2
    const marks=[]
    for(const [i,{points}] of spans.entries()){
      const [x,y]=points[0],[u,v]=points.at(-1)
      const delta=shift??((i+id)%2?2:-2)
      const off=delta/Math.hypot(u-x,v-y)
      const point=(a,b)=>[clamp((a-(v-y)*off)/w),clamp((b+(u-x)*off)/h)]
      const pins=patchPins([point(x,y),point(u,v)],w,h,radius)
      const mark={...pins,radius:radius/size,mode:'auto',wireDetail:true,feather:24,match:85,opacity:100,enabled:true}
      if(fitWireStroke)fitWireStroke(mark,image,true,engine,marks)
      else{
        // Reproduce the preset in 6432710, which has no fitWireStroke.
        Object.assign(mark,snapWire(mark,image))
        const fit=wireSignal(mark,image)
        if(fit)mark.wireSignal=fit
      }
      marks.push(mark)
    }
    return marks
  }
}
