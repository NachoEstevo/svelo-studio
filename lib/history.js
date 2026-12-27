// Translate only built-in labels from the first studio build, at display time.
const labels = new Map(Object.entries({
  'Luz andina':'Andean light','Luz automática':'Auto light','Pegar ajustes':'Paste settings',
  'Restablecer todos los ajustes':'Reset all edits','Balance de blancos':'White balance',
  Exposición:'Exposure',Contraste:'Contrast',Iluminaciones:'Highlights',Sombras:'Shadows',
  Blancos:'Whites',Negros:'Blacks',Temperatura:'Temperature',Matiz:'Tint',Intensidad:'Vibrance',
  Saturación:'Saturation',Enfoque:'Sharpening','Reducción de ruido':'Noise reduction',Textura:'Texture',
  Claridad:'Clarity','Borrar neblina':'Dehaze',Viñeta:'Vignette',Grano:'Grain',Enderezar:'Straighten',
  Desvanecer:'Feather',Equilibrio:'Balance',Tono:'Hue',Luminancia:'Luminance',
  'Quitar punto de curva':'Remove curve point','Quitar LUT':'Clear LUT','Intensidad de LUT':'LUT intensity',
  'Proporción de recorte':'Crop aspect ratio','Restablecer recorte':'Reset crop','Mover recorte':'Move crop',
  Recortar:'Crop','Crear máscara radial':'Create radial mask','Crear máscara lineal':'Create linear mask',
  'Mostrar máscara':'Show mask','Ocultar máscara':'Hide mask','Eliminar máscara':'Delete mask',
  'Invertir máscara':'Invert mask','Mover máscara':'Move mask','Forma de máscara':'Reshape mask',
  'Girar 90° a la izquierda':'Rotate 90° counterclockwise','Girar 90° a la derecha':'Rotate 90° clockwise',
  'Voltear horizontalmente':'Flip horizontally','Voltear verticalmente':'Flip vertically',
  'Restablecer Luz':'Reset light','Restablecer Color':'Reset color','Restablecer Detalle':'Reset detail',
  'Restablecer Efectos':'Reset effects','Restablecer Gradación de color':'Reset color grading',
  'Restablecer Curva de tonos':'Reset tone curve','Restablecer Mezclador de color':'Reset color mixer',
  'Restablecer Perfiles LUT':'Clear LUT',Curva:'Tone curve',Gradación:'Color grading',
  'Restablecer gradación':'Reset grading',Medios:'Midtones',Luces:'Highlights',
  Rojo:'Red',Naranja:'Orange',Amarillo:'Yellow',Verde:'Green',Aguamarina:'Aqua',Azul:'Blue',Púrpura:'Purple',
}))
const looks = new Map(Object.entries({
  'Cine ámbar':'Amber film',Portra:'Soft portrait',Alpino:'Alpine',Medianoche:'Midnight',
  Plata:'Silver',Desierto:'Desert',Mate:'Matte',
}))

export function historyLabel(label, saved = []) {
  if (label.startsWith('Estilo · ')) {
    const name = label.slice('Estilo · '.length)
    return 'Preset · ' + (saved.some(([title]) => title === name) ? name : looks.get(name) ?? name)
  }
  const [group, range] = label.split(' · ')
  if (!labels.has(group)) return label
  return labels.get(group) + (range ? ' · ' + (labels.get(range) ?? range) : '')
}
