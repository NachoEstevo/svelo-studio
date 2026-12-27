import test from 'node:test'
import assert from 'node:assert/strict'
import {embeddedCameraProfile,parseCameraProfile,validateCameraProfile} from '../lib/camera-profile.js'
import {activeProfile,cameraProfiles,loadProfiles,prepareProfile,profileNeedsFile,stageProfiles} from '../lib/local-profiles.js'
import {developRaw} from '../lib/raw-decode.js'
import {dualDngFixture,mapTags,profileFixture} from './profile-fixture.js'

const model = 'Luma Generated RGGB'
const parse = overrides => parseCameraProfile(profileFixture(overrides),model)
const scene = overrides => ({model,whiteBalanceSource:'camera',embeddedProfile:embeddedCameraProfile(dualDngFixture(overrides))})
const project = (cameraProfile,enabled) => ({
  process:'scene',cursor:0,
  history:[false,enabled].map(hueSatMap => ({settings:{cameraProfile,hueSatMap}})),
})

test.afterEach(()=>cameraProfiles.clear())

test('DCP and embedded profiles preserve saturation-fastest float triplets and reversed illuminants',async()=>{
  const tags = {...mapTags({encoding:1}),50778:[3,[21]],50779:[3,[17]]}
  const expected = {
    dims:[6,3,2],encoding:1,tables:[50938,50939].map(id => new Float32Array(tags[id][1])),
  }
  for (const little of [true,false]) {
    const input = profileFixture(tags,little)
    const bytes = new Uint8Array(input.byteLength+11)
    bytes.set(new Uint8Array(input),7)
    const profile = parseCameraProfile(bytes.subarray(7,-4),model)
    bytes.fill(0)
    assert.deepEqual(profile.temperatures,[6504,2856])
    assert.deepEqual(profile.hueSatMap,expected)
    assert.equal(profile.hueSatWarning,undefined)
  }
  const raw = await developRaw(dualDngFixture(tags),'scene')
  assert.deepEqual(raw.scene.embeddedProfile.hueSatMap,expected)
  assert.equal(raw.scene.embeddedProfile,raw.sceneProxy.scene.embeddedProfile)
})

test('Either single table applies to both lights, one value slice ignores encoding',()=>{
  const tags = mapTags({dims:[1,2,1],encoding:1})
  for (const id of [50938,50939]) {
    const profile = parse({...tags,[id === 50938 ? 50939 : 50938]:null})
    assert.deepEqual(profile.hueSatMap,{
      dims:[1,2,1],encoding:0,tables:[new Float32Array(tags[id][1])],
    })
  }
  assert.deepEqual(parse({...tags,50937:[4,[1,2]]}).hueSatMap,parse(tags).hueSatMap)
  assert.equal(parse({...mapTags(),51107:null}).hueSatMap.encoding,0)
  assert.equal(parse({...mapTags(),52551:[7,[1,0,0,0,0,0,0,0]]}).hueSatMap.tables.length,2)
  const plain = parse()
  assert.equal(plain.hueSatMap,null)
  assert.equal(plain.hueSatWarning,undefined)
})

test('Compact tables restore neutral triplets independently for each hue and value',()=>{
  const fn = (h,s,v) => [h*10+s+v,s/2,1+v+s]
  const compact = mapTags({dims:[3,4,2],compact:true,tables:[fn]})
  const full = mapTags({dims:[3,4,2],tables:[(h,s,v) => s ? fn(h,s,v) : [h*10+1+v,.5,1]]})
  const actual = parse(compact).hueSatMap
  assert.ok(actual)
  assert.deepEqual(actual,parse(full).hueSatMap)
})

test('Unsupported or malformed map data leaves valid matrices usable, never a partial pair',()=>{
  const tags = mapTags()
  const plain = parse()
  const invalid = [
    {50937:null},{50938:null,50939:null},{50937:[3,[6,3,2]]},{50937:[4,[6]]},
    {50937:[4,[0,3,2]]},{50937:[4,[6,1,2]]},{50937:[4,[6,3,0]]},
    {50937:[4,[0xffffffff,256,256]]},{50937:[4,[1024,256,2]]},
    {50938:[4,tags[50938][1]]},{50939:[11,tags[50939][1].slice(0,-1)]},
    {51107:[4,[2]]},{51107:[3,[1]]},{51107:[4,[0,0]]},
    {52551:[7,[1,0,1,0,0,0,0,0]]},{52551:[7,[1,0,0,0]]},
  ]
  for (const [i,value] of [[0,NaN],[4,Infinity],[5,-1],[2,.9],[3,361],[4,33]]) {
    const data = tags[50939][1].slice()
    data[i] = value
    invalid.push({50939:[11,data]})
  }
  for (const overrides of invalid) {
    const input = {...tags,...overrides}
    for (const profile of [parse(input),embeddedCameraProfile(dualDngFixture(input))]) {
      assert.deepEqual(profile.colorMatrices,plain.colorMatrices)
      assert.equal(profile.hueSatMap,null)
      assert.match(profile.hueSatWarning,/HueSatMap/)
      assert.equal(validateCameraProfile(profile),profile)
    }
  }
})

test('Untrusted table pointers and counts cannot reach the directory or leave the input view',()=>{
  const input = profileFixture(mapTags())
  const view = new DataView(input)
  let p = 10
  while (view.getUint16(p,true) !== 50939) p+=12
  for (const [field,value] of [[4,0xffffffff],[8,0xffffffff],[8,8],[8,input.byteLength-8]]) {
    const copy = input.slice(0)
    new DataView(copy).setUint32(p+field,value,true)
    assert.match(parseCameraProfile(copy).hueSatWarning,/HueSatMap/)
  }
})

test('Local profile records retain typed tables and reject invalid cached data',async()=>{
  const entry = await prepareProfile(new Blob([profileFixture(mapTags())]),model)
  const {id,profile} = structuredClone(entry)
  const {hueSatMap:map} = profile
  for (const patch of [{tables:[]},{tables:[Array.from(map.tables[0])]},{dims:[9,10,11]},{encoding:2}]) {
    loadProfiles([{id,profile:{...profile,hueSatMap:{...map,...patch}}}])
    assert.ok(!cameraProfiles.has(id))
  }
  loadProfiles([{id,profile}])
  assert.deepEqual(cameraProfiles.get(id),entry.profile)
  const withGains = scene({50727:[5,[1,.9,1.1]]})
  assert.equal(activeProfile(withGains,{cameraProfile:id}).hueSatMap,map)
})

test('Only mapped revisions need a relink for a legacy matrix-only cache, including redo',async()=>{
  const file = new Blob([profileFixture(mapTags())])
  const entry = await prepareProfile(file,model)
  const {id,profile} = structuredClone(entry)
  delete profile.hueSatMap
  const camera = scene()
  const data = project(id,true)
  assert.equal(profileNeedsFile(data,id),true)
  loadProfiles([{id,profile}])
  assert.equal(profileNeedsFile(project(id,false),id),false)
  assert.deepEqual(await stageProfiles(camera,project(id,false)),[])
  assert.equal(profileNeedsFile(data,id),true)
  await assert.rejects(stageProfiles(camera,data),/missing DCP/)
  const files = new Map([[id,file]])
  const staged = await stageProfiles(camera,data,files)
  assert.deepEqual(staged,[entry])
  assert.equal(cameraProfiles.get(id).hueSatMap,undefined)
  loadProfiles(staged)
  assert.equal(profileNeedsFile(data,id),false)
  assert.deepEqual(await stageProfiles(camera,data),[])
})

test('Restoring a mapped revision requires the profile to contain a supported map',async()=>{
  const embedded = project('embedded',true)
  assert.equal(profileNeedsFile(embedded,'embedded'),false)
  await assert.rejects(stageProfiles(scene(),embedded),/HueSatMap/)
  assert.deepEqual(await stageProfiles(scene(mapTags()),embedded),[])
  const file = new Blob([profileFixture()])
  const entry = await prepareProfile(file,model)
  const external = project(entry.id,true)
  await assert.rejects(stageProfiles(scene(),external,new Map([[entry.id,file]])),/HueSatMap/)
  loadProfiles([entry])
  assert.equal(profileNeedsFile(external,entry.id),false)
  await assert.rejects(stageProfiles(scene(),external),/HueSatMap/)
})
