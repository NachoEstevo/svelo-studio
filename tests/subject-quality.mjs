// Opt-in COCO instance benchmark. Store annotations and photos outside Svelo.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

const {COCO_INSTANCES,COCO_PHOTOS,PLAYWRIGHT,TUNE,VERBOSE,TINY_CONTEXT}=process.env
if(!COCO_INSTANCES||!COCO_PHOTOS)throw Error('Set COCO_INSTANCES and COCO_PHOTOS. See docs/compose-selection.md.')
const {chromium,webkit}=createRequire(import.meta.url)(PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)

// Extra photos for comparing context windows. The final group contains
// larger subjects. None of these images appear in the main 400 photos.
const tinyTargets={
  transport:[
    2036286,2037986,2037629,156837,357474,1764588,1364619,1368191,
    140485,2053276,361434,1767500,1787044,347506,2047997,344836,
    1791817,347279,1340517,344745,182722,240779,350039,360820,
    139810,1335451,175417,1773181,1339512,127618,2049091,179493
  ],
  people:[
    1758278,1720886,2027491,225909,1684407,1310841,1698876,509164,
    1676469,544499,1300369,1702043,2002965,537826,2165029,1275036,
    1273567,197372,470432,555399,540500,191888,1244602,2001321,
    1304335,1252197,2160218,447851,529500,1738632,1711017,1715981,
    1248665,196824,1754170,187613,255363,264369,563194,190916
  ],
  objects:[
    340958,341042,1655023,1671147,55603,339087,1985748,686775,
    2108388,1533845,1894780,1656800,1871034,1117631,1871711,1933553,
    1149234,1112308,647932,2187682,1664790,1108915,302994,1439814,
    303400,1600747,634435,1832893,1437313,608167,659602,302986,
    294466,1038088,696769,642054,1078025,704809,602375,1895786
  ],
  control:[
    407642,417096,419401,596097,417564,270627,1059227,713732,
    1078906,717719,1163127,271021,1529722,169899,1038337,697862,
    661669,32471,1808729,342306,633486,46582,338004,1983477
  ],
}

// Frozen annotation IDs. Alternate tuning and evaluation in each category.
// This keeps the same prompts even if more JPEGs are added later.
const regularTargets={
  animals:[
    42986,56706,2068643,64311,12032,587181,581806,68797,14231,40228,
    2190842,56237,42791,54999,36309,54280,274137,38175,39194,2067859,
    53690,589643,593125,7544,599344,8177,49104,36233,59463,6127,
    589976,50314,275900,56103,41629,56699,597107,580274,47894,581517,
    589742,70120,52095,57011,51020,50694,71914,36307,11923,582072,
    1413173,76991,580884,75473,48089,3172,12646,59052,50497,596215,
    46374,583200,595485,46853,2177246,580122,581408,36923,589250,37174,
    52320,47665,16782,1413462,38042,10068,4348,59605,47680,582668,
    589118,596049,601410,273858,273821,591432,589990,5415,74466,55405,
    600293,586905,47009,16435,596026,58088,57620,596094,52285,583961
  ],
  transport:[
    1368287,126643,1360514,161024,169920,1364776,173761,169700,1371354,155967,
    353652,173329,172485,244989,148611,365831,366175,158339,151487,1798863,
    1773942,348858,344944,156368,359260,365644,160471,174975,1775151,351654,
    2050672,169653,159176,1774296,176039,1790156,1777546,174076,365599,1770473,
    167614,157106,170225,156488,125639,157573,162961,394964,138741,133698,
    398974,395806,400632,132909,148103,348703,1338655,165411,352196,2052527,
    247436,1352895,126207,172763,1366785,1369993,160256,1334067,1799476,353685,
    395596,362248,396314,366139,148426,394068,160392,132002,159265,178856,
    164381,1764903,349280,165194,161545,174678,1373759,1779270,171722,150435,
    347459,1379121,1776210,165230,152123,172889,170524,151030,358334,134797
  ],
  objects:[
    633972,655736,324614,315959,1047376,2201205,678926,1060257,639460,1042786,
    1094825,1165089,331547,1062435,296799,31409,315160,1624294,1043443,1043946,
    622491,1139750,1924077,384172,295058,1932983,1442960,640523,331869,1094288,
    622728,1058168,1604257,602133,372674,634731,1042067,111314,333104,1167376,
    111580,1074017,1164885,657146,1058196,384514,1096298,315209,1174804,1932728,
    1163341,2199831,1160133,2231573,1163282,332281,650569,1506712,1095987,307948,
    1477339,1131906,1149796,336973,1092270,717956,1900078,651397,286700,1983209,
    32145,1960806,295079,335955,2195206,1162528,646827,1479605,1076206,374320,
    335759,332586,1904268,1050607,89208,610498,114543,648356,281432,390071,
    1094678,659222,1152186,618223,1092156,1864102,1547278,1075380,1619861,1567934
  ],
  people:[
    436576,2152647,509934,1247297,518437,1722109,511189,450898,456518,474453,
    1211900,472062,1214839,431384,1221573,459010,464740,1714559,435114,451795,
    500170,533980,1706516,1221844,1244151,462274,2162055,1715660,494213,511443,
    468964,2204768,432364,451460,475935,555137,425491,1225044,441882,446088,
    449739,1238519,439576,472843,1206310,563143,2166043,1722526,445285,468075,
    452906,493807,1248943,446446,444904,1268151,463900,445646,469280,1758915,
    443331,445068,442601,521392,1721461,1709501,2165109,450889,2163263,202581,
    1725261,2161236,424209,1214817,430662,1237862,191121,2152500,424921,2156989,
    479110,503515,459777,494225,1286745,444711,1237144,504226,469105,545656,
    426323,489885,432019,421841,263117,2204771,484075,554513,431999,1278462
  ],
}

const targets=TINY_CONTEXT?tinyTargets:regularTargets

async function collect(){
  const {images,annotations}=JSON.parse(await readFile(COCO_INSTANCES,'utf8'))
  const photos=new Map(images.map(i=>[i.id,i]))
  const objects=new Map(annotations.map(a=>[a.id,a]))
  const seen=new Set(),entries=[]
  if(TINY_CONTEXT)for(const id of Object.values(regularTargets).flat())
    seen.add(photos.get(objects.get(id).image_id).file_name)
  for(const [group,ids] of Object.entries(targets))for(const [i,id] of ids.entries()){
    const target=objects.get(id)
    const {width,height,file_name}=photos.get(target.image_id)
    assert.ok(!target.iscrowd&&!seen.has(file_name))
    seen.add(file_name)
    if(i%2!==(TUNE?0:1))continue
    const box=target.bbox.map((n,k)=>n/(k%2?height:width))
    entries.push({group,id:file_name.slice(0,-4),box,polygons:target.segmentation})
  }
  assert.equal(entries.length,TINY_CONTEXT?68:200)
  return entries
}

async function install(square){
  const {boxPrompt,scoreSelection}=await import('/tests/mask-quality.js')
  const {autoMaskCanvas}=await import('/lib/subject.js')
  window.measure=async entry=>{
    const photo=await createImageBitmap(await (await fetch('/photo/'+entry.id+'.jpg')).blob())
    const {width:w,height:h}=photo
    try{
      const ctx=new OffscreenCanvas(w,h).getContext('2d')
      for(const polygon of entry.polygons){
        ctx.beginPath()
        for(let i=0;i<polygon.length;i+=2)ctx.lineTo(polygon[i],polygon[i+1])
        ctx.fill()
      }
      const pixels=ctx.getImageData(0,0,w,h).data
      const truth=Uint8Array.from({length:w*h},(_,i)=>pixels[4*i+3]>127)
      const box=boxPrompt(entry)
      let mask
      const start=performance.now()
      try{
        mask=await autoMaskCanvas(photo,'subject',{box,square},null,null,false)
      }catch(error){
        if(!/No clear selection|Click closer/.test(error.message))throw error
      }
      const ms=performance.now()-start
      const rgba=mask?.getContext('2d').getImageData(0,0,w,h).data
      return {ms,...scoreSelection(truth,rgba,w,h)}
    }finally{photo.close()}
  }
}

function report(rows){
  const sum=key=>rows.reduce((sum,r)=>sum+r[key],0)
  const times=rows.map(r=>r.ms).sort((a,b)=>a-b)
  return {count:rows.length,iou:100*sum('iou')/rows.length,edge:100*(1-sum('errors')/sum('edge')),
    below20:rows.filter(r=>r.iou<.2).length,medianMs:Math.round(times[rows.length/2]),
    p95Ms:Math.round(times[Math.ceil(.95*rows.length)-1])}
}

if(TINY_CONTEXT)assert.ok(['default','square'].includes(TINY_CONTEXT),'Unknown TINY_CONTEXT')

const entries=await collect()
for(const engine of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=engine==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage(),rows=[]
    await page.route('**/photo/*',route=>{
      const file=route.request().url().split('/').at(-1)
      return /^\d{12}\.jpg$/.test(file)?route.fulfill({path:join(COCO_PHOTOS,file)}):route.abort()
    })
    await page.goto(origin+'/tests/mask-corpus.html')
    await page.evaluate(install,TINY_CONTEXT==='square')
    for(const entry of entries){
      const {group,id}=entry
      const row={group,id,...await page.evaluate(e=>window.measure(e),entry)}
      if(VERBOSE)console.log(JSON.stringify(row))
      rows.push(row)
    }
    if(TINY_CONTEXT)console.log('Tiny',TINY_CONTEXT,report(rows.filter(r=>r.group!=='control')))
    console.log(engine,browser.version(),TUNE?'tuning':'evaluation',report(rows))
    for(const group of Object.keys(targets))console.log(group,report(rows.filter(r=>r.group===group)))
  }finally{await browser.close()}
}
