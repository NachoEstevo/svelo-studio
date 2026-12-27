# Color spaces for photographic LUTs

Choose **LUTs → Import** and select the space the creator used to build the table. The choice applies to both input and output. Use **Display P3** for a Display P3 grade even when viewing it on an sRGB screen. For an untagged photographic LUT, Svelo suggests **sRGB**. Confirm the choice with the creator when possible. Log footage, linear scene data, DCI-P3, HDR and conversions between two different spaces need a separate transform.

| Task | What happens |
| --- | --- |
| Import and apply | The original 2³–65³ grid runs after global color and before sky replacement, Point Color and monochrome. Adjust intensity from 0 to 100%. |
| Save LUT | Save a 33³ grade in this browser. Applying it replaces global color to avoid doubling the edits. |
| Export .cube | Write a 33³ file in the selected space, including the active LUT at its current strength. For another editor, choose the same input and output space there. |
| Keep the exact edit | Save a [project](project.md) with the original grids, history and settings. Use a preset for editable global controls. |

Saving and exporting default to the current working gamut. They include unmasked Point Color samples and monochrome. Geometry, retouching, local adjustments, sky replacement, spatial effects, detail and print simulation stay out of a portable table. For a [scene-linear RAW](scene-input.md), development and camera rendering also stay with the photograph. A 33³ grid approximates strong, narrow or nonlinear edits, including [large exposure boosts](color-accuracy.md).

## File compatibility

The Cube 1.0 keywords describe grid size, title and numeric domain. There is no standard keyword for RGB primaries. Comment lines can carry additional information. [Adobe Cube LUT Specification 1.0, sections 5–7](https://kono.phpage.fr/images/a/a1/Adobe-cube-lut-specification-1.0.pdf)

Svelo writes a single header comment, `# SVELO_COLOR_SPACE srgb` or `# SVELO_COLOR_SPACE display-p3`. The grid itself uses regular red-fastest RGB triples. A reader such as [OpenColorIO's Iridas Cube implementation](https://github.com/AcademySoftwareFoundation/OpenColorIO/blob/main/src/OpenColorIO/fileformats/FileFormatIridasCube.cpp) skips comment lines. The receiving application may therefore need a manual color space selection. Svelo leaves titles and filenames out of that decision.

**Legacy** marks an older library or project table without a space. It keeps the original Blood composition and export behavior. Import the original file again to assign an explicit space to a separate copy. Changing the display mode has no effect on the interpretation of a table.

## Rendering and precision

Display P3 and sRGB share a D65 white point and the sRGB transfer curve. Svelo changes primaries in linear light, then samples the table in encoded RGB. [W3C Display P3 definition](https://www.w3.org/TR/css-color-4/#predefined-display-p3) and [conversion matrices](https://www.w3.org/TR/css-color-4/#color-conversion-code)

- On a wide photo with an sRGB table, the renderer samples the bounded sRGB projection. It transforms the linear change back into P3 and adds it to the original. This retains color beyond sRGB. If a result falls outside P3, the renderer contracts chroma toward an equal-luminance neutral.
- A P3 table can produce colors beyond sRGB from an sRGB image. Use a Display P3 TIFF16 or PNG16 to retain that range. **Before**, range masks and the monochrome channel weights keep the source interpretation. Point Color reads the edited base in its current gamut and keeps each sample's original space. Soft proofing uses the selected proof input. The RAW exposure meter runs before the creative grade.
- The [GPU path](../render/cube.js) keeps one native-size float grid. Intensity changes update a uniform. Preview uses filtered sampling when available. High-precision export and the fallback path interpolate eight samples directly. Each channel honors its own input domain. A zero-strength table or identity grid leaves the working gamut unchanged.

## Reproduce

Run `node --test tests/cube-space.test.js` for header and compatibility checks. Start `npm start`, then open [LUT color spaces](http://127.0.0.1:4173/tests/cube-space.html) for saturated patches, identity grids, Point Color, range masks, the printer input, RAW metering, a 65³ grid with alternating knots, and TIFF16 and PNG16 readback.

For the optional camera comparison, run `node tests/recovery-check.mjs /tmp/svelo-lut-raw cc0` and choose the four files below in **Optional RAW check**. The [source manifest](recovery-check/inputs.js) records original URLs and SHA-256 digests for the public [raw.pixls.us](https://raw.pixls.us/#repo) files.

These results use a 1,024-pixel longest edge and Display P3 TIFF16, with exposure −0.5 EV and roll-off 60. First, a native 65³ red/blue swap was compared to swapping the developed TIFF channels. Then a curve, three-way grade and 15% swap were saved as a uniform 33³ table, reloaded and compared with the original adjustments. Error is absolute per-channel code difference on a 0–65,535 scale. Chrome and WebKit agreed on these measurements.

| File | Camera | RGB samples | Native swap max | Saved grade mean | Saved grade max |
| --- | --- | ---: | ---: | ---: | ---: |
| 1192.RAF | Fujifilm X-T10 | 2,101,248 | 0 | 7.073 | 502 |
| 898.NEF | Nikon D750 | 2,101,248 | 0 | 16.262 | 215 |
| 2415.ARW | Sony ILCE-7M3 | 2,101,248 | 0 | 4.079 | 52 |
| 1993.ORF | Olympus E-M1 Mark II | 2,347,008 | 0 | 5.863 | 344 |

The largest saved-grade difference was about 1.95 codes on an 8-bit scale. These checks measure numerical agreement for one grade and four photographs. They do not establish a perceptual tolerance or validate the physical gamut of a monitor.
