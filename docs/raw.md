# Camera RAW and 16-bit PNG

Svelo develops supported camera files locally in a dedicated Web Worker. The [vendored decoder](../assets/raw/README.md) uses Wasmedia's single-threaded WebAssembly build of LibRaw 0.22.2. Its browser-facing assets load only when needed. A project or reopened library uses the original camera bytes.

## Scene-linear processing

New RAW imports use a linear camera buffer. The [camera input notes](scene-input.md) cover white balance, decoder options, channel limits, signed matrix output and the measured camera files. Earlier projects retain their original process. **Make linear copy** imports the same original and edit history as a new photo. The new process can change its appearance.

On supported [Fujifilm X-Trans RAFs](fuji.md) the editor opens an interactive linear pass, then replaces it with the final demosaic under the same edits. The **Refining…** indicator clears when the full-quality image is ready.

### What the controls do

- **Camera profile** offers the default transform, a compatible DNG profile and matching local DCPs. The two-light indicator tracks the relative matrix weights. With [HueSatMap](huesat.md) enabled, the same balance blends the two camera color tables. A single table covers both lights. See [Camera color and white balance](white-balance.md) for the calculation and supported controls.

- **Auto** uses a [Blood light meter](../engine/src/meter.blood) on at most 65,536 samples of the whole preview. It combines the median log luminance with a log mean after trimming 10% at either end. It aims for 18% gray and limits the result using the 99.5th percentile of the brightest RGB component, the five global light controls and the available roll-off. A second click gives the same EV at unchanged settings.
- **Highlight guide** compares the camera channels with estimated clipping limits in red. Amber marks pixels above reference white after global exposure, white balance and calibration. The count uses the full preview before tone mapping, masks, cropping and creative edits. Zoom into small reflections to inspect them. Demosaicing and averaging can hide a saturated photosite. The meter cannot diagnose a sensor pixel with certainty.
- **Highlight roll-off** controls the onset of the shoulder. At zero the display reaches hard white. At 50 the shoulder starts at a linear peak of 0.6. At 100 it starts at 0.2. The renderer applies one factor across the channels to preserve their ratios.
- **Reconstruct channels** estimates missing color in one or two saturated planes using nearby samples and surviving channel detail. It starts at zero. The [reconstruction notes](reconstruction.md) cover confidence limits and zoom.
- **Highlight color blend** moves a likely clipped reflection towards an equal-luminance gray. The default is 75%. The effect is weaker when only one channel is bright. Set it to zero for unmodified highlight color. Fully clipped channels cannot yield their original detail.
- **Camera WB** shows normalized red, green and blue gains if available. With a usable camera calibration, Temperature and Tint specify an illuminant and the picker samples the linear camera planes. Creative shifts are relative. Resetting white balance restores the recorded gains.
- **Detail → Auto** measures noise on the full camera frame and sets the [Adaptive controls](raw-detail.md). Inspect the result at **100%**. The **Mask** preview shows which areas receive sharpening.

### Signal path

1. The worker develops the full 16-bit camera mosaic into white-balanced camera channels and a separate 16-bit linear preview. Geometry, lens corrections, detail and repair read this data. Native zoom reads a window from the original. Optional reconstruction runs on camera channels before the color transform.
2. [Blood](../engine/src/scene.blood) combines the camera matrix, white balance, primary calibration, exposure and D65 P3 primaries. WebGL evaluates the transform per pixel in floating point. Values below zero and above one survive into exposure and local light adjustments.
3. Masks apply exposure, shadow lift, contrast, temperature and saturation before display mapping. The renderer then applies saturation and vibrance. A 4,096-entry gain table from Blood handles the global light controls. Its input is the positive peak x mapped to sqrt(x / (x + 1)). EV and white balance updates reuse the table.
4. The [shoulder and gamut mapping](../render/scene.js) bound the display signal. Above knee k, the input peak x becomes 1 − (1 − k)² / ((1 − k) + (x − k)). At gamut boundaries the shader reduces chroma towards a neutral with the same luminance. A signed, unbounded transform can still produce a bounded SDR image.
5. Curves, HSL, split grading and imported LUTs use the existing sRGB creative table. For colors beyond sRGB, the renderer applies the table to a bounded sRGB equivalent and adds the resulting linear difference to the P3 original. This is a policy for preserving wide color outside a table's specified domain. Test strong stylized cubes before delivery. Point Color, Skin, monochrome, dehaze, vignette and grain finish the grade.
6. The same scene buffer feeds [P3 or sRGB presentation](display.md), preview sampling and tiled export. The 16-bit PNG path uses floating-point readback, streamed row compression and an embedded color tag. Changing output primaries requires no additional camera decode. JPEG, ordinary PNG, batch exports and the [ICC proof](proof.md) use sRGB.

For a practical check, open the [scene tests](http://127.0.0.1:4173/tests/scene.html). The fixture places two patches at 1.25 and 2.50 times white. A hard output clip turns both into white. Moving exposure to −2 EV resolves them at 0.3125 and 0.625. A radial mask can recover one patch independently. The [performance notes](validation.md#raw-performance) include an interactive test for local files.

## Compatibility and limits

Camera support depends on the exact camera model, mode and compression. Some DNG variants and compressed camera formats require optional native codecs. A camera picker extension is not proof of compatibility. Processing is limited to 512 MiB files and 120 million sensor sites. Individual browser canvas and memory limits can be lower.

### Previous RAW process

Existing files developed before renderer version 2 use LibRaw’s camera white balance, AHD where supported, highlight blending and linear 16-bit output with sRGB primaries. The worker applies the sRGB transfer curve. The reduced preview uses a display-ready canvas. Existing edits keep these choices on reopen. The following P3 path applies only to that earlier process.

For the wide-gamut path, [decodeWideRaw](../lib/wide-raw.js) reopens the camera bytes and asks LibRaw to produce linear P3 samples. This preserves colors that would clip if converted first to an sRGB preview. The native [output color table](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/postprocessing/postprocessing_utils_dcrdefs.cpp) and [matrix coefficients](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/tables/colorconst.cpp) identify output 7 as P3 primaries under D65. The Wasm bindings accept that integer even though the current TypeScript enum only names options 0 through 6. A runtime check on the embedded profile rejects a mismatched decoder.

The worker applies the same piecewise transfer used for sRGB to those linear P3 samples. [Display P3](https://www.w3.org/TR/css-color-4/#predefined-display-p3) uses that transfer and a D65 white, so a D50-to-D65 adaptation would be incorrect here. The 16-bit normalized values and the 8-bit P3 canvas share those primaries. The earlier preview cannot show all the additional color obtained by redeveloping the original.

A synthetic wide-gamut mosaic exercises an important edge case. Its green patch developed to approximately **(0.09998, 0.79999, 0.09998)** in linear Display P3. The equivalent linear sRGB red channel is about −0.0575 and clips to zero when developed directly to sRGB. In a separate test, all three in-gamut primary patches agreed with an independent D65 conversion to within 0.00015 in linear units. For an end-to-end check, both Chrome 159 and WebKit 26 exported the synthetic wide patch as **16-bit RGB (22880, 59391, 22880)**. The peak difference from the developed samples was 5/65535 on that patch. After inverting the transfer, the equivalent linear sRGB red value was still −0.0575. The test inflates both the pixel stream and the embedded ICC chunk, checks the ICC header and excludes a conflicting sRGB tag. A separate negative test verifies that labeling a narrow RAW buffer as wide is rejected. These tests cover the defined synthetic fixtures. They cannot establish camera accuracy on their own.

## Verification

- `node --test tests/raw.test.js tests/png16.test.js` exercises an original uncompressed [RGGB DNG generator](../tests/raw-fixture.js) without an embedded preview. It checks orientation, calibrated black and white levels, a linear wedge with more than 1,000 distinct rendered values, red/green/blue patches, and independently decoded PNG samples.
- With Svelo running, open [browser RAW tests](http://127.0.0.1:4173/tests/raw.html). The Worker, IndexedDB reopen, texture uploads, browser PNG decoding and invalid file checks passed in Chrome 159 and WebKit 26 on macOS. In both engines the production GPU path carried 994 distinct green values through a generated 1024-pixel linear wedge. The largest deviation from the developed 16-bit green channel was 20/65535 after export. The test decompresses the actual 16-bit PNG and reverses its row filter.
- Both browser engines also developed [Canon EOS 5D Mark III sample 771](https://raw.pixls.us/getfile.php/771/nice/Canon%20-%20EOS%205D%20Mark%20III.CR2) from [raw.pixls.us](https://raw.pixls.us/) into 5796 × 3870 pixels, with ISO 200, 70 mm, f/2.8 and 1/125 s metadata. The repository lists that specific input as CC0. Chrome also completed a full-size PNG export. macOS identified 16 bits per sample, sRGB and 300 ppi on that file. The 24.76 MiB CR2 is excluded from this project. Its SHA-256 is `ec069b178b9383d80c72f8cdc1b79bd54ca451e7c20793b109d8ad73bef6bdf6`.
