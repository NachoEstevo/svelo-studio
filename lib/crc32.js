const crcTable = Uint32Array.from({length:256}, (_,i) => {
  for (let k=0;k<8;k++) i=(i>>>1)^((i&1)?0xedb88320:0)
  return i
})

// Pass the finalized checksum from a previous block to continue streaming.
export function crc32(bytes, previous = 0) {
  let crc = ~previous
  for (let i=0;i<bytes.length;i++) crc=(crc>>>8)^crcTable[(crc^bytes[i])&255]
  return ~crc >>> 0
}
