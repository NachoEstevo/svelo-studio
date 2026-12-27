export const digest = async data => new Uint8Array(await crypto.subtle.digest('SHA-256',data))
export const fingerprint = async data => Array.from(await digest(data),x => x.toString(16).padStart(2,'0')).join('')

// A fresh File or Blob read belongs to this operation. Release its backing
// store after Web Crypto finishes, especially when matching a whole shoot.
export async function fingerprintBlob(blob,read) {
  const bytes=await (read?read(blob):blob.arrayBuffer())
  try { return await fingerprint(bytes) }
  finally { bytes.transfer?.(0) }
}
