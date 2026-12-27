import {checkProfileRange,readProfileMap,validateProfileMap} from './profile-map.js'

// DNG 1.7.1, pp. 51, 57 and 63. These optional tags are independent of
// one another and of the dual-illuminant camera characterization.
export const maxProfileKnots = 8192
function check(ok) {
  if (!ok) throw Error('Invalid or unsupported profile rendering data.')
}

function checkCurve(points) {
  check(points instanceof Float32Array && points.length >= 4 && points.length <= 2*maxProfileKnots && points.length%2 === 0)
  check(points[0] === 0 && points[1] === 0)
  for (let i=2; i<points.length; i+=2) {
    check(points[i] > points[i-2] && points[i] <= 1 && points[i+1] >= 0 && points[i+1] <= 1)
  }
  // SDR specifies (1,1). Some camera profiles end a few percent early at
  // full white. Hold that last value through 1 without moving authored knots.
  check(points.at(-1) === 1 && points.at(-2) >= .95)
}

function readCurve(tags) {
  const {entries,word,uint,float,payload} = tags
  const tag = entries.get(50940)
  if (!tag) return null
  checkProfileRange(tags)
  const count = uint(tag+4)
  check(word(tag+2) === 11 && count >= 4 && count <= 2*maxProfileKnots && count%2 === 0)
  const p = payload(tag,4*count)
  const points = new Float32Array(count)
  for (let i=0; i<count; i++) points[i] = float(p+4*i)
  checkCurve(points)
  return points
}

function checkOffset(offset) {
  check(Number.isFinite(offset) && Math.abs(offset) <= 10)
}

function readOffset({entries,word,uint,int,payload}) {
  const tag = entries.get(51109)
  if (!tag) return null
  // DNG lists RATIONAL. In practice camera profiles use SRATIONAL for
  // both positive and negative offsets, so honor the type in the directory.
  const type = word(tag+2)
  check((type === 5 || type === 10) && uint(tag+4) === 1)
  const read = type === 10 ? int : uint
  const p = payload(tag,8)
  const offset = read(p)/read(p+4)
  checkOffset(offset)
  return offset
}

export function validateProfileLook({lookTable,toneCurve,exposureOffset}) {
  if (lookTable != null) validateProfileMap(lookTable,true)
  if (toneCurve != null) checkCurve(toneCurve)
  if (exposureOffset != null) checkOffset(exposureOffset)
}

export function readProfileLook(tags,profile) {
  const skipped = []
  profile.lookTable = profile.toneCurve = profile.exposureOffset = null
  try { profile.lookTable = readProfileMap(tags,true) } catch { skipped.push('color look') }
  try { profile.toneCurve = readCurve(tags) } catch { skipped.push('tone curve') }
  try { profile.exposureOffset = readOffset(tags) } catch { skipped.push('exposure offset') }
  if (skipped.length) profile.lookWarning = 'Unsupported profile data (' + skipped.join(', ') + ').'
}
