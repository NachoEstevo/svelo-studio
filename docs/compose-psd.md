# Export a layered PSD

In Compose, choose **Project → Export layered PSD**. The browser downloads a full-size PSD with a merged preview and separate raster layers. Use **Save composition** as well if you want to keep editing text, masks, groups or Develop links in Svelo.

- Each visible top-level image, paint layer, fill or text object becomes a pixel layer with its name, opacity, blend mode and transparency. You can move it, hide it or paint on it in a layer editor.
- Text, transformations, masks and effects are rendered into the pixels. A clipping pair becomes one layer named after the base. Each top-level group becomes one layer named after the group.
- An active adjustment merges into the layers below it within its group or canvas. Layers above it stay separate. A topmost adjustment can leave just one raster layer.
- Hidden and zero-opacity layers are omitted. Pixels outside the canvas are cropped. **A visible layer can still contain material covered by another layer.** For a redacted copy, export a flattened PNG or JPEG and inspect it before sharing.

The exporter uses original-resolution sources and 8-bit sRGB rendering. The PSD embeds the [sRGB ICC profile](../assets/profiles/srgb.js) as image resource 1039. Blend modes and color management can vary across editors. Use PNG16 for high-depth output.

The PSD uses uncompressed channels. Each layer costs roughly four bytes per pixel in its stored rectangle, plus another four bytes per canvas pixel for the merged preview. The exporter checks a 512 MiB file budget before rendering and uses the usual full-resolution source limits. Hide unnecessary layers or use a smaller canvas if the export is too large.

## Verification

With the local server running and Playwright available, run `node tests/compose-psd.mjs`. Set `PORT` to the server port if it differs from 4173. The test exercises the Project menu and download in Chrome and WebKit. It inspects the layer and channel records, compares a transparent composite against the sRGB canvas, and covers Unicode names, opacity, groups, clipping, adjustments, odd pixel counts, cancellation and size limits.

On macOS the test also checks the downloaded file with `sips`. Set `PSD_PYTHON` to a Python executable with Pillow available to decode the merged preview and both layers independently and verify the embedded ICC profile byte for byte. These checks do not include opening the file in Photoshop.

The writer follows the [Adobe Photoshop file format specification](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/). The merged preview uses the [white matte convention](https://github.com/Agamnentzar/ag-psd/blob/master/src/psdWriter.ts) for partially transparent RGB pixels.
