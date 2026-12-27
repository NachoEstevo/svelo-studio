# Camera color and white balance

For a supported color RAW, expand **RAW** under the histogram. A newly imported DNG starts with its compatible dual-illuminant profile when available. **Camera default** uses the decoder’s camera rendering. Choose **DCP** to add a matching three-channel profile, then choose the profile by name on other photographs from that camera model. The bar shows how the two calibrations contribute at the current temperature.

**HueSatMap** appears when the profile includes supported color corrections. Svelo switches it on for a newly imported DNG with a compatible map and when you select a mapped DCP. Turn it off to compare the same camera matrices and white balance without those corrections. One map applies under both lights. With two, the bar also shows the blend between maps. [How camera color maps work](huesat.md)

Older edits keep their original rendering. To try the correction, open **RAW** and turn on **HueSatMap**. If the library cached only the matrices, import the same DCP again. [Profile rendering](profile-look.md) offers separate switches for the profile’s color look, tone curve and exposure offset when available. You can also apply a creative LUT. [Supported tags and limits](camera-profile-input.md)

## Set a white point

1. Under **Color → White balance**, start with **As shot**. Svelo keeps the original camera gains and estimates a temperature and tint for display. That estimate can change when you switch profiles. The recorded gains stay the same.
2. Choose a lighting preset, drag the temperature control or type a value from 2,000 to 25,000 K. Raising the setting warms the rendering. Tint corrects the green–magenta axis. The preset values are starting points for typical lights. LED and mixed lighting can require a separate tint adjustment.
3. For a neutral target, click the eyedropper and sample a midtone gray patch. Svelo measures up to 5 × 5 native camera pixels, accounting for crop, rotation and lens geometry. It rejects clipped, very dark or implausible whites. Try a larger patch away from reflections. The picker clears creative warmth and tint shifts.
4. Use **Creative shifts** for relative adjustments such as warmth from an older preset. **Reset white balance** restores recorded gains and clears these shifts. Resetting Color keeps the selected camera profile and map switch. Resetting all edits restores both to their original settings.

A **Camera limit** readout reports the actual white used when a requested tint would put the white outside the usable camera response. The requested values remain editable. Svelo first reduces the tint at the chosen temperature. If that temperature alone is unusable, it moves towards daylight until the transform is valid.

Files without the necessary camera gains or a usable XYZ-to-camera calibration keep the relative temperature and tint controls. A camera default with a single XYZ calibration can estimate Kelvin but lacks a second measured endpoint. An uncalibrated or mixed light cannot be identified reliably from a photograph alone.

## How the transform works

- [Blood temperature code](../engine/src/temperature.blood) approximates the blackbody locus in CIE 1960 UCS using Chebyshev polynomials on reciprocal temperature. It uses the signed normal to the locus for tint. One Svelo unit is 0.0002 Duv. Positive tint compensates for a green illuminant. Daylight near D65 is approximately 6504 K and +16 on this scale.
- [Blood camera code](../engine/src/camera.blood) solves the temperature of measured camera neutrals by bracketing the calibration and the corresponding white point. A dual profile interpolates in reciprocal Kelvin and holds the nearest endpoint outside the pair. The body calibration can have its own ordered pair. Only matching calibration signatures enable per-body matrices.
- With a forward matrix, the transform accounts for analog balance and body calibration, balances in the reference camera basis and maps to D50. Without one it inverts the calibrated XYZ-to-camera transform and adapts the chosen white. A linear Bradford transform brings both paths to D65. [DNG specification, chapter 6](https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=100) and [W3C color conversions](https://www.w3.org/TR/css-color-4/#color-conversion-code)
- The camera input already includes scaled white-balance multipliers. The transform compensates for them, anchors exposure on green, and retains the original linear headroom. [Channel reconstruction](reconstruction.md) works before this transform. The preview, metering and exports share the computed matrix. Exposure changes reuse the cached white point.
- With a map enabled, [Blood](../engine/src/hue_sat.blood) and the [preview shader](../render/huesat.js) evaluate the color correction in ProPhoto HSV before exposure. White balance can change both the color sampled and the mix of the two tables. Exposure leaves those coordinates and weights in place.

## Checking the results

Run `node --test tests/camera*.test.js tests/local-profiles.test.js tests/profile-map.test.js tests/hue-sat-engine.test.js` for generated matrices, neutral targets, reversed illuminants, camera calibration, table interpolation and clipping boundaries. The [project guide](project.md) covers relinking. A browser stores imported calibrations locally. Projects link external DCPs by hash. Keep the original files.

For the spectral check, download [CIE 1931 colour-matching functions, 2° observer](https://cie.co.at/datatable/cie-1931-colour-matching-functions-2-degree-observer) and run the command below. The 1 nm integration uses Planck radiance with c₂ = 0.014388 m K. The largest CIE 1960 uv distance over 1,001 blackbody whites from 2,000 to 25,000 K was 1.08 × 10⁻⁷. This measures the mathematical approximation. Physical camera accuracy requires independent targets photographed under known lighting.

```sh
node tests/illuminants.mjs /path/to/CIE_xyz_1931_2deg.csv
```
