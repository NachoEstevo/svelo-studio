# Dual-illuminant camera input

Svelo reads the calibration matrices, optional HueSatMap and [rendering options](profile-look.md) of a local DCP or the primary profile in a scene-referred DNG. Match the whole camera model, including any generation suffix. A failed DCP import reports an error. A missing, unsupported or damaged embedded profile leaves the normal RAW decoder available.

## What the reader accepts

- Classic TIFF byte order in either direction. DCP uses the camera profile header and DNG uses the first image directory. External files are limited to 16 MiB. The reader checks offsets against the supplied byte range and skips image strips and extra profiles. [DNG profile directories][directory]
- Two distinct calibration temperatures and two 3×3 `ColorMatrix` entries, stored in row order. These map XYZ to the reference camera. When present, both `ForwardMatrix` entries must map unit camera white to D50 within 0.01 on each component. [DNG calibration tags][matrix] and [camera conversion][conversion]
- A DNG can add three `AnalogBalance` gains and per-body `CameraCalibration` matrices. Only the matrices require an exact match between the camera and profile calibration signatures. Missing matrices default to identity. [DNG signatures][signature]
- The reader exposes `ProfileEmbedPolicy` with the specified default of 0. Use profiles you have permission to process and distribute. [DNG embedding rules][policy]

Svelo keeps illuminants in file order, including reversed pairs. It uses 2856 K for standard A and 6504 K for D65. Other named sources such as flash use approximate temperatures. These values set the interpolation endpoints. The scene temperature depends on the selected white balance. [CIE standard illuminants][cie] and [DNG SDK temperature mapping][sdk]

The dual-illuminant reader uses the first two compatible calibrations. A single-light DNG can still supply a fixed XYZ-to-camera matrix for Kelvin controls. If the decoder lacks that matrix, Svelo uses the available endpoint closest to D65 with its analog and per-body corrections. An imported DCP inherits eligible per-body corrections from the original DNG. The camera and profile can have different endpoint temperatures and order.

## HueSatMap

A map corrects camera color in ProPhoto HSV. Each cell holds a hue shift in degrees, a saturation multiplier and a value multiplier. Saturation varies fastest, then hue, then value. The reader preserves this layout in 32-bit floats. With both `ProfileHueSatMapData1` and `ProfileHueSatMapData2`, each table follows its corresponding calibration light. A lone table in either tag applies across the full white balance range. [DNG map tags][maps] and [processing order][look]

One value slice still allows a brightness correction. It ignores `ProfileHueSatMapEncoding`. With multiple slices, the supported SDR value encodings are linear (0, the default) and sRGB (1). Svelo also reads older two-dimensional declarations and compact tables that omit the zero-saturation entries. For each omitted entry, Svelo uses the hue and saturation corrections from the next saturation step and sets the value multiplier to 1. [Value encoding][encoding], [SDK dimensions][shape], [compact tables][compact] and [neutral entries][neutral]

Svelo bounds each grid to 1–1,024 hue divisions, 2–256 saturation divisions, 1–256 value slices and 262,144 cells in total (3 MiB per table). It accepts finite shifts up to ±360° and multipliers from 0 to 32. At zero saturation, the value multiplier must equal 1. An invalid table, an unsupported encoding or an [HDR profile][range] disables the whole map and leaves the valid matrices available with a warning.

An imported DCP stays in the local browser library. Projects refer to its fingerprint and store the map switch in edit history. Embedded maps travel with their original DNG. Existing edits keep their matrix-only rendering. Reimport the exact DCP once to recover tables from an older matrix-only cache. Restoring a project checks every revision, including redo, and requests that DCP if a revision needs a missing map.

Four-channel matrices and custom illuminant spectra fall outside this path. Use [Profile rendering](profile-look.md) to enable a supported SDR color look, tone curve or exposure offset independently of calibration. Each stage has its own validation. The other stages stay available if one fails.

## Verification

Run `node --test tests/camera-profile.test.js tests/profile-map.test.js tests/local-profiles.test.js` to exercise generated DCP and DNG data, malformed inputs, model matching, calibration signatures and relinking. A separate local read-only check accepted 4,296 three-channel profiles, including 11 without forward matrices, and rejected eight four-channel profiles. All 1,119 profiles with maps parsed without warnings. Of these, 1,115 had two tables and four had a single table. Only one used multiple value slices. This checks parsing only. The repository includes no third-party profile data. See the [profile survey](profile-analysis.md) for the directory-level analysis.

[directory]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=48
[matrix]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=32
[signature]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=47
[policy]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=52
[conversion]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=101
[look]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=103
[cie]: https://cie.co.at/eilvterm/17-23-021
[sdk]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_camera_profile.cpp#189
[maps]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=50
[encoding]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=64
[range]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=94
[shape]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_shared.cpp#786
[compact]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_camera_profile.cpp#1626
[neutral]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_hue_sat_map.cpp#219
