# Export a 16-bit composition

Choose **Compose → Export → Format → PNG 16-bit**. Pick **sRGB** for standard displays or **Display P3** to retain a wider color gamut. Download the PNG or choose **Send to Develop** to add a flattened 16-bit copy to the library. Both options keep transparency and leave the layer project editable.

Choose **Compare linear preview** to toggle between Stage and Linear. The Linear tab renders a tagged PNG in the output color space with the same compositor as the final file, capped at a 1,440 px long edge. Actual gamut depends on the browser and display. The stage and export thumbnail use the standard 8-bit preview. The 16-bit export blends in linear light, so transitions, blend modes and colors can look different. For example, a half-opacity white fill over black produces about 74% gray in the encoded PNG. Reopen the result in Develop to inspect it.

## Preserve source precision

- Place a 16-bit sRGB or Display P3 PNG directly, or add a fresh rendering from Develop. New snapshots of 16-bit photos keep their color space. Scene-linear RAW edits and Display P3 photos use Display P3 snapshots. These are rendered images with the current Develop edits baked in.
- Older projects retain the layers they were saved with. To replace a previously rendered 8-bit layer, add the latest edit from Develop and hide the old layer. The export cannot recover missing source precision.
- Existing JPEG, WebP, 8-bit PNG and painted layers can participate at their original precision. The worker decodes 16-bit PNGs directly. A damaged file or unsupported profile stops the export.

## Supported stacks and limits

The exporter supports images, text, fills, alpha masks, transformations, clipping pairs, isolated groups and brightness, contrast and saturation controls, including masked adjustment layers. All 16 blend modes work in the chosen linear RGB space.

Text blur, masked glyphs and their shadows are supported. Visible blur on other layer types and AVIF sources require standard export. Hide those layers or choose a supported layer under **Include**. The dialog explains which feature blocks the current selection.

The output limit is 64 megapixels. Text, outlines and shadows use browser typography at output size. The renderer transfers the 8-bit sRGB type overlay to the worker separately, preserving the precision of photographs inside the letters. Visible text overlays share a 128 MiB limit, included in the source budget. The worker reads each distinct visible source at full resolution and limits decoded source pixels to 512 MiB in total. A smaller output reduces encoding work. Hide unnecessary layers to reduce source memory. Standard project limits still apply to rendered layers and portable projects.

## Implementation checks

The worker filters premultiplied linear samples, applies masks and blends into reusable floating-point bands. It converts the final RGB values back to the shared sRGB transfer curve and streams straight RGBA16 to the PNG writer. The output includes either the sRGB tag or a Display P3 ICC profile. Canceling the job terminates its worker.

Run `node --test tests/compose-deep.test.js` for numeric checks, including a full 65,536-level ramp, an independent read of a blended wedge, profile conversion, soft masks and group isolation. With the source server and [browser checks](browser-check/README.md) configured, run `node tests/compose-deep.mjs` and `node tests/compose-deep.mjs webkit` for the Develop round trip and export dialog.
