# What 4,304 camera profiles tell us about color processing

**The most useful design choice for Svelo is to keep camera characterization, a creative look and a tone curve independently selectable.** The installed profiles vary substantially in which of those stages they describe. A single RGB cube can capture a fixed rendering of some color operations. It cannot recover a camera's native channels or select a calibration for a new light source.

## Local measurement

On December 26, 2026, the [read-only survey](../tests/profile-analysis.mjs) counted regular `.dcp` files in the local Camera Raw installation. Each file counts once. Different looks for the same camera can account for multiple files. The folder names below label storage locations. They do not identify which profile a particular application would select.

| Profile metadata | Adobe Standard | Camera | Total |
| --- | ---: | ---: | ---: |
| Profiles | 1,432 | 2,872 | 4,304 |
| Two calibration illuminants and two color matrices | 1,432 | 2,872 | 4,304 |
| Two forward matrices | 1,421 | 2,872 | 4,293 |
| At least one hue/saturation map | 1,110 | 9 | 1,119 |
| Look table | 1,427 | 2,872 | 4,299 |
| Tone curve | 56 | 2,871 | 2,927 |
| Baseline exposure offset tag | 5 | 2,247 | 2,252 |
| Explicit HDR flag | 0 | 25 | 25 |

### Calibration and white balance

All files had little-endian profile headers and two color matrices. Of those, 4,296 had nine entries in each matrix. The other eight had twelve entries each, consistent with four camera channels. Eleven profiles had no forward matrix. A parser that requires two 3 × 3 forward matrices would skip 19 profiles here.

The ordered illuminant pairs were A → D65 in 4,296 files, A → flash in four, D65 → A in two, D55 → D75 in one and flash → tungsten in one. No third illuminant appeared. These labels follow the [CIPA EXIF light-source codes][exif]. A reader needs to retain the order declared by each file, including the reversed pair.

The dual-illuminant rule in DNG 1.2 and later uses reciprocal correlated color temperature. For an illustrative pair of 3,000 K and 6,000 K, a white balance of 4,000 K gives equal weights. Outside the interval, use the nearest calibration. In general, the second weight is `clamp((1/T − 1/T₁) / (1/T₂ − 1/T₁), 0, 1)` for distinct endpoint temperatures. This is a standard rule, separate from the measured tag counts. [DNG 1.7.1.0, chapter 6][conversion]

### Map shape and encoding

The dimensions below are hue × saturation × value, in that order. The survey checked the declared float counts of every present map against three floats per grid cell. All matched. Each count below is a file count, even when both illuminants have maps.

| Hue/saturation map dimensions | Files with two maps | Files with one map |
| --- | ---: | ---: |
| 90 × 30 × 1 | 1,080 | 0 |
| 8 × 2 × 1 | 22 | 0 |
| 90 × 25 × 1 | 3 | 4 |
| 36 × 10 × 1 | 4 | 0 |
| 180 × 8 × 1 | 3 | 0 |
| 18 × 6 × 1 | 2 | 0 |
| 36 × 20 × 20 | 1 | 0 |

Of the 1,119 profiles with a map, 1,118 used a single value slice. The correction can still change brightness. It simply has no separate input axis for brightness in those profiles. Four dual-illuminant files supplied just one map, which the standard applies at either white balance. [DNG map definitions][maps] and [application rules][application]

| Look table dimensions | Explicit sRGB value encoding | Encoding tag absent | Total |
| --- | ---: | ---: | ---: |
| 90 × 16 × 16 | 2,421 | 63 | 2,484 |
| 36 × 8 × 16 | 37 | 1,414 | 1,451 |
| 36 × 16 × 16 | 0 | 354 | 354 |
| 45 × 8 × 8 | 10 | 0 | 10 |

The remaining five files had no look table. Grid dimensions alone cannot determine encoding. In SDR, the default is linear. Encoding 1 applies the sRGB transfer function to HSV value for lookup and adjustment, then decodes it. The underlying RGB primaries remain ProPhoto. HDR profiles have additional rules. [DNG encoding tags][encoding] and [dynamic range][hdr]

### Curves and exceptions

The 2,927 declared tone curves contained **7 to 256 input/output pairs**, with a median of 123. The most frequent counts were 128 pairs in 1,173 files, 96 in 512 and 123 in 382. This describes sampling density. It says nothing about contrast, black lift or the placement of a highlight shoulder. The survey did not read the coordinates.

Only 49 profiles carried a hue/saturation map, a look table and a tone curve together. A further 1,065 declared a map and a look table without a curve. A reader should treat each stage as optional. In particular, an absent profile curve leaves the application's own rendering behavior undetermined.

One profile declared a `ProfileGainTableMap2`. The 2,252 baseline exposure offsets used TIFF type 10 (signed rational). Adobe lists RATIONAL for that tag while describing a signed EV adjustment. Svelo handles both representations and rejects zero denominators. The survey measured only the stored type. [DNG baseline exposure offset][encoding]

## Implications for Svelo

1. **Keep input color spaces explicit.** A DNG color matrix maps XYZ to a camera basis. For the reverse path, follow the forward-matrix or adaptation branch specified for that camera. The [camera path](white-balance.md) now reads dual-illuminant matrices for supported RAWs. The [primary controls](../engine/src/calibration.blood) remain a separate creative adjustment in linear sRGB. [DNG camera conversion][conversion]
2. **Separate interpolation between lights from interpolation within a table.** Svelo’s [HueSatMap path](huesat.md) uses the calibration weights to blend two tables or applies a single table across both lights. It samples HSV corrections in ProPhoto coordinates before exposure. Hue wraps. Saturation is the fastest-varying index. The correction adds a hue offset and multiplies saturation and value. Svelo's [.cube path](../engine/src/cube.blood) samples output RGB with red varying fastest. [DNG mapping procedure][application]
3. **Keep processing order testable.** The profile look belongs after exposure compensation and before the profile curve. For SDR, profile tone pairs use linear coordinates and the specification recommends cubic splines. The [profile curve](../engine/src/look.blood) uses a natural spline. Svelo's [editable curves](../engine/src/curves.blood) keep their separate shape-preserving Hermite interpolation in the sRGB editing pipeline. [DNG look table][look] and [tone curve][curve]
4. **Preserve earlier edits.** Newly selected profiles enable a supported SDR calibration map automatically. [Earlier projects](project.md) keep their original input transform. [Profile rendering](profile-look.md) starts with the separate look table, tone curve and exposure offset off. HDR tables and curves remain outside the [supported camera input](camera-profile-input.md).

## Test the production reader

Run `node tests/profile-sweep.mjs "/Library/Application Support/Adobe/CameraRaw/CameraProfiles"` or supply another local folder. This second check reads the actual matrices, tables, curves and exposure offsets through Svelo’s parser. It prints aggregate statistics only.

In the installation surveyed above, the reader accepted 4,296 three-channel profiles and skipped eight four-channel profiles. All 1,119 mapped profiles parsed successfully. The sweep counted four with one table (`oneMap`), 1,115 with two (`twoMaps`) and zero warnings (`mapWarnings`). Only profiles with map tags enter the table checks. A warning means the reader kept the matrices and skipped an unsupported or malformed map.

The sweep also computed camera matrices at ten temperatures and five tints using synthetic camera gains. All 214,800 combinations produced finite matrices. The solver limited the requested white in 21,480 cases. These counts check parsing and matrix stability. [Generated color patches](huesat.md#verification) test the map calculations separately. Measuring camera accuracy still requires a known target under controlled illumination.

The [profile rendering tests](profile-look.md#verification) covered 4,266 supported looks, 2,902 curves and 2,252 offsets. The 25 profiles with HDR data retained their matrices and exposure offsets. Their HDR tables and curves were skipped.

## Reproduce the survey

Run `node tests/profile-analysis.mjs`. The default directory is `/Library/Application Support/Adobe/CameraRaw/CameraProfiles`. An optional first argument selects a different profile folder. The JSON groups counts by folder and overall. A grid suffix such as `(2)` denotes two data tags. The keys in `profilePath` give the presence of a hue/saturation map, look table and curve, respectively.

The script reads the profile header, first TIFF directory, scalar fields, grid dimensions and dynamic-range flag. It skips profile names, model strings, matrix coefficients, curve points, and table payloads. It excludes indexes, catalogs, application code, photographs and XMP files. The project contains only aggregate findings. The survey makes no claim about proprietary rendering algorithms, current application defaults or visual equivalence. [DNG profile IFD format][ifd]

[exif]: https://cipa.jp/std/documents/e/DC-X010-2017.pdf#page=18
[ifd]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=48
[maps]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=50
[curve]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=51
[look]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=57
[encoding]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=63
[hdr]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=94
[conversion]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=100
[application]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=103
