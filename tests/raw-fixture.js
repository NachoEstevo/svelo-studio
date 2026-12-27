// Synthetic uncompressed RGGB mosaic with no thumbnail. The top contains a
// linear wedge, the bottom three chromatic patches. All data is generated here.
export function dngFixture(orientation = 1, wide = false) {
  // XYZ D65 to the hypothetical camera primaries. The wide fixture puts its
  // green patch beyond sRGB and within Display P3.
  const matrix = wide
    ? [2.493497,-0.931384,-0.402711,-0.829489,1.762664,0.023625,0.035846,-0.076172,0.956885]
    : [3.24045,-1.53714,-0.49853,-0.96927,1.87601,0.04156,0.05564,-0.20403,1.05723]
  const width = 1024, height = 128, origin = 1024
  const black = 512, white = 15871
  const buffer = new ArrayBuffer(origin + 2 * width * height)
  const view = new DataView(buffer)
  const word = (p, v) => view.setUint16(p, v, true)
  const long = (p, v) => view.setUint32(p, v, true)
  const tags = [
    [254,4,[0]], [256,4,[width]], [257,4,[height]], [258,3,[16]], [259,3,[1]], [262,3,[32803]],
    [271,2,'Luma'], [272,2,'Generated RGGB'], [273,4,[origin]], [274,3,[orientation]],
    [277,3,[1]], [278,4,[height]], [279,4,[2*width*height]], [284,3,[1]],
    [33421,3,[2,2]], [33422,1,[0,1,1,2]],
    [50706,1,[1,4,0,0]], [50707,1,[1,1,0,0]], [50708,2,'Luma Generated RGGB'],
    [50710,1,[0,1,2]], [50711,3,[1]], [50713,3,[1,1]], [50714,3,[black]], [50717,4,[white]],
    [50721,10,matrix],
    [50728,5,[1,1,1]], [50778,3,[21]], [50829,4,[0,0,height,width]],
  ]
  word(0, 0x4949)
  word(2, 42)
  long(4, 8)
  word(8, tags.length)
  let payload = 10 + tags.length * 12 + 4
  tags.forEach(([tag, type, data], index) => {
    const offset = 10 + index * 12
    const size = {1:1,2:1,3:2,4:4,5:8,10:8}[type]
    const values = type === 2 ? new TextEncoder().encode(data+'\0') : data
    word(offset, tag)
    word(offset+2, type)
    long(offset+4, values.length)
    let target = offset + 8
    if (size * values.length > 4) {
      long(target, payload)
      target = payload
      payload += (size * values.length + 1) & ~1
    }
    values.forEach((v, i) => {
      const p = target + i * size
      if (size === 1) view.setUint8(p, v)
      if (size === 2) word(p, v)
      if (size === 4) long(p, v)
      if (size === 8) {
        view.setInt32(p, Math.round(v * 100000), true)
        long(p+4, 100000)
      }
    })
  })
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const primary = (x & 1) + (y & 1)
      const value = y < height/2 ? x / (width-1) : Math.floor(3*x/width) === primary ? .8 : .1
      word(origin + 2 * (y * width + x), black + Math.round((white - black) * value))
    }
  }
  return buffer
}
