// sRGB and Display P3 share a transfer function. Keep the unbounded
// D65 primary transform in sync with engine/src/scene.blood.
const linear=v=>v<=10?v/3294.6:((v/255+.055)/1.055)**2.4
const code=v=>255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)
const table=Float64Array.from({length:256},(_,i)=>linear(i))

function p3ToLinearSRGB(r,g,b) {
  return [
    1.224940176*r-.224940176*g,
    -.042056955*r+1.042056955*g,
    -.019637555*r-.078636046*g+1.098273600*b,
  ]
}

export function linearSRGB(rgb,space) {
  const r=linear(rgb[0]),g=linear(rgb[1]),b=linear(rgb[2])
  return space==='display-p3'?p3ToLinearSRGB(r,g,b):[r,g,b]
}

// A disposable, unassociated RGBA8 thumbnail. The clamped destination
// clips display-gamut excursions only after converting all three channels.
export function p3ThumbnailToSRGB(pixels) {
  for(let i=0;i<pixels.length;i+=4) {
    const [r,g,b]=p3ToLinearSRGB(table[pixels[i]],table[pixels[i+1]],table[pixels[i+2]])
    pixels[i]=code(r)
    pixels[i+1]=code(g)
    pixels[i+2]=code(b)
  }
}
