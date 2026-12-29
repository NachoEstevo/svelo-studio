// Display-referred grades. The same recipes work after RAW development
// and on rendered photos, and can be baked directly into a 33³ LUT.
// Tone values are output levels for the seven input stops below.
const levels=[0,32,72,128,184,224,255]
export const filmLooks=[
  {
    name:'Rice Paper',description:'Soft blush, luminous skin and quiet greens',
    tone:[16,41,84,147,198,230,249],
    grading:[[213,8,0],[16,8,0],[39,9,0]],
    hsl:[[7,-10,8],[-4,-9,17],[-22,-30,12],[-26,-40,16],[7,-28,6],[-8,-19,9],[0,-21,0],[8,-19,7]],
  },
  {
    name:'Marigold',description:'Honey light, olive foliage and deep blue skies',
    tone:[10,29,68,137,201,234,249],
    grading:[[173,10,0],[36,10,0],[46,15,0]],
    hsl:[[10,8,0],[2,3,6],[-21,0,7],[-42,-18,-12],[-9,-14,-6],[-14,-16,-15],[0,-24,0],[14,-18,0]],
  },
  {
    name:'Sea Glass',description:'Milky cyan shadows and faded coastal blues',
    tone:[22,46,82,137,192,223,244],
    grading:[[185,21,0],[164,6,0],[51,10,0]],
    hsl:[[4,3,5],[-3,1,9],[-12,-28,0],[28,-36,-8],[4,-16,8],[-39,-26,13],[-23,-34,6],[0,-25,0]],
  },
  {
    name:'Brick Lane',description:'Burnished reds against muted slate and stone',
    tone:[10,24,56,119,189,227,247],
    grading:[[215,12,0],[12,6,0],[37,10,0]],
    hsl:[[5,16,-6],[-9,-5,5],[-32,-43,-4],[-16,-70,-12],[10,-54,-8],[-10,-49,-14],[0,-61,0],[19,-40,0]],
  },
  {
    name:'Last Train',description:'Petrol shadows, electric blues and neon signs',
    tone:[17,28,59,113,184,232,250],
    grading:[[201,23,0],[217,10,0],[342,12,0]],
    hsl:[[-12,15,7],[-8,2,8],[-31,-10,2],[40,-30,-12],[14,17,11],[-24,8,6],[18,4,2],[14,16,6]],
  },
  {
    name:'Newsprint',description:'Dense monochrome with a warm paper white',
    tone:[5,18,55,132,209,239,250],
    grading:[[230,4,0],[32,2,0],[45,6,0]],
    hsl:[[0,-100,12],[0,-100,23],[0,-100,11],[0,-100,-16],[0,-100,-19],[0,-100,-36],[0,-100,-18],[0,-100,5]],
  },
]

export function filmGrade(look,amount=100) {
  const scale=n=>Math.round(n*amount/100)
  const tone=levels.map((x,i)=>[x/255,(x+(look.tone[i]-x)*amount/100)/255])
  return {
    curves:[tone,[[0,0],[1,1]],[[0,0],[1,1]],[[0,0],[1,1]]],
    grading:look.grading.map(([h,s,l])=>[h,scale(s),scale(l)]),
    hsl:look.hsl.map(band=>band.map(scale)),
    balance:0,lutId:'',lutAmount:100,
  }
}

// Recover intensity from the black point, then verify every control.
// Manual edits must never be mistaken for a preset when reopening the panel.
export function currentFilm(settings) {
  for(const look of filmLooks){
    const amount=Math.round(settings.curves[0][0][1]*25500/look.tone[0])
    if(amount<0||amount>100)continue
    const grade=filmGrade(look,amount)
    if(Object.keys(grade).every(k=>JSON.stringify(grade[k])===JSON.stringify(settings[k])))return {look,amount}
  }
}
