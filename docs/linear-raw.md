# Linear HDR from a RAW file

Open a current scene-linear RAW photo in **Develop**. Choose **Export → OpenEXR · 32-bit linear RAW**. Pick the primaries your next application expects. Svelo writes linear sRGB (Rec. 709 primaries) or linear P3, with a D65 white point in both cases. The dialog shows an approximate file size before download.

Use this file as input for HDR grading, compositing or scene-referred calculations. Select the matching linear input in the receiving application. A viewer that assumes a display transfer can show a dark picture or clip bright areas. The browser preview remains SDR. For a picture with the complete Develop look, choose 16-bit PNG or TIFF.

## What travels with the pixels

- The full sensor development includes demosaicing, the camera color matrix, selected white balance, channel calibration and exposure. Profile matrices and the optional profile exposure offset apply. A +1 EV change doubles the scene values.
- The crop, rotation, mirrors and straighten angle determine the final framing. Fractional sampling uses bilinear interpolation in camera space. Output uses the full pixel dimensions of the crop.
- This handoff precedes highlight reconstruction, roll-off, HueSatMap, profile looks, tone curves, local edits, optical corrections, patching, denoising, sharpening and other creative effects. It keeps negative and above-white RGB. Saturated sensor sites still have finite information.
- A file carries three 32-bit floating-point channels, uncompressed, with no alpha, location data or camera metadata. The limit is 64 megapixels. Budget about 12 bytes per pixel plus row headers. A 24 MP file needs about 275 MiB. Available memory can limit exports on mobile devices.

## Implementation and checks

Blood builds the same signed camera transform as the scene shader. A second [Blood function](../engine/src/linear.blood) samples a bounded part of the RAW, applies this transform and writes planar B, G and R. The [scanline writer](../lib/exr.js) follows the [OpenEXR specification](https://openexr.com/en/latest/OpenEXRFileLayout.html). Svelo assembles small bands and yields to the interface between batches. The original camera frame stays available for editing.

Run `node --test tests/linear-raw.test.js` for channel order, signed primaries, profile coordinates, tile boundaries, rotation, crop, cancellation and proxy rejection. With the local server running, `node tests/linear-raw.mjs` tests the actual export dialog using a generated DNG. An optional file argument selects a local RAW. When FFmpeg is on the path the test also decodes every sample independently.

A local +2 EV export of the Fujifilm X-H1 concert RAF in linear P3 produced 4,028 × 6,032 pixels and 291,659,668 bytes in both Chrome 159 and WebKit 26. FFmpeg measured a minimum of −0.414974 and a maximum of 8.123527 in each. Timings from Download to a local file were 2.13 s and 2.01 s on an Apple M4 Pro after import. These values describe a particular exposure and scene.
