import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {workerSource} from './scripts/offline.mjs'

const built = process.argv.includes('--dist')
const root = fileURLToPath(new URL(built?'./dist/':'.',import.meta.url))
const docs = resolve(root,'docs')+sep
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.wasm':'application/wasm',
  '.webmanifest':'application/manifest+json','.tflite':'application/octet-stream'}
if(built) Object.assign(types,{'.txt':'text/plain; charset=utf-8','.xml':'application/xml'})
const port = Number(process.env.PORT || 4173)
createServer(async (req,res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(root,'.'+path+(path.endsWith('/')?'index.html':''))
    const ext = extname(file)
    const type = ext==='.md'&&file.startsWith(docs)?'text/plain; charset=utf-8':types[ext]
    if (!type || !file.startsWith(root) || file.includes(sep+'.')) throw new Error()
    const data = !built&&path==='/sw.js'?await workerSource(root):await readFile(file)
    res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-cache'})
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(port, '127.0.0.1', () => console.log('Svelo  http://127.0.0.1:' + port))
