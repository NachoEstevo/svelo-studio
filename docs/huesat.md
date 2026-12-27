# Camera color maps

A HueSatMap lets a camera profile correct a particular color without shifting the whole picture. For example, two reds with the same hue but different brightness can receive different corrections. The result depends on the selected profile and white balance.

Open a color RAW and select a matching DCP or the embedded DNG profile. When the profile has a supported map, toggle it to compare the table correction with the same camera matrices. Use **Before** to see the original calibration. For older edits that started with matrices alone, Before keeps that rendering. A project that needs a map may require relinking the original DCP if the browser cached only its matrices.

See [camera profile input](camera-profile-input.md) for supported SDR tables and file limits. [Profile rendering](profile-look.md) handles the optional DCP look, tone curve and baseline exposure offset independently. A creative `.cube` acts later and stays independent of camera calibration. A camera profile alone cannot reproduce every step of another RAW processor.

## Processing order

1. [Channel reconstruction](reconstruction.md) operates on camera samples. [Blood](../engine/src/hue_sat.blood) derives the transforms between the white-balanced camera, linear ProPhoto RGB at D50 and Svelo’s linear Display P3 working space.
2. Svelo converts linear ProPhoto RGB to HSV. When a 3D table specifies sRGB encoding, only the value coordinate uses the sRGB transfer function. The lookup and value scaling use this encoded value, then return it to linear light. A single value slice always uses linear light. [DNG 1.7.1 value encoding](https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=64)
3. For each light, the renderer interpolates hue shift, saturation scale and value scale across neighboring cells. Hue wraps from the last division to the first. Saturation and value include both endpoints. With two tables, their corrections mix using the same reciprocal-temperature weight as the profile matrices. Svelo then adds the hue shift, multiplies saturation and value and bounds both to the unit interval. [DNG 1.7.1, chapter 6](https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=103) and [DNG SDK reference implementation](https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_reference.cpp#1508)
4. Svelo applies the correction before exposure, creative shifts, local adjustments and tone rendering. Moving exposure leaves the profile lookup coordinates unchanged. Moving the white point can change both the coordinates and the mix of calibration lights.

### Signed color and highlights

Svelo extends the SDR lookup for scene-linear samples. The lookup uses the nonnegative part of the ProPhoto signal. When its peak exceeds one, the lookup uses the top value slice, retains the original hue and saturation, then restores the peak scale to the corrected RGB. Svelo adds only the resulting difference to the ordinary matrix path. This keeps negative residuals, preserves the separation between above-white patches and leaves an identity map neutral. These choices describe Svelo's highlight handling. They do not assert an exact match to a particular Adobe rendering.

### Interactive cost

The [WebGL renderer](../render/huesat.js) stores one float32 texture layer per illuminant. It fetches exact coefficients and interpolates in the shader, so it can run without a floating-point filtering extension. Two-dimensional maps skip the second value slice. At a temperature endpoint only one table is needed. The original and selected profiles share a texture when possible. Editing white balance changes uniforms without uploading the tables again.

The [meter](../engine/hue-sat.js) uses the same coefficients. Blood blends each pair of cells once per white point and reuses the result across many samples. Blending the correction coefficients commutes with interpolation. Blending two finished RGB images would give a different result. For exposure and creative edits, Blood also reuses the individual corrections when the profile, white balance and sample values still match. Run `node engine/verify.mjs` to compare meter timings.

## Verification

Open [the browser test](../tests/huesat.html) from a local server. Its generated profiles and patches cover embedded and external maps, both value encodings, changes in white balance and calibration, above-white recovery, the P3 picker, Before, color range masks, native zoom and tiled exports.

Chrome 159 and WebKit 26 on an Apple M4 Pro differed from Blood by at most one code value out of 65,535 on the tested in-gamut P3 PNG16 patches. Forcing the half-float camera input fallback by disabling `EXT_texture_norm16` raised the maximum difference to 16 code values. Both paths use float32 map coefficients. These tests check implementation agreement. Measuring camera accuracy requires a photographed target and known lighting.

Append `?bench=1` to run the optional preview benchmark. It alternates the matrix and map paths while changing Kelvin and exposure on a synthetic 2560 × 1707 frame. Each draw ends with a synchronous pixel read. The benchmark discards ten warm-up draws per mode and reports the median of the next fifty.

| Browser on M4 Pro | Matrices | Matrices + dual 72 × 30 × 20 map |
| --- | ---: | ---: |
| Chrome 159 | 1.0 ms | 1.5 ms |
| WebKit 26 | 1 ms | 2 ms |

These local timings exclude RAW decoding, profile loading, the editor UI and export. WebKit reported whole milliseconds in this run.
