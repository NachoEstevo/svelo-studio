// Run against a local app server with PORT and PLAYWRIGHT as needed.
import {createRequire} from 'node:module'
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'playwright')

async function check(){
  const {removalDraft}=await import('/lib/compose/removal.js')
  const {createMask,combineMask,brush,shapeMask}=await import('/lib/compose/selection.js')
  const d=removalDraft()
  const verify=(ok,msg)=>{if(!ok)throw Error(msg)}
  const alpha=(mask,x=12)=>mask.getContext('2d').getImageData(x,12,1,1).data[3]
  const base=()=>createMask(64,48)
  const copy=canvas=>combineMask(null,canvas)
  const point={x:12.5/64,y:12.5/48}
  const signal=new AbortController().signal
  const undo=()=>d.step('undo',signal)
  const redo=()=>d.step('redo',signal)
  const paint=(erase,cancel=false)=>{
    const mask=copy(d.mask),guard=d.protection?copy(d.protection):base()
    brush(mask,point,point,{radius:4,hardness:1,erase})
    brush(guard,point,point,{radius:4,hardness:1,erase:!erase})
    if(cancel){mask.width=guard.width=0;return}
    d.mark(mask,null,guard)
  }
  d.mark(createMask(64,48,true),{box:[0,0,.5,.5]})
  verify(!d.protection&&await d.encodeProtection()===null,'Fresh selection has protection')
  paint(true,true)
  verify(alpha(d.mask)===255&&!d.protection,'Canceled stroke modified selection')
  paint(true)
  const saved=[d.encode(),d.encodeProtection()]
  paint(false)
  verify(alpha(d.mask)===255&&alpha(d.protection)===0,'Add did not release the stroke')
  const [mask,guard]=await Promise.all(saved)
  for(const [blob,value] of [[mask,0],[guard,255]]){
    const bitmap=await createImageBitmap(blob)
    verify(alpha(copy(bitmap))===value,'Pending snapshot changed')
    bitmap.close()
  }
  await undo()
  verify(alpha(d.mask)===0&&alpha(d.protection)===255,'Undo did not restore the erased region')
  await undo()
  verify(d.prompt?.box&&!d.protection,'Initial prompt or empty protection not restored')
  await redo()
  const cancel=new AbortController()
  const pending=d.step('redo',cancel.signal)
  cancel.abort()
  await pending.then(()=>{throw Error('Expected cancellation')},e=>verify(e.name==='AbortError','Wrong error'))
  verify(d.canRedo&&alpha(d.protection)===255,'Canceled step partially committed')
  const lasso=shapeMask(64,48,'lasso',[{x:0,y:0},{x:1,y:0},{x:0,y:1}])
  d.mark(combineMask(d.mask,lasso,'add'),null,combineMask(d.protection,lasso,'subtract'))
  verify(!d.canRedo&&alpha(d.protection)===0&&alpha(d.mask)===255,'Lasso did not replace redo branch')
  let invalid=false
  try{d.mark(base(),null,createMask(16,12))}catch{invalid=true}
  verify(invalid&&alpha(d.mask)===255&&d.protection,'Bad dimensions changed the draft')
  d.mark(null)
  verify(!d.protection&&!d.mask,'Clear left a mask')
  await undo()
  verify(d.protection&&d.mask,'Undo clear failed')
  const stale=undo()
  d.mark(base())
  await stale
  verify(!d.protection&&alpha(d.mask)===0,'Pending undo replaced a new mark')
  // A failed initial PNG can be retried as long as the canvas is active.
  function failOnce(canvas){
    const encode=canvas.toBlob.bind(canvas)
    let calls=0
    canvas.toBlob=(callback,type)=>{
      if(++calls===1)return callback(null)
      encode(callback,type)
    }
    return ()=>calls
  }
  const retryMask=base(),retryGuard=createMask(64,48,true)
  const countMask=failOnce(retryMask),countGuard=failOnce(retryGuard)
  d.mark(retryMask,null,retryGuard)
  const [first,second]=await Promise.all([d.encodeProtection(),d.encodeProtection()])
  verify(first===second&&await d.encode()&&await d.encode(),'Valid retried PNG not retained')
  verify(countMask()===2&&countGuard()===2,'Repeated retry after success')
  d.mark(base())
  verify(!await undo()&&alpha(d.protection)===255,'Successful retry unavailable on undo')
  const failed=base()
  failOnce(failed)
  d.mark(base(),null,failed)
  d.mark(createMask(64,48,true))
  const abort=new AbortController()
  const skip=d.step('undo',abort.signal)
  abort.abort()
  await skip.then(()=>{throw Error('Skip should abort')},e=>verify(e.name==='AbortError','Bad abort'))
  verify(alpha(d.mask)===255&&!d.protection,'Failed step partially applied on abort')
  verify(await undo()&&alpha(d.mask)===0&&alpha(d.protection)===255,'Lost valid pair before failed guard')
  verify(!await redo()&&alpha(d.mask)===255&&!d.protection,'Redo revisited broken step')
  const badMask=base()
  failOnce(badMask)
  d.mark(badMask,null,base())
  await undo()
  verify(await redo()&&!d.canRedo&&!d.protection&&alpha(d.mask)===255,'Broken last redo blocked history')
  const closing=undo()
  d.dispose()
  await closing
  verify(!d.mask&&!d.protection&&!d.canUndo&&!d.canRedo,'Disposed masks reappeared')

  // Hold the encoder while three 8 MiB pairs arrive. One complete undo
  // must survive the budget, and an evicted pair must never start encoding.
  const large=removalDraft(),big=()=>createMask(1024,1024)
  const slow=big(),start=slow.toBlob.bind(slow)
  let resume,evicted=false
  slow.toBlob=(...args)=>{resume=()=>start(...args)}
  large.mark(slow,{id:1},big())
  const discarded=big()
  discarded.toBlob=cb=>{evicted=true;cb(null)}
  large.mark(discarded,{id:2},big())
  large.mark(big(),{id:3},big())
  large.mark(big(),{id:4},big())
  verify(!evicted&&discarded.width===0,'Queued frame retained after eviction')
  resume()
  await large.step('undo',signal)
  verify(!evicted&&large.prompt.id===3&&large.protection.width===1024,'Lost required large undo')
  await large.step('redo',signal)
  verify(large.prompt.id===4&&large.mask.width===1024,'Lost large redo')
  large.dispose()
}
for(const name of ['chrome','webkit']){
  const browser=name==='chrome'?await chromium.launch({channel:'chrome'}):await webkit.launch()
  try{
    const page=await browser.newPage()
    const origin='http://127.0.0.1:'+Number(process.env.PORT||4173)
    await page.route(origin+'/draft',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
    await page.goto(origin+'/draft')
    await page.evaluate(check)
    console.log(name,'Remove protection history passed')
  }finally{await browser.close()}
}
