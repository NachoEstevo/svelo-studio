// Run with PLAYWRIGHT and PORT. Each new page has a fresh browser context.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
const fixture=fileURLToPath(new URL('../assets/photos/1-small.jpg',import.meta.url))
const exposure=page=>page.getByLabel('Exposure value',{exact:true})

async function openFile(page,file){
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#open-photos')])
  await picker.setFiles(file)
}

async function saveProject(page,button){
  const [download]=await Promise.all([page.waitForEvent('download'),page.click(button)])
  return {name:download.suggestedFilename(),mimeType:'application/octet-stream',
    buffer:await readFile(await download.path())}
}

async function exercise(browser){
  const errors=[],samples=[]
  async function fresh(){
    const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:900}})
    page.setDefaultTimeout(12000)
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',request=>{
      if(/^\/assets\/photos\/.+\.jpg$/.test(new URL(request.url()).pathname))samples.push(request.url())
    })
    await page.goto(origin)
    await page.locator('#open-photos').waitFor()
    return page
  }

  const author=await fresh()
  await openFile(author,fixture)
  await exposure(author).fill('0.53')
  await exposure(author).press('Enter')
  await author.click('#file-menu')
  await author.click('#project')
  const project=await saveProject(author,'#project-save')
  assert.equal(project.name,'1-small.svelo')
  await author.click('#compose-open')
  await author.click('[data-cmd="text"]')
  await author.fill('#cp-text','Travel notes')
  await author.press('#cp-text','Escape')
  await author.click('[data-cmd="file"]')
  const composition=await saveProject(author,'#cp-save-project')
  assert.equal(composition.name,'1-small.svelo-compose')
  await author.close()

  const page=await fresh()
  await openFile(page,{...project,buffer:Buffer.from('invalid Svelo project')})
  await page.locator('#project-error').waitFor()
  assert.ok((await page.locator('#project-error').innerText()).trim())
  await page.click('#close')

  await openFile(page,project)
  await page.locator('#project-restore').waitFor()
  await page.click('#close')
  await page.locator('#dialog').waitFor({state:'hidden'})
  await page.reload()
  await page.locator('#open-photos').waitFor()

  await openFile(page,project)
  await page.click('#project-restore')
  await page.locator('#launch').waitFor({state:'detached'})
  assert.equal(await page.locator('#filename').textContent(),'1-small.jpg')
  assert.equal(await exposure(page).inputValue(),'+0.53')
  assert.equal(await page.locator('.thumb').count(),1)
  await page.close()

  const layers=await fresh()
  await openFile(layers,composition)
  const [picker]=await Promise.all([layers.waitForEvent('filechooser'),layers.click('#compose-base')])
  await picker.setFiles(fixture)
  assert.equal(await layers.inputValue('#cp-text'),'Travel notes')
  assert.equal(await layers.locator('.cp-layer').count(),2)
  assert.equal(await layers.locator('.thumb').count(),1)
  await layers.close()
  assert.deepEqual(samples,[])
  assert.deepEqual(errors,[])
  // Old releases persisted the untouched default sample on first visit.
  const legacy=await fresh()
  async function loaded(){
    await legacy.waitForSelector('#hist')
    await legacy.waitForFunction(()=>document.querySelector('#thumb-demo-1[src^=blob]')?.naturalWidth)
  }
  await legacy.click('#explore')
  await loaded()
  await legacy.evaluate(()=>localStorage.removeItem('luma-hide-demos'))
  samples.length=0
  await legacy.reload()
  await legacy.waitForSelector('#open-photos')
  assert.deepEqual(samples,[])
  await legacy.click('#explore')
  await loaded()
  await legacy.reload()
  await loaded()
  assert.equal(await legacy.locator('#filename').textContent(),'Fitz Roy.jpg')
  await legacy.click('#compose-open')
  await legacy.click('[data-cmd="text"]')
  await legacy.fill('#cp-text','Keep my layers')
  await legacy.waitForFunction(()=>document.querySelector('#cp-status')?.textContent==='Saved locally')
  await legacy.evaluate(()=>localStorage.removeItem('luma-hide-demos'))
  await legacy.reload()
  await loaded()
  await legacy.waitForSelector('.thumb.current .has-layers')
  await legacy.close()
  assert.deepEqual(errors,[])
}

for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:name}):await webkit.launch()
  try{
    await exercise(browser)
    console.log('PASS',name,'first-run Develop and Compose projects, invalid file, cancellation and restored edits')
  }finally{await browser.close()}
}
