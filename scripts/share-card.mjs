// Optional local capture. Vercel serves the committed JPEG without Playwright.
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage({viewport:{width:1200,height:630}})
  await page.goto(new URL('../site/share-card.html',import.meta.url).href)
  await page.evaluate(()=>document.fonts.ready)
  const path=fileURLToPath(new URL('../assets/social/svelo.jpg',import.meta.url))
  await page.screenshot({type:'jpeg',quality:95,path})
}finally{await browser.close()}
