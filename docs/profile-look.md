# Profile rendering

Open a color RAW, expand **RAW** and select a matching DCP or an embedded DNG profile. **HueSatMap** controls camera calibration. Open **Profile rendering** to compare the profile’s creative choices. When only one option is available, its switch appears directly under the camera selection.

| Option | What changes |
| --- | --- |
| **Exposure offset** | Adds the EV value shown in the row to the linear render. Your Exposure slider stays where you put it. Auto meters from the adjusted baseline. |
| **Color look** | Applies the profile’s hue, saturation and brightness corrections after exposure. Moving Exposure can change which part of a 3D table you sample. |
| **Tone curve** | Applies the profile’s contrast response. The curve in the Curves panel remains editable independently. |

Each switch starts off. Switching to another profile clears all three choices. Undo and redo restore them together with the profile. Reimport an older cached DCP once to read any missing stages. Reimporting the same file keeps your switches. **Before** keeps the original camera calibration.

The switches travel in the photo’s project history. Copying settings and applying presets leave the receiving photo’s camera profile and switches alone. A sidecar stores the external profile name and fingerprint. Keep that DCP for relinking in another browser. An embedded profile stays with the original DNG.

## How the stages work

1. Svelo applies the [camera matrix and HueSatMap](huesat.md) at the chosen white point. The [Blood meter](../engine/src/meter.blood) and renderer add the optional `BaselineExposureOffset` to the existing RAW exposure. The offset is independent of the user’s ±5 EV slider range. Sensor clipping is measured on the original camera channels. The over-white guide includes both exposure terms and precedes the creative look. The DNG specification describes the offset relative to the source baseline. Svelo retains its existing green-anchored source scale and applies the profile’s adjustment once. [DNG 1.7.1, page 63][offset]
2. After exposure, local light and saturation adjustments, the [WebGL renderer](../render/profile-look.js) converts linear Display P3 to linear ProPhoto D50. A single `ProfileLookTable` uses the same HSV interpolation as a camera map. For encoding 1, only the value axis uses sRGB encoding, including value scaling. The table stays fixed as the white point changes. [DNG look table][look] and [value encoding][offset]
3. [Blood](../engine/src/look.blood) fits a natural cubic spline to `ProfileToneCurve` in double precision. It samples 16,384 points with denser spacing near black. For each pixel the renderer maps the largest and smallest ProPhoto channels and interpolates the remaining channel at its original relative position. This preserves hue for a rising curve. The table is reused across white balance, exposure and slider edits. [DNG curve][tone], [Adobe SDK spline][spline] and [RGB tone application][rgb]
4. Svelo preserves signed residuals and normalizes above-white channels for the bounded SDR operations. It restores their scale before applying the Light sliders, highlight roll-off and gamut adjustment. The separate sRGB grade, editable curves and any `.cube` follow. This is Svelo’s rendering of the supported DNG stages. Camera Raw and Lightroom can apply additional processing.

## Reader limits

The [reader](../lib/profile-look.js) checks each stage separately. A malformed stage leaves the others available. HDR tables and curves are skipped. Svelo accepts one look table within the [camera map grid limits](camera-profile-input.md#huesatmap). The creative table allows saturation multipliers through 64 because one measured SDR table exceeded 52. Output saturation remains bounded to the unit interval.

An SDR curve must contain 2–8,192 pairs of finite float32 coordinates in the unit square. The upper limit accommodates dense curves in RawTherapee 5.12 profiles. The first pair is black and the input coordinates increase strictly. DNG specifies a final point at (1, 1). In 101 local files the last input lay between 0.961 and 0.993 with output 1. Svelo accepts a full-white endpoint from 0.95 through 1 and holds that value through the remaining interval. It accepts signed or unsigned rational offsets within ±10 EV, with a nonzero denominator.

## Verification

- Run `node --test tests/profile-look*.test.js` for generated DCP and DNG inputs, malformed tags, project relinking, natural spline values, hue preservation, exposure limits, metering and independent table encodings. Run `cd engine && blood test --release` for the native arithmetic tests.
- Run the [browser fixture](http://127.0.0.1:4173/tests/profile-look.html) with the local server. Chrome 159 and WebKit 26 each compared 15 patches across six settings with the Blood reference. The maximum Display P3 PNG16 difference was one code value out of 65,535. Before, native zoom, sRGB export and restoring the original pixels also passed.
- On December 27, 2026, the [local sweep](profile-analysis.md#test-the-production-reader) accepted 4,296 three-channel profiles. It exercised 4,266 SDR looks, including 2,443 with sRGB value encoding, 2,902 curves and 2,252 exposure offsets. All 30,072 generated camera samples returned finite values. Across 337,353 authored knots the largest absolute difference between the sampled response and the knot output was 0.00000664 in linear units. These results check numerical behavior. They do not measure sensor accuracy.
- Local UI checks in both browsers used six RAW files spanning ISO 160–8000 from the Sony ILCE-7C, Canon EOS 6D, Nikon D810 and D40, and Fujifilm X-T4 and X-T1. Each available switch changed the preview. Undo, redo and switching profiles passed on all six. A reload and repeat import preserved the Sony edit. The repository contains no camera vendor profiles or photographs from these tests.

[offset]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=63
[look]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=57
[tone]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=51
[spline]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_spline.cpp#57
[rgb]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_reference.cpp#1868
