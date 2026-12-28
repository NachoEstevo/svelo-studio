import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const args=process.argv.slice(2)
const tests=args.filter(k=>!k.startsWith('--'))
const query=args.filter(k=>k.startsWith('--')).map(k=>k.slice(2)).join('&')
if(!tests.length)tests.push('chrome','webkit')
const origin='http://127.0.0.1:'+(process.env.PORT||4173)
for(const engine of tests){
  const browser=await (engine==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch())
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto(origin+'/tests/compose-render.html?'+query)
    await page.waitForFunction(()=>document.body.dataset.result,null,{timeout:args.includes('--limits')?240000:90000})
    const messages=await page.locator('pre').innerText()
    const passed=await page.evaluate(()=>document.body.dataset.result==='pass')
    console.log(engine,browser.version(),messages.split('PASS ').length-1,'checks')
    console.log(messages.split('\n').filter(m=>!m.startsWith('PASS ')).join('\n'))
    if(!passed||errors.length){
      console.error(errors)
      process.exitCode=1
    }
  }finally{await browser.close()}
}
