// Optional automated checks. Each page runs under a new disposable origin
// storage partition. None of the checks need access to a user's files.
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const base='http://127.0.0.1:'+Number(process.env.PORT||4173)+'/tests/'
const args=process.argv.slice(2),stress=args.includes('--stress')
const browsers=args.filter(s=>s!=='--stress')
if(!browsers.length)browsers.push('chrome','webkit')
if(browsers.some(s=>!['chrome','webkit'].includes(s)))throw Error('Expected chrome or webkit and optional --stress.')
const pages=[
  'renderer','display','scene','raw','raw-detail','multiscale','reconstruct','huesat',
  'profile-look','points','cube-space','raster','resize','proof','subject','mask-links',
  'mask-history','mask-space','brush-performance','optics','patch','sky','library',
  'storage','storage-interrupt','storage-luts','storage-scale','shoot','shoot-scale','batch-stream','compose-render',
]
if(stress)pages.push('patch-stress')
const scale=['renderer','resize','storage-scale','storage-luts','shoot-scale','compose-render']

async function check(browser,name) {
  const page=await browser.newPage({viewport:{width:1400,height:920}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  try{
    const suffix=stress&&scale.includes(name)?'?stress':''
    await page.goto(base+name+'.html'+suffix)
    await page.waitForFunction(()=>['pass','fail'].includes(document.body.dataset.result),null,{timeout:120000})
    const result=await page.evaluate(()=>document.body.dataset.result)
    if(result!=='pass'||errors.length)throw Error(errors.join('\n')||'Page failed')
    if(process.env.VERBOSE)console.log(await page.locator('pre').allTextContents())
  }catch(error){
    const log=await page.locator('pre').allTextContents().catch(()=>[])
    console.error(name,error.message,log.join('\n').slice(-1400))
    return false
  }finally{
    await page.close()
  }
  return true
}

for(const name of browsers){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  const failures=[]
  try{
    console.log(name,browser.version())
    for(const page of pages){
      const ok=await check(browser,page)
      console.log(ok?'PASS':'FAIL',page)
      if(!ok)failures.push(page)
    }
  }finally{await browser.close()}
  console.log(name,pages.length-failures.length+'/'+pages.length,'passed',...failures)
  if(failures.length)process.exitCode=1
}
