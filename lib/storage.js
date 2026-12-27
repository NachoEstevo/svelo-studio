// Site-wide estimates include caches as well as the IndexedDB library.
export async function storageSpace(storage) {
  try {
    if (typeof storage?.estimate!=='function') return null
    const {usage,quota}=await storage.estimate()
    if (!Number.isFinite(usage)||usage<0) return null
    const available=Number.isFinite(quota)&&quota>=0 ? Math.max(0,quota-usage) : null
    return {usage,available}
  } catch {return null}
}

// Opening Projects must never prompt. Keep the request on its own click path.
export async function persistenceStatus(storage) {
  try {
    if (typeof storage?.persisted!=='function') return typeof storage?.persist==='function'?'unknown':'unavailable'
    const result=await storage.persisted()
    if (result===true) return 'persistent'
    if (result===false) return 'best-effort'
  } catch { /* Some browser settings block the status check. */ }
  return 'unknown'
}

export async function requestPersistence(storage) {
  try {
    if (typeof storage?.persist!=='function') return 'unavailable'
    const result=await storage.persist()
    if (result===true) return 'persistent'
    if (result===false) return 'declined'
  } catch { /* A failed request is different from a refusal. */ }
  return 'failed'
}
