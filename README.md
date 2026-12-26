# Luma

Estudio de fotografía local para el navegador. Funciona con WebAssembly y WebGL 2. Los originales y los ajustes se procesan en el equipo.

## Abrir el estudio

En macOS hacé doble clic en **Abrir Luma.command**. También podés ejecutar `npm start` desde esta carpeta y visitar [127.0.0.1:4173](http://127.0.0.1:4173/). El servidor usa Node.js y escucha solo en la dirección local. El proyecto incluye el módulo WebAssembly compilado y arranca sin instalar paquetes de npm.

Usá el mismo navegador, perfil, dirección y puerto para recuperar tu biblioteca. IndexedDB guarda los originales, las miniaturas, los perfiles LUT y el historial. Los estilos personalizados se guardan en localStorage. Borrar los datos del sitio borra ese trabajo. Conservá tus archivos y descargá las versiones terminadas. Si falla el almacenamiento, Luma avisa y permite seguir en memoria.

## Primera edición

1. Arrastrá una o varias fotos al estudio o usá **Importar**. La muestra Fitz Roy abre con el ajuste reversible «Luz andina». Las fotos propias entran sin ajustes. El menú del nombre permite ocultar los ejemplos una vez que importás una foto.
2. En **Editar**, usá **Auto** para ajustar la luz según el histograma original. Podés escribir un valor preciso a la derecha de cada control. Hacé doble clic en su etiqueta para restablecerlo. El cuentagotas de Color calibra un gris neutro sobre una muestra de hasta 5 × 5 píxeles sin correcciones.
3. Desplazate hacia abajo para acceder a curvas RGB y por canal, HSL de ocho bandas, gradación de tres zonas, LUT, detalle y efectos. Agregá puntos en las curvas con un clic y quitalos con doble clic.
4. En **Recortar** podés mover el marco, cambiar proporciones, girar, voltear y enderezar. **Máscaras** permite hasta seis degradados lineales o radiales con correcciones independientes. Arrastrá los extremos para definir su alcance.
5. En **Estilos** guardá el tratamiento global para otra foto. **Historial** conserva el original y hasta 80 pasos por imagen. Editar desde un paso anterior reemplaza los pasos siguientes.
6. **Exportar** descarga el resultado a resolución completa o con el lado largo elegido. JPEG y PNG están disponibles en los navegadores probados. WebP aparece si el navegador lo codifica. Los archivos nuevos salen sin metadatos EXIF del original. Las guías y la comparación quedan fuera de la exportación.

| Atajo | Acción |
| --- | --- |
| E, R, M, P, H | Editar, recortar, máscaras, estilos, historial |
| C | Comparación con división móvil |
| Mantener la barra invertida | Ver el original con el mismo encuadre |
| J | Señalar luces y sombras recortadas |
| G, F | Ocultar la tira de fotos, ampliar el área de trabajo |
| Clic o rueda en la foto | Zoom y arrastre para desplazarse |
| 0 a 5, flechas | Calificar y cambiar de foto |
| ⌘ C, ⌘ V | Copiar y pegar ajustes globales |
| ⌘ Z, ⇧ ⌘ Z | Deshacer y rehacer |
| ⌘ O, ⌘ E | Importar y exportar |

En Windows y Linux usá Ctrl en lugar de ⌘.

## Color y límites

- El flujo de entrada y salida trabaja en sRGB de 8 bits. La interfaz acepta JPEG, PNG, WebP, AVIF, HEIC y HEIF según la capacidad del navegador. No incluye revelado RAW de cámara, salida HDR, gestión ICC avanzada ni exportación a 16 bits.
- [Blood](engine/src/) calcula el histograma RGB, el balance de blancos y una tabla 3D de 33³ muestras en coma flotante. La exposición se aplica en luz lineal. Los controles de temperatura y matiz son relativos. Las curvas usan interpolación cúbica de Hermite y el mezclador interpola entre bandas de tono.
- En **Perfiles LUT** se importan tablas 3D `.cube` de 2³ a 65³, hasta 32 MB. Blood interpola la LUT importada después del color global con intensidad de 0 a 100 y la integra en la tabla de 33³. La exportación `.cube` contiene ese tratamiento global. Los efectos espaciales, las máscaras y la geometría requieren exportar la foto.
- [WebGL 2](render/) aplica la tabla, el detalle, los efectos y las máscaras. La vista ajustada trabaja con hasta 2560 px de lado largo. Al ampliar usa el original cuando mide hasta 8192 px por lado y 36 MP, sujeto a la capacidad gráfica. El detalle fino y el grano pueden verse distintos al cambiar de resolución.
- La exportación parte del original y procesa bloques solapados. Aún requiere memoria suficiente para decodificar la imagen y armar el lienzo final. En equipos con poca memoria conviene reducir el lado largo.

## Compilar y verificar

El binario incluido se compiló con [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24). Es una versión prealfa. También se comprobó el motor con 0.0.23. Para recompilar se necesita `wasm-ld`. En este Mac está en `engine/.tools`, fuera del código versionable. En otros equipos se puede indicar mediante `BLOOD_WASM_LD` o instalarlo en el PATH.

```sh
npm run build
(cd engine && blood check && blood test --release && blood lint)
npm test
```

Con el servidor activo, abrí [la prueba de renderizado y rendimiento](http://127.0.0.1:4173/tests/renderer.html?stress). Valida orientación, color, alfa, comparación, máscaras, exportación y unión de bloques. El ensayo amplía una muestra a 6000 × 4000 y mide 40 renders con una vista de 2304 × 1536 tras 5 de calentamiento. Es una prueba del motor y su histograma. Excluye la interacción y la composición de pantalla.

Las imágenes de muestra y sus autores figuran en [fuentes de las fotografías](assets/photos/sources.md). La tipografía [DM Sans](assets/fonts/OFL.txt) se sirve localmente.
