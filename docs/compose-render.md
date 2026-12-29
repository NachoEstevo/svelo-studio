# Rendering and exporting a composition

Use **Export** in Compose to create a flattened copy. Choose [**Project → Export layered PSD**](compose-psd.md) for a raster layer stack. Keep the layered project if you want to edit text, reposition photos or revise a mask later.

- **Include** defaults to visible layers. Choose **Selected layer only** to save a cutout without changing the stack. If the selected layer clips to another, choose **Clipping pair only** to keep them together. The preview shows what will be included. These options preserve the canvas dimensions, position, masks and layer effects. Adjustments on other layers stay out of the isolated export. The choice appears when the selected content is visible and there are other layers to omit.
- **PNG** preserves transparent pixels. Use it for lettering, logos and cutouts.
- **JPEG** fills transparency with the chosen background after all layer blends. White is the default. The quality control starts at 94%.
- **Size** defaults to the document dimensions. A preset or custom long edge scales the whole composition proportionally. A larger canvas requires resizing the document first.
- **Download** saves a file through the browser. Browsers that support folder access also offer **Choose folder**. If a name is taken, Svelo adds a number.
- **Send to Develop** adds the rendered image to the local library. The composition stays open. When you return to Develop, the original photo is still selected.

Standard PNG and JPEG exports use 8-bit sRGB. Choose [PNG 16-bit](compose-deep.md) for linear compositing with alpha in sRGB or Display P3. Develop the RAW and adjust highlight recovery, camera profile and white balance before placing a photo. The flattened files carry the chosen color tag. Scene-linear RAW data, Develop history and editable layers stay outside the exported image.

## Preview color

Click the **P3** or **sRGB** badge next to the canvas dimensions. Compose and Develop share this preview preference. Choose **Display P3** to edit a tagged wide-gamut photo, **sRGB** to preview standard delivery, or **Auto** to follow the screen. The label next to the canvas dimensions shows the active space. A P3 preview can contain colors that a particular display cannot show. If the browser fails the canvas color check, the preview uses sRGB.

The interactive canvas blends 8-bit channels in the selected space. Changing the preview can change how blends and saturation look. It preserves the original layer files and edit history. Text, fills and paint use sRGB hex colors. The eyedropper converts the selected pixel to sRGB before showing its hex value. Choose the 16-bit Display P3 export to keep a wide gamut in a flattened file and use **Compare linear preview** to check how linear blending changes the result.

The renderer checks two color patches through the canvas and the first WebGL effect. Some browsers clip saturated P3 pixels when copying a WebGL canvas. On those devices, Compose transfers the affected tile through tagged P3 image data. The rest of the stack, including cached layers, masks, clipped pairs and nested groups, stays in the active preview space.

## Photo in text

Select a photo and choose **Photo in text**. Enter a title and choose a background. Select the photo to move it inside the letters, or select the text layer beneath it to change the title. A transparent background carries through to PNG. Paper or Charcoal adds an editable fill.

**Replace photo…** swaps the upper photo while keeping its offset, rotation, flips, opacity and scale relative to filling the canvas. Repeated swaps between portrait and landscape keep the same relative zoom. Both layers must be visible. The upper image must be unlocked and free of its own layer mask. The lower silhouette can have a mask. Undo restores the previous photo.

To make a clipping mask manually, place the layer you want to show directly above the shape that should contain it. Choose **Clip to layer below**. The lower layer supplies the silhouette, including soft edges, mask, outline and shadow. The upper layer supplies color. Lowering its opacity reveals the base. Hiding the base hides both layers. **Release clipping mask** separates the pair.

A clipping mask links two adjacent layers. Nested pairs and adjustment layers are excluded. All 16 blend modes work inside the pair. With white text, a dark outline and a photo above it, try Multiply to keep the outline dark. The renderer applies the base layer's opacity and blend mode once to the combined pair. Normal uses a single additional tile. Other upper blend modes use a second tile and WebGL 2 to preserve partial coverage.

## Rendering path

The layer stack runs from bottom to top. Positions are measured in document pixels at the center of each layer. Clockwise rotation, uniform scaling and horizontal or vertical flips use that center. The preview and export use the same transforms, text layout and native Canvas 2D blend operations. Multi-line text uses the browser's font metrics, including overhangs and descenders. Fonts available on the device affect the result.

New text and **Photo in text** use the visible letterforms for alignment. A title in capitals stays vertically centered without reserving room for descenders. Empty lines and intentional spaces keep their layout. Existing titles and **Text behind foreground** retain their earlier positioning. When the browser reports only the advance width, Svelo estimates visible side bearings on a small cached canvas for text up to 16 lines. Longer text uses the browser's reported widths. Changing the font, weight or text can move the edges of the box.

**Outline & shadow** stays editable on text layers. Outline width extends outside the letterforms. Its color and opacity can change independently of the fill. The shadow uses the text silhouette including any outline, with its own color, opacity, horizontal and vertical offset and blur. Distances scale with the layer, and the shadow rotates and flips with the type. The fill, outline and shadow combine before applying layer opacity, so overlapping edges stay at the requested opacity.

Unadjusted layers draw directly into the destination. Brightness, contrast, saturation and blur use WebGL 2 only when needed. The shader works on premultiplied color to keep translucent edges clean. The blur radius is expressed in document pixels. Large blurs use a reduced sampling grid and two one-dimensional passes. Each tile reads neighboring pixels before clipping to its own output area. A layer's optional mask multiplies the alpha after adjustments, then opacity and blend mode apply to the masked result. See [Selections](compose-selection.md) for mask resolution and edge controls.

**Adjustment layers** change brightness, contrast and saturation of the combined layers beneath them. Moving an adjustment changes which layers it affects. Opacity mixes the result with the previous color while preserving the existing alpha, even on soft edges. An adjustment covers the document. Use a layer mask to restrict its effect to part of the image. Transform, blur and blend mode controls stay unavailable.

The renderer limits work on a small adjusted or masked layer to its rotated bounds plus the area needed for blur. The preview reuses the composite underneath the active layer while all contributing layers and decoded bitmaps stay unchanged. While dragging a brightness, contrast or saturation control, Compose can reuse the last uploaded texture for an unchanged image placement or cached background. Live brush canvases always render fresh. Export reads the document again from decoded originals, independently of preview zoom and resolution. A reduced-size export can resample images and masks before drawing. It keeps up to 1.5 source samples per output pixel along each axis, based on the largest visible placement of each shared asset.

| Limit | Behavior |
| --- | --- |
| Document | Up to 64 layers, 16,384 px per side and 100 MP |
| JPEG | Up to 64 MP. The browser must allocate and encode the full canvas. |
| PNG above 12 MP | Uses CompressionStream to encode horizontal strips of up to 2,097,152 pixels. |
| Effects | Intermediate tiles cover up to 2,048 × 2,048 output pixels plus blur margins. |
| Decoded export sources | Up to 128 MP across distinct visible images and masks. |

Actual memory also includes the compressed output, preview, GPU buffers and browser decoder. A device can run out of memory below these ceilings. Reduce the long edge or hide unneeded layers if that happens. During rendering, cancellable exports yield between layers once the current batch takes 20 ms. Svelo also checks cancellation between source decodes, between PNG strips and before file delivery. A running browser encode can take time to finish.

## Local checks

Start the source server with `node server.js`. Run these commands in a second terminal with Playwright, local Chrome and Playwright WebKit available. Set `PLAYWRIGHT` to the entry point of an external Playwright installation if needed.

```sh
node tests/compose-render.mjs --stress --limits
node tests/compose-output.mjs
node tests/compose-p3.mjs --bench
```

The standard sRGB render suite checks actual pixels, all 16 blend modes, transforms, live mask edits, cache invalidation, multi-line type, transparency, color tags, blurred tile seams, cancellation and a 24 MP PNG round trip. It compares 135,168 pixels along tile and strip boundaries in a photographic PNG against a full-size preview. The optional `--limits` run decompresses and inspects exports up to 100 MP, including very tall and wide canvases.

A separate 18-layer fixture compares the renderer with a full-frame Canvas 2D reference using independently derived transform matrices. It also rerenders the same file after switching the active layer, resizing the preview and changing the cached backdrop. Small differences can occur at antialiased edges. The repeatability test allows a mean difference below 0.01 and a peak of five channel levels on a 0–255 scale.

The P3 suite measures wide-gamut pixels in both browsers, including a saturated red that would change from (255, 38, 51) to about (234, 51, 49) after an sRGB round trip. It also places a tagged 3,100 px image in the editor, grades it, undoes the edit, switches preview spaces and checks the eyedropper. The optional `--bench` compares sRGB and P3 on a 1,536 × 1,024 preview of a 2,560 px photo over two cached layers. Each operation reports 20 frames after ten warm-ups, with a one-pixel readback to include pending rendering work.

With a 2,560 px P3 photo on a 1,536 × 1,024 stage, the following interactions used the same refresh cadence in both preview spaces. The medians include synchronized pixel readback. All median frame intervals were 16.6–17.0 ms. Motion with blur and a mask reached 17 ms at the 95th percentile in WebKit P3. A slower GPU or a larger preview may miss frames.

| Interaction | Chrome sRGB / P3, ms | WebKit sRGB / P3, ms |
| --- | ---: | ---: |
| Move | 1.6 / 1.2 | 1 / 1 |
| Drag mask | 1.6 / 2.4 | 3 / 3 |
| Move with blur and mask | 6.1 / 5.0 | 13 / 15 |
| Photo brightness | 3.5 / 3.3 | 1 / 5 |
| Adjustment brightness | 2.7 / 2.3 | 2 / 5 |


The output suite exercises the dialogs in disposable profiles, including the local library, size limits, custom background color, folder cancellation and filename collisions. It also opens Compose from the studio, sends a JPEG to the library, downloads a PNG and returns to the active photo.

### Example measurements

One local run on Apple M4 Pro with a 1,536 × 1,024 preview. The moving text sits above three bundled photos, a color fill, adjustments and a gradient mask. The moving image has a mask and blur. Static layers below the moving layer are cached. Each loop measures 20 frames after five warm-up frames. Times include a one-pixel readback to flush pending rendering work.

| Operation | Chrome 159 | WebKit 26 |
| --- | ---: | ---: |
| Move and rotate text, median / p95 | 1.6 / 1.8 ms | 1 / 2 ms |
| Move outlined text and shadow, median / p95 | 3.1 / 9.4 ms | 4 / 6 ms |
| Move photo inside text, median / p95 | 1 / 2.5 ms | 1 / 2 ms |
| Move and rotate image, median / p95 | 7 / 8.5 ms | 9 / 12 ms |
| Move and rotate small masked image, median / p95 | 2.1 / 3.1 ms | 3 / 4 ms |
| Change adjustment layer brightness, median / p95 | 1.8 / 2 ms | 7 / 9 ms |
| 2,560 × 1,707 photographic JPEG | 58 ms | 153 ms |
| Queued cancellation of a 25-layer JPEG | 27 ms | 43 ms |
| 6,000 × 4,000 synthetic PNG, 13 strips | 426 ms | 540 ms |
| 4,608 × 3,072 photographic PNG, 7 strips | 2,089 ms | 2,444 ms |
| 10,000 × 10,000 PNG, 53 strips | 4,645 ms | 5,056 ms |

These export times start with decoded sources and include encoding and color tagging. The synthetic PNG uses flat fills, blur and rotated text. The 100 MP fixture enlarges a 2,560 px photo over a fill and applies a brightness adjustment. The 14 MP photographic PNG combines three images, a mask, blur, an adjustment and a photo clipped to rotated text with outline and shadow. Its average per-channel deviation at strip and tile boundaries was 0.002 levels in Chrome and 0.045 in WebKit on a 0–255 scale. Browser versions, graphics hardware, available memory, fonts and image content all affect the measurements.
