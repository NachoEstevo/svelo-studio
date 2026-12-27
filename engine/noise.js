// Copy at most 65,536 pixels. Preserve immediate neighbors within each
// patch, even if the preview canvas has a different aspect or resolution.
export function noiseSamples(source) {
  const {raw16,scene} = source
  const width = source.naturalWidth || source.width
  const height = source.naturalHeight || source.height
  if (!(raw16 instanceof Uint16Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || raw16.length !== width*height*4) {
    throw Error('Expected a linear 16-bit camera frame.')
  }
  const cols = Math.floor(width/8)
  const rows = Math.floor(height/8)
  const count = Math.min(1024,cols*rows)
  const levels = scene?.clipLevels
  const limits = levels?.length===3 && levels.every(x=>x>0 && x<=1) ? levels : [1,1,1]
  function pack(dest) {
    for (let i=0; i<count; i++) {
      // Stratify over whole patches and vary the phase to avoid aligning
      // every sample with one repeat of a stripe, weave or sensor pattern.
      const block = Math.floor((i+((i*40503)&65535)/65536)*(cols*rows)/count)
      const x = Math.floor(block%cols*(width-8)/Math.max(1,cols-1))
      const y = Math.floor(Math.floor(block/cols)*(height-8)/Math.max(1,rows-1))
      for (let row=0; row<8; row++) {
        const from = ((y+row)*width+x)*4, to = (8*i+row)*32
        for (let k=0; k<32; k++) dest[to+k] = raw16[from+k]
      }
    }
  }
  return {limits,pack,length:count*256}
}
