# 16-bit PNG and TIFF

Import a tagged original, choose **Export → PNG · 16-bit** or **TIFF · 16-bit**, then choose sRGB or Display P3. The photo library offers the same choices for a batch. For newly imported 16-bit images the single-photo dialog starts with the source format and color space. Check **Photo info** to see how Svelo interpreted an original.

For an exact sample round trip, keep the original color space, full resolution and original settings. Changing the print resolution alone preserves the samples. A new file can have different compression, metadata and channel layout. Svelo applies orientation once, expands gray to RGB, keeps transparency as straight alpha and can omit a fully opaque alpha channel from TIFF. It writes a standard output profile or color marker and omits camera and location metadata.

## Supported originals

| Container | Accepted data |
| --- | --- |
| PNG | 16-bit RGB, RGBA, gray and gray with alpha. All five filters, Adam7, transparency keys and eXIf orientation. Single frame. |
| TIFF | Classic little- or big-endian, single full-resolution image, unsigned 16-bit RGB or RGBA with unassociated alpha. Interleaved or separate planes. Strips or tiles. Uncompressed, LZW, Deflate or PackBits, including horizontal differencing. |

The import worker recognizes sRGB and Display P3 matrix ICC profiles with the sRGB transfer curve. It checks colorants and curves independently of the profile name. In PNG, compatible full-range RGB cICP takes precedence, followed by iCCP and the sRGB marker. Sample storage and color signaling follow the [W3C PNG specification](https://www.w3.org/TR/png-3/). The TIFF reader and writer use the [TIFF 6.0 directory and sample layout](https://libtiff.gitlab.io/libtiff/specification/index.html) and the [ICC profile tag](https://archive.color.org/files/icc32.pdf#page=82).

Untagged data is treated as sRGB. Import reports the assumption and Photo info retains it. Convert other profiles, HDR transfers, CMYK, associated alpha, floating-point, 8-bit or multipage TIFF and BigTIFF in a color-managed application first. A profile with a lookup transform is outside this reader's scope. A damaged or unsupported 16-bit image produces an error instead of falling back to the browser's 8-bit image decoder. Older projects keep their recorded image process.

A 16-bit original is limited to 512 MiB, 64 million pixels and 65,535 pixels on either side. ICC payloads are limited to 512 KiB. Memory pressure can impose lower limits. The full image needs eight bytes per pixel in addition to the original file, preview and export buffers.

## Rendering and delivery

- The worker transfers the original samples to the renderer as a 16-bit RGBA array. Only the initial gallery thumbnail uses an 8-bit canvas. Reduced images integrate light in linear RGB, weighted by alpha.
- A full-resolution, same-space export with original settings sends the decoded samples directly to the encoder. Cropping, retouching, masks, adjustments, resizing and gamut conversion use the rendering pipeline.
- Edited 16-bit exports use a float framebuffer. For display-referred color adjustments the renderer uploads the Blood LUT to a separate RGB32F texture and interpolates eight texels explicitly in high precision. Interactive previews retain the existing smaller hardware-filtered LUT. Edited values depend on the transform and the GPU. A 16-bit output cannot recover precision missing from an 8-bit input.
- New high-precision inputs use normalized 16-bit texture sampling, with linearly filtered 32-bit float textures as a fallback. Edited 16-bit raster export reports an error if neither path is available.
- PNG carries an sRGB marker and fallback gamma or the embedded Display P3 profile. TIFF uses uncompressed RGB or RGBA strips, an embedded ICC profile and a default print density of 300 ppi. Allow about 6 MB per megapixel for RGB TIFF or 8 MB with alpha. This is a rendered, flattened image. Save a Svelo project to keep edits and the original.

## Verification

For browser-decoded originals, see [resize and native detail checks](raster-resize.md).

Run `node --test tests/raster16.test.js tests/tiff16.test.js tests/png16.test.js tests/p3-input.test.js`. With the studio running, open [the browser test](../tests/raster.html). It exercises workers, library reload, project restore, batch output, mismatched profiles, conversion between gamuts and four-tile export. Its 65,536-code red ramp checks for reduced interpolation precision.

Local checks in Chrome 159 and WebKit 26 on this Mac produced 60,720 distinct red values in that fixture after +0.25 EV and +3 contrast. All 24 sampled preview pixels per color space agreed with the edited output within one 8-bit display code. Counts vary with the image and the edit.

Independent checks used NumPy, tifffile and imagecodecs outside the application. The 64 TIFF fixtures covered byte order, orientation, alpha, compression, strip and tile organization, and planar layout. Four PNG fixtures exercised each supported channel count. Single and batch downloads of 1,217 × 843 pixel ramps preserved every unedited sample, profile signaling and requested 360 or 600 ppi. Separately decoded edited PNG and TIFF outputs matched across four tiles. These synthetic checks measure file and pipeline behavior. They do not establish physical display or print accuracy.
