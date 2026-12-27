export const digest = async data => new Uint8Array(await crypto.subtle.digest('SHA-256',data))
export const fingerprint = async data => Array.from(await digest(data),x => x.toString(16).padStart(2,'0')).join('')
