// The binding's cfaPattern describes channel names, not the sensor layout.
// Look for the same 6 × 6 XTransLayout tag as LibRaw, even when IndexedDB
// has restored the file as a Blob with no name. Leave Bayer RAFs alone.
export function isXTransRaf(input) {
  if (input.byteLength < 100) return false
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (new TextDecoder().decode(bytes.subarray(0,16)) !== 'FUJIFILMCCD-RAW ') return false
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const start = data.getUint32(92)
  const end = start + data.getUint32(96)
  if (start < 100 || start + 4 > end || end > bytes.length) return false
  const entries = data.getUint32(start)
  if (entries > 255) return false
  let at = start + 4
  for (let i=0; i<entries; i++) {
    if (at + 4 > end) return false
    const tag = data.getUint16(at)
    const size = data.getUint16(at+2)
    at += 4
    if (at + size > end) return false
    if (tag === 0x0131 && size === 36) {
      const counts = [0,0,0]
      for (const channel of bytes.subarray(at,at+size)) {
        if (channel > 2) return false
        counts[channel]++
      }
      return counts[0] === 8 && counts[1] === 20 && counts[2] === 8
    }
    at += size
  }
  return false
}
