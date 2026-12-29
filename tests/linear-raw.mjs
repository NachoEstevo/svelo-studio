// Optional real RAW file. With no path this exercises the generated wide DNG.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename,join} from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {dngFixture} from './raw-fixture.js'

const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')
const origin=process.env.SVELO_ORIGIN||'http://127.0.0.1:'+(process.env.PORT||4173)
const raw=process.argv[2],name=raw?basename(raw):'Linear.dng'
const folder=await mkdtemp(join(tmpdir(),'svelo-exr-'))
try{
  for(const engine of [chromium,webkit]){
    const browser=engine===chromium?await engine.launch({channel:'chrome'}):await engine.launch()
    try{
      const page=await browser.newPage()
      page.setDefaultTimeout(90000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.goto(origin+'?sample=1')
      await page.waitForFunction(()=>document.querySelector('#filename')?.textContent&&document.querySelector('#busy')?.hidden)
      await page.click('#export')
      assert.equal(await page.locator('#format [value=exr]').count(),0)
      await page.keyboard.press('Escape')
      await page.setInputFiles('#files',raw||{name,mimeType:'image/x-adobe-dng',buffer:Buffer.from(dngFixture(1,true))})
      await page.waitForFunction(name=>document.querySelector('#filename').textContent===name&&document.querySelector('#busy').hidden,name)
      await page.locator('input[type=range][aria-label=Exposure]').first().evaluate(el=>{
        el.value='2'
        for(const name of ['input','change'])el.dispatchEvent(new Event(name,{bubbles:true}))
      })
      await page.click('#export')
      await page.selectOption('#edge','-1')
      await page.fill('#custom','')
      await page.selectOption('#format','exr')
      await page.selectOption('#output-space','display-p3')
      assert.ok(await page.isVisible('#exr-note'))
      for(const id of ['quality-box','custom-box','size-box','density'])assert.ok(!await page.isVisible('#'+id))
      await page.selectOption('#format','jpeg')
      assert.ok(await page.isVisible('#quality-box')&&await page.isVisible('#custom-box'))
      await page.selectOption('#format','exr')
      const [width,height]=(await page.textContent('#output-size')).match(/\d+/g).map(Number)
      const t=Date.now()
      const [file]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
      const path=join(folder,engine.name()+'.exr')
      assert.match(file.suggestedFilename(),/\.exr$/i)
      await file.saveAs(path)
      const ms=Date.now()-t
      const bytes=(await stat(path)).size
      assert.equal(bytes,404+height*(16+12*width))
      // Avoid rescaling in ffmpeg. Some scaling paths clamp float pixels.
      if(!spawnSync('ffmpeg',['-version']).error){
        const check=spawn('ffmpeg',['-v','error','-i',path,'-frames:v','1',
          '-pix_fmt','gbrpf32le','-f','rawvideo','-'])
        const exit=new Promise(resolve=>check.on('exit',resolve))
        check.stderr.pipe(process.stderr)
        let min=Infinity,max=-Infinity,n=0,rest=Buffer.alloc(0)
        for await(const chunk of check.stdout){
          const data=rest.length?Buffer.concat([rest,chunk]):chunk
          const end=data.length-data.length%4
          for(let j=0;j<end;j+=4){
            const sample=data.readFloatLE(j)
            min=Math.min(min,sample)
            max=Math.max(max,sample)
          }
          n+=end
          rest=data.subarray(end)
        }
        assert.equal(await exit,0)
        assert.equal(n,width*height*12)
        console.log(engine.name(),{width,height,bytes,ms,min,max})
        assert.ok(Number.isFinite(min)&&Number.isFinite(max)&&max>1)
      }else console.log(engine.name(),{width,height,bytes,ms},'ffmpeg unavailable')
      assert.deepEqual(errors,[])
    }finally{await browser.close()}
  }
}finally{await rm(folder,{force:true,recursive:true})}
