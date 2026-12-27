// DisplayP3-v4.icc by Clinton Ingram (saucecontrol), released under CC0 1.0.
// https://github.com/saucecontrol/Compact-ICC-Profiles/blob/bdd84663061bc4ae95ca70decff54f581e27f702/profiles/DisplayP3-v4.icc
// https://github.com/saucecontrol/Compact-ICC-Profiles/blob/bdd84663061bc4ae95ca70decff54f581e27f702/license
// Precompress the unchanged 480-byte parametric profile once for PNG iCCP.
const encoded = [
  'eNpjYGB8kJOcW8yiwMCQm1dSFOTupBARGaXA/oiBmUGEgZOBj0E2Mbm4wDfYLYQBCIoTy4uTS4pyGFDAt2sMjCD6sm5G',
  'Yl7KYXOrc+E/wk4v9L5RFb5aIJEBP+BKSS1OBtJ/gFgpuaCohIGBUQHELi8pALFdgGyR5IzEFCA7AsjWKQI6EMhuAYmn',
  'Q9gzQOwkCHsNiF0UEuQMZB8AshXSkdhJSOzcnNJkqBtArudJzQsNBtJsQCzDUMwQwGAMDBN8apyB0ICBARRe6OFQnGZs',
  'BNHF48TAwHrv///PqgwM7JMZGP5O+P//98L///8uYmBgvsPAcCAPob/5PgOD7f7////vRoh57Wdg2GgODKadCDENCwYG',
  'QS4GhhM7CxKLIOHLDMRMaZkMDJ+WMzDwRjIwCF8A6okGAFyVYfw=',
].join('')

export const compressedP3 = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
