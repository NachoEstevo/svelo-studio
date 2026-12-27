# Scene-linear camera input

For a bright RAW, lower exposure and inspect a bright patch at 100%. Two features both rendered as white may separate when the gain falls. A completely saturated sensor site holds no extra detail. The channel warning is an estimate from the developed RGB channels. Demosaicing, lens corrections and averaging at Fit can hide isolated clipped sites. A negative RGB component can also mean a color falls outside the chosen primaries.

## What reaches the color engine

1. [LibRaw](../assets/raw/README.md) runs in a worker. The [decoder](../lib/raw-decode.js) requests camera color, a linear transfer, no automatic brightening and 16-bit samples. LibRaw handles black subtraction, sensor scaling, white balance, demosaicing and orientation. Selecting camera color bypasses its normal bounded output matrix. See the source for [camera output and white balance](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/postprocessing/postprocessing_utils_dcrdefs.cpp#L55) and [matrix application](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/postprocessing/postprocessing_utils.cpp#L73).
2. [Camera setup](../lib/raw-scene.js) normalizes the three recorded white balance gains by their minimum. Call the resulting gains `g` and the maximum `H`. With highlight mode 1 the decoder scales each color plane by `g / H` before interpolation. The largest multiplier is one. Blending or reconstruction at this stage would change the input before the photographer adjusts exposure. See the [highlight processing branches](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/postprocessing/dcraw_process.cpp#L219).
3. The full-size buffer contains these linear, white-balanced camera channels as unsigned 16-bit integers. Its fourth channel is opaque. With default camera color and recorded white balance, [Blood](../engine/src/scene.blood) receives `H × rgbCam`, the camera-to-linear-sRGB transform including the white scale. Applying this matrix in floating point restores the scale and admits signed values and values greater than one. Selecting a [camera calibration or custom white point](white-balance.md) replaces this matrix while preserving the headroom. A compatible [HueSatMap](huesat.md) corrects color in linear ProPhoto RGB before exposure. The renderer works in linear P3 primaries before the display transform.
4. For example, camera gains of `[2, 1, 2.5]` mean nominal channel limits of `[0.8, 0.4, 1]` and a scale of 2.5. A blue sample of 0.8 becomes 2.0 with an identity camera matrix. At −2 EV it reaches 0.5 before tone rendering. The library thumbnail may already show white.
5. If usable camera multipliers are missing, LibRaw estimates white balance. The binding does not report its effective automatic gains. In that case Svelo uses a scale of one and omits estimated sensor limits. Monochrome sources use equal channels. A missing or singular matrix on a color file stops this path. Native four-channel color transforms are unsupported.

The gain ratio is a normalization factor. It does not measure a camera's dynamic range or guarantee extra stops of detail in an image. Sensor clipping, black subtraction and quantization during development are irreversible. The original camera file remains available for future processing.

## Preview and full resolution

The worker uses a [weighted area filter](../lib/raw-upload.js) in linear camera RGB to make a 16-bit preview with a maximum long edge of 2560 pixels. A smaller image reuses the native array. Both buffers move to the editor by ownership transfer. A separate 8-bit sRGB canvas with a maximum long edge of 1024 pixels supplies library thumbnails. The original width and height remain available in the image metadata. The GPU reads the separate linear samples for editing.

At native zoom the renderer uploads only a window of the original. A resized export and the preview use the same linear filter and globally aligned pixel footprints. GPUs exposing `EXT_texture_norm16` use normalized 16-bit uploads. The fallback stores half-floats, so precision varies by GPU. The output PNG's bit depth alone cannot prove the precision of earlier steps.

## Reproduction and observations

Run `node --test tests/raw-scene.test.js tests/raw.test.js` for generated DNGs with known orientation, gains, neutral wedges, saturation, signed colors, tile alignment and compatibility checks. The synthetic P3 green patch gave a linear sRGB red component of −0.05744. A second fixture retains two distinct above-white blues despite both preview bytes reading 255.

These individual [raw.pixls.us](https://raw.pixls.us/) samples were tested locally with Node.js on an Apple M4 Pro. Each row used a fresh process, a single call to `developRaw(input, 'scene')` with bytes in memory, and inspection of every eleventh pixel after applying the returned matrix. Timing includes the Wasm decoder, 16-bit proxy and thumbnail. The extrema are measured on that subsample, before the display transform. The original files are excluded from this repository.

| File and archive ID | Native size | Scale H | Observed linear sRGB range | Decode |
| --- | ---: | ---: | ---: | ---: |
| [Canon EOS 5D Mark III CR2 · 771](https://raw.pixls.us/getfile.php/771/nice/Canon%20-%20EOS%205D%20Mark%20III.CR2) | 5796 × 3870 | 2.165 | −0.300 to 3.059 | 1.53 s |
| [Sony ILCE-7M3 ARW · 2415](https://raw.pixls.us/getfile.php/2415/nice/Sony%20-%20ILCE-7M3%20-%2012bit%2012bit%20compressed%20%283%3A2%29.ARW) | 6024 × 4024 | 2.191 | −0.042 to 2.476 | 1.42 s |
| [Nikon D750 NEF · 898](https://raw.pixls.us/getfile.php/898/nice/Nikon%20-%20D750%20-%2014bit%2014bit%20compressed%20%28Lossless%29%20%283%3A2%29.NEF) | 6032 × 4032 | 2.078 | −0.007 to 2.834 | 1.72 s |
| [Fujifilm X-T4 RAF · 3914](https://raw.pixls.us/getfile.php/3914/nice/Fujifilm%20-%20X-T4%20-%2014bit%2014bit%20lossless%20compressed%20%283%3A2%29.RAF) | 6246 × 4170 | 2.189 | −0.053 to 1.319 | 12.86 s |

These checks verify signal retention on specific files. Camera modes, compression and illumination still require separate validation. The Node run uses a single decoder. See [browser measurements](fuji.md) for parallel development and reuse of the original sensor measurements between passes.

### Browser comparison

On the same Mac and Canon CR2, a local comparison timed the full browser worker call from `decodeRaw(file, space)` until the editor received the camera buffers and Canvas2D thumbnail. Four runs per mode used the same file, alternating in pairs. Each decode started a fresh worker. These medians exclude GPU uploads and UI rendering.

| Browser | Previous sRGB decode | Scene-linear decode |
| --- | ---: | ---: |
| Chrome 159 | 1520 ms | 1491 ms |
| WebKit 26 | 1160 ms | 1136 ms |

For this file the 1024 × 684 thumbnail canvas needs about 2.7 MiB of RGBA8 data. A 2560 × 1709 thumbnail would need about 16.7 MiB. The separate 16-bit editing preview keeps its full 2560 × 1709 dimensions. Browser allocation overhead and peak process memory were not measured.
