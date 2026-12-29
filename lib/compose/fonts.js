// Google Fonts Latin variable files. Only these names may resolve to URLs,
// even when a project supplies an arbitrary font family.
export const typefaces=new Map([
  ['Space Grotesk',[300,700]],
  ['Nunito',[200,1000]],
  ['Oswald',[200,700]],
  ['Bodoni Moda',[400,900]],
  ['Fraunces',[100,900]],
  ['Playfair Display',[400,900]],
  ['Caveat',[400,700]],
  ['Dancing Script',[400,700]],
])

const loading=new Map()

export function loadTypeface(name){
  if(!typefaces.has(name))return
  if(!loading.has(name)){
    const slug=name.toLowerCase().replaceAll(' ','')
    const url=new URL('../../assets/fonts/compose/'+slug+'.woff2',import.meta.url)
    const face=new FontFace(name,'url("'+url.href+'")',{weight:typefaces.get(name).join(' ')})
    loading.set(name,face.load().then(()=>{
      document.fonts.add(face)
    }).catch(()=>{
      loading.delete(name)
      throw Error('Could not load '+name+'. Check your connection and try again.')
    }))
  }
  return loading.get(name)
}
