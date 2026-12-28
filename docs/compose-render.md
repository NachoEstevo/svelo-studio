# Rendering and exporting a composition

Use **Export** in Compose to create a flattened copy. Keep the layered project if you want to edit text, reposition photos or revise a mask later.

- **PNG** preserves transparent pixels. Hide a background layer to export a cutout.
- **JPEG** fills transparency with the chosen background after all layer blends. White is the default. The quality control starts at 94%.
- **Size** defaults to the document dimensions. A preset or custom long edge scales the whole composition proportionally. A larger canvas requires resizing the document first.
- **Download** saves a file through the browser. Browsers that support folder access also offer **Choose folder**. If a name is taken, Svelo adds a number.
- **Send to Develop** adds the rendered image to the local library. The composition stays open. When you return to Develop, the original photo is still selected.

Compose renders in 8-bit sRGB. Develop the RAW and adjust highlight recovery, camera profile and white balance before placing a photo. The flattened files carry sRGB color tags. Scene-linear RAW data, Develop history and editable layers stay outside the exported image.

## Rendering path

The layer stack runs from bottom to top. Positions are measured in document pixels at the center of each layer. Clockwise rotation, uniform scaling and horizontal or vertical flips use that center. The preview and export use the same transforms, text layout and native Canvas 2D blend operations. Multi-line text uses the browser's font metrics, including overhangs and descenders. Fonts available on the device affect the result.

**Outline & shadow** stays editable on text layers. Outline width extends outside the letterforms. Its color and opacity can change independently of the fill. The shadow uses the text silhouette including any outline, with its own color, opacity, horizontal and vertical offset and blur. Distances scale with the layer, and the shadow rotates and flips with the type. The fill, outline and shadow combine before applying layer opacity, so overlapping edges stay at the requested opacity.

Unadjusted layers draw directly into the destination. Brightness, contrast, saturation and blur use WebGL 2 only when needed. The shader works on premultiplied color to keep translucent edges clean. The blur radius is expressed in document pixels. Large blurs use a reduced sampling grid and two one-dimensional passes. Each tile reads neighboring pixels before clipping to its own output area. A layer's optional mask multiplies the alpha after adjustments, then opacity and blend mode apply to the masked result. See [Selections](compose-selection.md) for mask resolution and edge controls.

**Adjustment layers** change brightness, contrast and saturation of the combined layers beneath them. Moving an adjustment changes which layers it affects. Opacity mixes the result with the previous color while preserving the existing alpha, even on soft edges. An adjustment covers the document, so it has no transform, blur, mask or blend mode control.

The renderer limits work on a small adjusted or masked layer to its rotated bounds plus the area needed for blur. The preview reuses the composite underneath the active layer while all contributing layers and decoded bitmaps stay unchanged. Live brush canvases always render fresh. Export reads the document again from decoded originals, independently of preview zoom and resolution. A reduced-size export can resample images and masks before drawing. It keeps up to 1.5 source samples per output pixel along each axis, based on the largest visible placement of each shared asset.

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
```

The full render suite runs 110 checks per browser. It checks actual pixels, all 16 blend modes, transforms, live mask edits, cache invalidation, multi-line type, transparency, color tags, blurred tile seams, cancellation and a 24 MP PNG round trip. It compares 135,168 pixels along tile and strip boundaries in a photographic PNG against a full-size preview. The optional `--limits` run decompresses and inspects exports up to 100 MP, including very tall and wide canvases.

A separate 18-layer fixture compares the renderer with a full-frame Canvas 2D reference using independently derived transform matrices. It also rerenders the same file after switching the active layer, resizing the preview and changing the cached backdrop. Small differences can occur at antialiased edges. The repeatability test allows a mean difference below 0.01 and a peak of five channel levels on a 0–255 scale.

The output suite exercises the dialogs in disposable profiles, including the local library, size limits, custom background color, folder cancellation and filename collisions. It also opens Compose from the studio, sends a JPEG to the library, downloads a PNG and returns to the active photo.

### Example measurements

One local run on Apple M4 Pro with a 1,536 × 1,024 preview. The moving text sits above three bundled photos, a color fill, adjustments and a gradient mask. The moving image has a mask and blur. Static layers below the moving layer are cached. Each loop measures 20 frames after five warm-up frames. Times include a one-pixel readback to flush pending rendering work.

| Operation | Chrome 159 | WebKit 26 |
| --- | ---: | ---: |
| Move and rotate text, median / p95 | 1.2 / 1.7 ms | 1 / 3 ms |
| Move outlined text and shadow, median / p95 | 3.3 / 6.7 ms | 4 / 9 ms |
| Move and rotate image, median / p95 | 5.3 / 8.6 ms | 15 / 22 ms |
| Move and rotate small masked image, median / p95 | 2.2 / 3.4 ms | 3 / 6 ms |
| Change adjustment layer brightness, median / p95 | 2.2 / 2.8 ms | 10 / 37 ms |
| 2,560 × 1,707 photographic JPEG | 64 ms | 188 ms |
| Queued cancellation of a 25-layer JPEG | 23 ms | 40 ms |
| 6,000 × 4,000 synthetic PNG, 13 strips | 429 ms | 698 ms |
| 4,608 × 3,072 photographic PNG, 7 strips | 2,094 ms | 2,578 ms |
| 10,000 × 10,000 PNG, 53 strips | 4,876 ms | 6,471 ms |

These export times start with decoded sources and include encoding and color tagging. The synthetic PNG uses flat fills, blur and rotated text. The 100 MP fixture enlarges a 2,560 px photo over a fill and applies a brightness adjustment. The 14 MP photographic PNG combines three images, a mask, blur, an adjustment and rotated text with outline and shadow. Its average per-channel deviation at strip and tile boundaries was 0.002 levels in Chrome and 0.045 in WebKit on a 0–255 scale. Browser versions, graphics hardware, available memory, fonts and image content all affect the measurements.
