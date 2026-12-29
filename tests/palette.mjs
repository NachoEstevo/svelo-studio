// Run against the source server with the external Playwright installation.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {chromium,webkit}=require(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+Number(process.env.PORT||4173)

async function exercise(page){
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const press=key=>page.keyboard.press(key)
  const query=page.getByRole('combobox',{name:'Find tools and actions'})
  const active=page.locator('#tool-results [aria-selected=true]')
  const search=async(text,mod='Control')=>{
    await press(mod+'+k')
    await query.fill(text)
  }
  const choose=async text=>{
    await search(text)
    await press('Enter')
  }
  const chooser=async(text,id)=>{
    const [file]=await Promise.all([page.waitForEvent('filechooser'),choose(text)])
    assert.equal(await file.element().getAttribute('id'),id)
  }
  await page.goto(origin+'?sample=1')
  await page.locator('#hist').waitFor()
  await page.focus('#edit')
  await search('','Meta')
  await press('ArrowUp')
  assert.equal((await active.textContent()).trim(),'Keyboard shortcuts?')
  await press('ArrowDown')
  assert.equal(await query.getAttribute('aria-activedescendant'),'tool-result-0')
  await query.fill('no_such_action')
  await press('Enter')
  assert.ok(await page.isVisible('#tool-empty'))
  await press('Escape')
  await page.waitForSelector('#edit:focus')
  await choose('crop')
  await page.waitForSelector('#crop-aspect')
  await choose('reduction noise')
  await page.waitForSelector('.denoise input[type=range]:focus')
  await press('ArrowRight')
  assert.ok(await page.isEnabled('#undo'))
  await choose('sky')
  await page.waitForSelector('#new-sky:focus')
  assert.equal(await page.locator('#mask-list > *').count(),0)
  await choose('borrar cable')
  await page.waitForSelector('#patch-tool[aria-pressed=true]')
  await search('remove object')
  assert.equal((await active.textContent()).trim(),'Remove in Compose')
  await press('Escape')
  await choose('patch')
  await page.waitForSelector('#patch-tool[aria-pressed=true]')
  await choose('export')
  await page.waitForSelector('#export-form')
  await press('Escape')
  await choose('keyboard')
  await page.waitForSelector('#dialog[open] .values')
  await press('Control+k')
  assert.equal(await query.count(),0)
  await press('Escape')
  await chooser('import','files')
  await choose('compose')
  await page.waitForSelector('#cp-board:focus')
  await choose('borrar')
  await page.waitForSelector('[data-cmd=erase].active')
  await choose('erase object')
  await page.waitForSelector('[data-cmd=subject].active')
  await search('lasso')
  await active.click()
  await page.waitForSelector('[data-cmd=shape].active')
  await chooser('open composition','cp-archive')
  await page.setViewportSize({width:390,height:700})
  await search('add text')
  assert.ok(await page.locator('.palette').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await press('Enter')
  await page.waitForSelector('#cp-text:focus')
  await press('Control+k')
  assert.equal(await query.count(),0)
  assert.deepEqual(errors,[])
}

for(const name of process.argv.length>2?process.argv.slice(2):['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(8000)
    await exercise(page)
    console.log(name,'tool search passed')
  }finally{await browser.close()}
}
