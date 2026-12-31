// Run against the public deployment only after the current commit is Ready.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {origin,pages} from '../site/metadata.mjs'
import {credits} from '../site/guide.mjs'
import {typefaces} from '../lib/compose/fonts.js'

const alias='https://svelo-studio.vercel.app'
const html=[...pages,credits].map(page=>page.path)
const fonts=[...typefaces.keys()].flatMap(name=>{
  const base='/assets/fonts/compose/'+name.toLowerCase().replaceAll(' ','')
  return [base+'.woff2',base+'-OFL.txt']
})
const paths=[...html,'/robots.txt','/sitemap.xml','/llms.txt','/llms-full.txt','/manifest.webmanifest','/LICENSE.txt',
  '/sw.js','/assets/social/svelo.jpg','/assets/subject/NOTICE','/engine/color.wasm','/assets/pwa/svelo-512.png',
  ...fonts,'/assets/fonts/compose/sources.md','/lib/compose/fonts.js',
  '/assets/subject/reconstruct.tflite','/engine/reconstruct.js','/engine/match.js','/render/compose/generate.js','/lib/compose/guided-fill.js','/lib/compose/structure.js','/lib/compose/scene.js',
  '/lib/color-match.js','/ui/color-match.css','/ui/color-match.js','/lib/landscape.js','/ui/detail.js',
  '/render/raw-noise-network.js','/render/raw-detail.js','/ui/panel.css',
  '/lib/compose/remove-limit.js','/lib/compose/remove-subject.js','/lib/compose/auto-fill.js',
  '/ui/project.js','/ui/styles.js','/lib/film-looks.js','/assets/looks/Film-and-Street.zip',
  '/ui/welcome.js','/ui/library.js','/ui/library.css','/ui/library-status.js','/lib/albums.js',
  '/ui/folders.js','/lib/folders.js','/lib/folder-output.js','/lib/project-batch.js',
  '/render/index.js','/ui/points.js','/ui/subject.js',
  '/ui/controls.css','/ui/studio.css','/ui/compose/index.js','/docs/images/compose.jpg',
  '/ui/wheel.js','/ui/controls.js','/ui/brush.js','/ui/optics.js','/ui/icons.js','/lib/settings.js',
  '/ui/compose/brush-cursor.js','/ui/compose/shell.js','/ui/compose/inputs.js','/ui/compose/gestures.js','/ui/compose/layers.js',
  '/ui/view.js','/ui/import.js','/ui/workspace.css','/ui/compose/output.js','/ui/compose/paint.js','/ui/compose/panel.css',
  '/app.js','/ui/compose-open.js','/ui/compose/commands.js','/ui/compose/board.js','/ui/compose/studio.css',
  '/ui/compose/linear-preview.js','/ui/compose/groups.js','/ui/compose/linked.js','/ui/palette.js',
  '/render/compose/deep-worker.js','/render/compose/deep-color.js','/render/compose/heal-worker.js',
  '/ui/compose/context.js','/ui/compose/context.css','/lib/compose/smart-text.js','/ui/compose/masks.js',
  '/render/compose/content.js','/render/compose/layers.js','/ui/compose/inspector.js',
  '/ui/compose/group-drag.js','/ui/compose/media.js','/ui/display.js',
  '/render/raw-preview-worker.js','/render/linear-raw.js','/lib/exr.js','/ui/dialogs.js','/engine/index.js',
  '/lib/compose/original.js','/ui/compose/progressive.js','/render/png-worker.js','/render/png-background.js',
  '/render/compose/group-mask.js','/render/compose/preview-space.js','/render/compose/effects.js',
  '/render/compose/psd.js','/render/compose/psd-writer.js','/ui/compose/psd.js',
  '/lib/compose/heal.js','/lib/compose/storage.js','/lib/wire-snap.js','/lib/wire-guide.js',
  '/ui/patch.js','/ui/panel.js','/ui/shell.js','/ui/develop-search.js','/ui/optics.css','/ui/mobile.css','/ui/overlay.css','/ui/points.css',
  '/lib/compose/outline-stroke.js','/ui/compose/remove-brush.js','/render/optics.js',
  '/lib/patch.js','/lib/preview.js','/lib/project.js',
  '/ui/wire-review.js','/lib/find-wires.js','/lib/wire-tracks.js','/lib/wire-worker.js',
  '/ui/compose/retouch.js','/ui/compose/search.js','/lib/compose/retouch.js','/lib/compose/repair.js',
  '/lib/compose/groups.js','/lib/compose/document-layer.js','/lib/compose/linked.js','/lib/wire-signal.js',
  '/render/compose/retouch.js','/render/compose/retouch-worker.js','/render/patch.js','/render/pipeline.js',
  '/ui/compose/remove.js','/lib/compose/removal.js','/lib/compose/texture-fill.js',
  '/render/compose/heal-patch.js','/render/compose/remove-mask.js','/lib/subject.js',
  '/lib/subject-box.js','/lib/selection-model.js','/lib/subject-worker.js','/lib/subject-refine.js','/lib/compose/document.js']

assert.equal(new Set(paths).size,paths.length,'Duplicate production route')

function request(url,method='HEAD') {
  return fetch(url,{method,redirect:'manual',signal:AbortSignal.timeout(20000)})
}

async function redirect(url,destination) {
  const result=await request(url)
  assert.equal(result.status,308,url)
  assert.equal(new URL(result.headers.get('location'),url).href,destination)
}

for(const path of [...html,'/?example=patch','/?example=compose','/?example=type','/?example=cutout','/?example=remove','/llms.txt']){
  await redirect(alias+path,origin+path)
  if(path!=='/'&&path.endsWith('/'))await redirect(origin+path.slice(0,-1),origin+path)
}
for(const path of paths){
  const response=await request(origin+path,'GET')
  assert.equal(response.status,200,path)
  if(path!==credits.path)assert.doesNotMatch(response.headers.get('x-robots-tag')||'',/noindex/i)
  if(path.endsWith('.wasm'))assert.match(response.headers.get('content-type'),/^application\/wasm/)
  if(path==='/LICENSE.txt')assert.match(response.headers.get('content-type'),/^text\/plain/)
  const file=new URL('../dist'+path+(path.endsWith('/')?'index.html':''),import.meta.url)
  const bytes=Buffer.from(await response.arrayBuffer())
  assert.ok(bytes.equals(await readFile(file)),path+' differs from the local build')
}
for(const path of ['/tests/portrait.html','/server.js','/package.json','/scripts/build-site.mjs','/missing.wasm']){
  assert.equal((await request(origin+path)).status,404,path)
}
console.log('PASS production redirects, missing resources and '+paths.length+' public files')
