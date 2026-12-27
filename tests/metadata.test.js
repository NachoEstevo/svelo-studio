import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { tagOutput } from '../render/metadata.js'
import { srgb } from '../assets/profiles/srgb.js'

const hex = text => Buffer.from(text, 'hex')
const jpeg = (...headers) => new Blob([hex('ffd8'), ...headers, scan], {type:'image/jpeg'})
const scan = hex('ffda0008010100003f000102ff00e201ffd9')
const jfif = hex('ffe000104a46494600010101004800480000')
const bytes = async blob => Buffer.from(await blob.arrayBuffer())
const icc = Buffer.from('ICC_PROFILE\0')

test('JPEG without JFIF gains a single ICC v2 sRGB profile and optional print resolution', async () => {
  const result = await tagOutput(jpeg(),300)
  assert.equal(result.type,'image/jpeg')
  const data = await bytes(result)
  assert.equal(data.subarray(0,20).toString('hex'),'ffd8ffe000104a46494600010201012c012c0000')
  assert.equal(data.readUInt16BE(20),0xffe2)
  assert.equal(data.readUInt16BE(22),16 + srgb.length)
  assert.equal(data.indexOf(icc),24)
  assert.equal(data.readUInt16BE(36),0x0101)
  const embedded = data.subarray(38,38+srgb.length)
  assert.equal(embedded[8],2)
  assert.equal(embedded.toString('ascii',36,40),'acsp')
  assert.equal(createHash('sha256').update(embedded).digest('hex'),
    'af4efe28f6d311799865f325ba39184a2e978b113ca74124d60af7de22b105f4')
  assert.deepEqual(data.subarray(38+srgb.length),scan)
  assert.equal(await tagOutput(result),result)
})

test('JPEG preserves browser-supplied ICC data and edits JFIF in place across large headers', async () => {
  const exif = Buffer.concat([hex('ffe12002'),Buffer.alloc(8192,123)])
  const original = jpeg(jfif,exif,hex('ffe202f0'),icc,hex('0101'),srgb)
  const expected = await bytes(original)
  assert.equal(await tagOutput(original,0),original)
  const changed = await bytes(await tagOutput(original,300))
  expected.writeUInt16BE(300,14)
  expected.writeUInt16BE(300,16)
  assert.deepEqual(changed,expected)
})

test('Zero ppi preserves JFIF and does not invent a density when none was present', async () => {
  const withJfif = await bytes(await tagOutput(jpeg(jfif)))
  assert.deepEqual(withJfif.subarray(2,20),jfif)
  const without = await bytes(await tagOutput(jpeg()))
  assert.equal(without.indexOf('JFIF'),-1)
})

const pngHeader = hex('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02')
const idat = hex('0000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082')
const png = (...headers) => new Blob([pngHeader,...headers,idat], {type:'image/png'})
// Known chunk bytes including their independent CRC-32 values.
const srgbTag = hex('000000017352474200aece1ce9')
const gamma = hex('0000000467414d410000b18f0bfc6105')
const dpi300 = hex('000000097048597300002e2300002e230178a53f76')
const dpi144 = hex('0000000970485973000016250000162501495224f0')

test('PNG inserts color and resolution chunks before IDAT without changing the compressed stream', async () => {
  const result = await tagOutput(png(),300)
  assert.equal(result.type,'image/png')
  assert.deepEqual(await bytes(result),await bytes(png(srgbTag,gamma,dpi300)))
  assert.equal(await tagOutput(result),result)
  const updated = await tagOutput(result,144)
  assert.deepEqual(await bytes(updated),await bytes(png(dpi144,srgbTag,gamma)))
})

test('PNG keeps the encoder’s color and density when already supplied', async () => {
  const tagged = png(srgbTag,dpi144)
  assert.equal(await tagOutput(tagged),tagged)
  assert.deepEqual(await bytes(await tagOutput(png(gamma,dpi144))),await bytes(png(srgbTag,gamma,dpi144)))
  assert.deepEqual(await bytes(await tagOutput(png())),await bytes(png(srgbTag,gamma)))
})

test('WebP is unchanged and invalid output headers or densities are rejected', async () => {
  const webp = new Blob(['RIFF'],{type:'image/webp'})
  assert.equal(await tagOutput(webp,300),webp)
  await assert.rejects(tagOutput(new Blob([pngHeader],{type:'image/png'})),/header/)
  await assert.rejects(tagOutput(jpeg(hex('ffe00001'))),/segment/)
  for (const ppi of [NaN,-1,Infinity,65536]) await assert.rejects(tagOutput(jpeg(),ppi),RangeError)
})
