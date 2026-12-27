import {readFile} from 'node:fs/promises'
import {guides,examples,portrait} from './content.mjs'
import {meta} from './metadata.mjs'

export const credits={path:'/credits/',name:'Credits',heading:'Credits and licenses',private:true,
  title:'Credits and licenses | Svelo',description:'Photographers, fonts, software, profiles and selection models used by Svelo.'}
const link=([label,href])=>`<a class="try" href="${href}">${label}<span aria-hidden="true"> ↗</span></a>`
function article(page) {
  return `<section class="intro">
    <div><p class="label">Studio guide &nbsp; / &nbsp; 0${guides.indexOf(page)+1}</p>
      <h1>${page.heading}</h1><p>${page.intro}</p>${link(page.demo)}</div>
    <figure><img src="/docs/images/${page.image}.jpg" alt="${page.alt}" fetchpriority="high">
      <figcaption>${page.caption}</figcaption></figure>
  </section>
  <div class="topics">
    <nav aria-label="Guide chapters">${guides.map(g=>`<a href="${g.path}" ${g===page?'aria-current="page"':''}>${g.name}</a>`).join('')}</nav>
    <article>${page.answers.map(([q,a,demo],i)=>`<section id="q${i+1}">
      <h2>${q}</h2><p>${a}</p>${demo?link(demo):''}</section>`).join('\n')}
    </article>
  </div>`
}

export async function guideHtml(page,preview) {
  const body=page===credits?'<article class="credits"><h1>'+page.heading+'</h1>'
    +await readFile(new URL('credits.html',import.meta.url),'utf8')+'</article>':article(page)
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${meta(page,preview)}
  <meta name="theme-color" content="#111214">
  <link rel="icon" href="/assets/svelo.svg">
  <link rel="apple-touch-icon" href="/assets/pwa/apple-touch-icon.png">
  <link rel="preload" href="/assets/fonts/dmsans.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/guide/guide.css">
</head>
<body>
  <header><a href="/" class="logo"><img src="/assets/seta.png" width="36" height="36" alt="">Svelo</a>
    <a class="chapter" href="/guide/">Studio guide</a><a class="editor" href="/">Open editor ↗</a></header>
  <main>${body}</main>
  <footer>${[guides[0],examples,portrait,credits].map(p=>`<a href="${p.path}">${p===guides[0]?'Studio guide':p.name}</a>`).join('')}</footer>
</body>
</html>\n`
}
