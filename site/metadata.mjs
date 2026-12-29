import {studio,guides,examples,portrait} from './content.mjs'

export const origin='https://svelo.nachoestevo.com'
export const pages=[studio,...guides,examples,portrait]
const image=origin+'/assets/social/svelo.jpg'
const imageAlt='Svelo RAW photo editor with a sunrise on Fitz Roy and the RGB histogram and exposure controls'
const website={'@type':'WebSite','@id':origin+'/#site',name:'Svelo',url:origin+'/',inLanguage:'en'}
const app={
  '@type':'WebApplication','@id':origin+'/#editor',name:'Svelo',alternateName:'Svelo Photo Studio',
  url:origin+'/',description:studio.description,applicationCategory:'MultimediaApplication',
  applicationSubCategory:'Photo editor',operatingSystem:'Any',browserRequirements:'JavaScript, WebGL 2 and WebAssembly',
  isAccessibleForFree:true,license:origin+'/LICENSE.txt',inLanguage:'en',image,screenshot:origin+'/docs/images/studio.jpg',
  featureList:['Local camera RAW development','Point Color and skin adjustments','Local masks and sky replacement',
    'Patch repairs','3D LUT import and export','16-bit PNG and TIFF export','Offline editing',
    'Live Display P3 preview','Linear RAW OpenEXR export','Layered PSD export','Group masks and transforms',
    'Layer compositing and editable text','Smart Text with linked copies and local masks','Object cutouts and transparent PNG export','Painting and adjustment layers'],
  softwareHelp:{'@id':origin+'/guide/#page'}
}

function structured(page) {
  const url=origin+page.path
  const entry={
    '@type':'WebPage','@id':url+'#page',url,name:page.title,description:page.description,
    inLanguage:'en',isPartOf:{'@id':website['@id']},about:{'@id':app['@id']}
  }
  const graph=[website,entry]
  if(page===studio){
    entry.mainEntity={'@id':app['@id']}
    graph.push(app)
  }else{
    const trail=[studio,...(page.answers&&page!==guides[0]?[guides[0]]:[]),page]
    entry.breadcrumb={'@type':'BreadcrumbList',itemListElement:trail.map((part,i)=>({
      '@type':'ListItem',position:i+1,name:part.name,item:origin+part.path
    }))}
    if(page.image)entry.image=origin+'/docs/images/'+page.image+'.jpg'
    if(page.answers)entry.hasPart=page.answers.map(([name,text],i)=>({
      '@type':'Question',name,url:url+'#q'+(i+1),acceptedAnswer:{'@type':'Answer',text}
    }))
  }
  return JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')
}

export function meta(page,preview) {
  const url=origin+page.path
  const tags={
    description:page.description,robots:preview||page.private?'noindex, follow':'index, follow, max-image-preview:large',
    'og:type':'website','og:site_name':'Svelo','og:locale':'en_US','og:url':url,
    'og:title':page.title,'og:description':page.description,'og:image':image,
    'og:image:width':1200,'og:image:height':630,'og:image:type':'image/jpeg','og:image:alt':imageAlt,
    'twitter:card':'summary_large_image','twitter:title':page.title,'twitter:description':page.description,
    'twitter:image':image,'twitter:image:alt':imageAlt
  }
  const quote=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
  return [
    '<title>'+quote(page.title)+'</title>',
    '<link rel="canonical" href="'+url+'">',
    ...Object.entries(tags).map(([key,value])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+quote(value)+'">'),
    '<script type="application/ld+json">'+structured(page)+'</script>'
  ].join('\n  ')
}

export function discovery(preview) {
  const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    +pages.map(page=>'  <url><loc>'+origin+page.path+'</loc></url>').join('\n')+'\n</urlset>\n'
  const robots='User-agent: *\nAllow: /\n'+(preview?'':'\nSitemap: '+origin+'/sitemap.xml\n')
  const start='# Svelo\n\n> '+studio.description+'\n\nSvelo is a browser photo editor. It requires JavaScript, WebGL 2 and WebAssembly. Camera support depends on model and compression. Users keep their own backups.\n'
  const list=pages.map(page=>'- ['+page.name+']('+origin+page.path+'): '+page.description)
  const full=guides.map(page=>[
    '## '+page.heading,origin+page.path,page.intro,
    ...page.answers.map(([q,a,link])=>'### '+q+'\n\n'+a+(link?'\n\n['+link[0]+']('+origin+link[1]+')':''))
  ].join('\n\n')).join('\n\n')
  return {
    'sitemap.xml':sitemap,'robots.txt':robots,
    'llms.txt':start+'\n## Studio and guides\n\n'+list.join('\n')+'\n\n## Reference\n\n- [Complete guide in Markdown]('+origin+'/llms-full.txt)\n',
    'llms-full.txt':start+'\n'+full+'\n'
  }
}
