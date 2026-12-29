// Mouse wheels may report lines or pages. Trackpads send fractional pixels.
export function wheelPixels(event){
  return event.deltaY*(event.deltaMode===1?32:event.deltaMode===2?240:1)
}

// Keep the fractional result between trackpad events. At small diameters
// a wheel notch should still move at least one step on the size slider.
export function wheelSize(value,pixels,slider){
  const ticks=Math.max(-3,Math.min(3,-pixels/100))
  const delta=Math.max(Math.abs(value*Math.expm1(ticks*.18)),Math.abs((+slider.step||1)*ticks))
  return Math.max(+slider.min,Math.min(+slider.max,value+Math.sign(ticks)*delta))
}
