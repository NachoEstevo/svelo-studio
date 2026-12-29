import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'

const digest=bytes=>createHash('sha256').update(bytes).digest('base64')

// Generate the same cache plan for the local server and the final static build.
// Only public editor resources belong here. A new page or an extra file in
// the deploy directory must never silently enter the offline package.
export async function offlineAssets(root) {
  const files=['index.html','app.js','manifest.webmanifest','engine/color.wasm','LICENSE.txt']
  for(const [dir,allowed] of [
    ['engine',/^[^/]+\.js$/],
    ['lib',/\.js$/],
    ['render',/\.js$/],
    ['ui',/\.(js|css)$/],
    ['assets',/^(?:(?:fonts|photos|profiles|proof|pwa|raw|skies|subject)\/.+\.(?:js|wasm|woff2|tflite|jpg|png)|seta\.png|svelo\.svg)$/],
    ['docs/examples',/\.(html|js|css)$/]
  ]) {
    for(const file of await readdir(join(root,dir),{recursive:true})) {
      const path=file.replaceAll('\\','/')
      if(!path.includes('..')&&!/(^|\/)\./.test(path)&&allowed.test(path))files.push(dir+'/'+path)
    }
  }
  const assets={}
  for(const file of files.sort()){
    const data=await readFile(join(root,file))
    const url='/'+file.replace(/(^|\/)index\.html$/,'$1')
    assets[url]=[digest(data),data.length]
  }
  return assets
}

export async function workerSource(root) {
  const source=await readFile(new URL('../sw.js',import.meta.url),'utf8')
  const plan=JSON.stringify(await offlineAssets(root))
  const version=digest(source+plan)
  return `const version="${version}",assets=${plan}\n`+source
}
