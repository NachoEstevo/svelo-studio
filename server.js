import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {guideHtml,credits} from './site/guide.mjs'
import {guides} from './site/content.mjs'
import {workerSource} from './scripts/offline.mjs'

const built = process.argv.includes('--dist')
const root = fileURLToPath(new URL(built?'./dist/':'.',import.meta.url))
const pages = [...guides,credits]
const aliases = {'/guide/guide.css':'/site/guide.css','/portrait/':'/tests/portrait.html',
  '/portrait/portrait.js':'/tests/portrait.js','/portrait/detail-crops.js':'/tests/detail-crops.js'}
const docs = resolve(root,'docs')+sep
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.wasm':'application/wasm',
  '.webmanifest':'application/manifest+json','.tflite':'application/octet-stream'}
if(built) Object.assign(types,{'.txt':'text/plain; charset=utf-8','.xml':'application/xml'})
const port = Number(process.env.PORT || 4173)
createServer(async (req,res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const page = !built&&pages.find(page=>page.path===path)
    const local = !built&&aliases[path]||path
    const file = resolve(root,'.'+local+(local.endsWith('/')?'index.html':''))
    const ext = extname(file)
    let type = ext==='.md'&&file.startsWith(docs)?'text/plain; charset=utf-8':types[ext]
    if(path==='/LICENSE.txt')type='text/plain; charset=utf-8'
    if(file.startsWith(resolve(root,'assets')+sep)){
      if(ext==='.zip')type='application/zip'
      if(/\.(md|txt|c|cpp|patch|sh)$|\/(LICENSE|SKY-LICENSE|NOTICE|WASI-NOTICES)$/.test(file))type='text/plain; charset=utf-8'
      if(file.endsWith('.tar.gz'))type='application/gzip'
    }
    if (!type || !file.startsWith(root) || file.includes(sep+'.')) throw new Error()
    const data = page?await guideHtml(page,true):!built&&path==='/sw.js'?await workerSource(root):await readFile(file)
    res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-cache'})
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(port, '127.0.0.1', () => console.log('Svelo  http://127.0.0.1:' + port))
