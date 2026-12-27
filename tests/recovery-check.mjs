// Retrieve only the requested public originals into a local scratch folder.
// Verify the archive before extracting the six named CR2s. See the source log
// and licenses in docs/recovery-check/README.md.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {archive,crops,files} from '../docs/recovery-check/inputs.js'

const [folder,set]=process.argv.slice(2)
if(!folder||!['cc0','brackets','main','all'].includes(set)){
  throw Error('Usage: node tests/recovery-check.mjs <scratch directory> <cc0|brackets|main|all>')
}
mkdirSync(folder,{recursive:true})
const temp=mkdtempSync(join(folder,'.svelo-'))
const main=new Set(crops.filter(c=>!c.validation).flatMap(c=>[c.file,c.reference]))

async function verify(path,sha){
  const hash=createHash('sha256')
  for await(const data of createReadStream(path))hash.update(data)
  if(hash.digest('hex')!==sha)throw Error('Unexpected file digest for '+path)
}

async function download({url,sha256},path){
  execFileSync('curl',['--fail','--location','--silent','--show-error','--retry','2',
    '--max-time','300','--output',path,url],{stdio:'inherit'})
  await verify(path,sha256)
}

try{
  const zip=join(temp,'brackets.zip')
  for(const [name,file] of Object.entries(files)){
    if(set==='cc0'&&!file.url?.startsWith('https://raw.pixls.us/'))continue
    if(set==='brackets'&&file.url)continue
    if(set==='main'&&!main.has(name))continue
    const output=join(folder,name)
    if(existsSync(output))await verify(output,file.sha256)
    else{
      const local=join(temp,name)
      if(file.url)await download(file,local)
      else{
        if(!existsSync(zip))await download(archive,zip)
        const bytes=execFileSync('unzip',['-p',zip,'HDRTest_Raw/'+name],{maxBuffer:40*1024*1024})
        writeFileSync(local,bytes)
        await verify(local,file.sha256)
      }
      renameSync(local,output)
    }
    console.log('Verified',name)
  }
}finally{
  rmSync(temp,{recursive:true,force:true})
}
