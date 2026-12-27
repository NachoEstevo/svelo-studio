// Sample contiguous native patches at either scale. Coarse measurements
// pool 3×3 boxes in Blood and use fewer, larger patches to bound the copy.
export function noiseSamples(source,coarse=false) {
  const {raw16,scene} = source
  const width = source.naturalWidth || source.width
  const height = source.naturalHeight || source.height
  if (!(raw16 instanceof Uint16Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || raw16.length !== width*height*4) {
    throw Error('Expected a linear 16-bit camera frame.')
  }
  const side = coarse ? 24 : 8
  const cols = Math.floor(width/side)
  const rows = Math.floor(height/side)
  const count = Math.min(coarse ? 256 : 1024,cols*rows)
  const levels = scene?.clipLevels
  const limits = levels?.length===3 && levels.every(x=>x>0 && x<=1) ? levels : [1,1,1]
  function pack(dest) {
    for (let i=0; i<count; i++) {
      // Stratify over whole patches and vary the phase to avoid aligning
      // every sample with one repeat of a stripe, weave or sensor pattern.
      const block = Math.floor((i+((i*40503)&65535)/65536)*(cols*rows)/count)
      const x = Math.floor(block%cols*(width-side)/Math.max(1,cols-1))
      const y = Math.floor(Math.floor(block/cols)*(height-side)/Math.max(1,rows-1))
      for (let row=0; row<side; row++) {
        const from = ((y+row)*width+x)*4, to = (side*i+row)*side*4
        for (let k=0; k<side*4; k++) dest[to+k] = raw16[from+k]
      }
    }
  }
  return {limits,pack,length:count*side*side*4}
}
