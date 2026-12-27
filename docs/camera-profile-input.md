# Dual-illuminant camera input

Luma reads the calibration matrices of a local DCP or the primary profile in a scene-referred DNG. Match the whole camera model, including any generation suffix. A failed DCP import reports an error. A missing, unsupported or damaged embedded profile leaves the normal RAW decoder available.

## What the reader accepts

- Classic TIFF byte order in either direction. DCP uses the camera profile header and DNG uses the first image directory. External files are limited to 16 MiB. The reader checks offsets against the supplied byte range and skips image strips and extra profiles. [DNG profile directories][directory]
- Two distinct calibration temperatures and two 3×3 `ColorMatrix` entries, stored in row order. These map XYZ to the reference camera. When present, both `ForwardMatrix` entries must map unit camera white to D50 within 0.01 on each component. [DNG calibration tags][matrix] and [camera conversion][conversion]
- A DNG can add three `AnalogBalance` gains and per-body `CameraCalibration` matrices. Only the matrices require an exact match between the camera and profile calibration signatures. Missing matrices default to identity. [DNG signatures][signature]
- The reader exposes `ProfileEmbedPolicy` with the specified default of 0. Use profiles you have permission to process and distribute. [DNG embedding rules][policy]

Luma keeps illuminants in file order, including reversed pairs. It uses 2856 K for standard A and 6504 K for D65. Other named sources such as flash use approximate temperatures. These values set the interpolation endpoints. The scene temperature depends on the selected white balance. [CIE standard illuminants][cie] and [DNG SDK temperature mapping][sdk]

The dual-illuminant reader uses the first two compatible calibrations. A single-light DNG can still supply a fixed XYZ-to-camera matrix for Kelvin controls. If the decoder lacks that matrix, Luma uses the available endpoint closest to D65 with its analog and per-body corrections. An imported DCP inherits eligible per-body corrections from the original DNG. The camera and profile can have different endpoint temperatures and order.

Four-channel matrices and custom illuminant spectra fall outside this path. Profile HSV maps, look tables, tone curves and baseline exposure offsets are skipped. Two profiles with different looks can therefore provide identical matrix transforms. [DNG profile processing][look]

## Verification

Run `node --test tests/camera-profile.test.js` to exercise generated DCP and DNG data, malformed inputs, model matching and calibration signatures. A separate local read-only check accepted 4,296 three-channel profiles, including 11 without forward matrices, and rejected eight four-channel profiles. This checks parsing only. The repository includes no third-party profile data. See the [profile survey](profile-analysis.md) for the directory-level analysis.

[directory]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=48
[matrix]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=32
[signature]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=47
[policy]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=52
[conversion]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=101
[look]: https://helpx.adobe.com/content/dam/help/en/camera-raw/digital-negative/jcr_content/root/content/flex/items/position/position-par/download_section_733958301/download-1/DNG_Spec_1_7_1_0.pdf#page=103
[cie]: https://cie.co.at/eilvterm/17-23-021
[sdk]: https://android.googlesource.com/platform/external/dng_sdk/%2B/52ff589c0c55941630811c5f1af165ed7c6a63e5/source/dng_camera_profile.cpp#189
