// Keep the historical 80 / 300 runs reproducible while allowing new
// validation and final confirmation sets with no shared photographs.
import assert from 'node:assert/strict'
import {samples as original} from './compose-street-samples.mjs'
import {extra} from './compose-extra-samples.mjs'
import {blind} from './compose-blind-samples.mjs'
import {confirm} from './compose-confirm-samples.mjs'

export const samples={...original,extra,blind,confirm}
assert.deepEqual(Object.values(samples).map(s=>s.length),[20,60,220,60,80])
const rows=Object.values(samples).flat()
for(const column of [0,1])assert.equal(new Set(rows.map(r=>r[column])).size,440)
