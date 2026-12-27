# Preview in Display P3

Use the **sRGB** or **P3** control below the photo, beside the rating and comparison tools. It shows the active canvas color space. The same choices are available under **Studio settings → Preview color space**.

| Choice | What happens |
| --- | --- |
| Auto | Svelo chooses P3 when the browser reports a wide display and passes the canvas color test. Moving the window between displays can change this choice. |
| sRGB | Check the image in the narrower delivery space. This is useful for an sRGB print workflow. |
| Display P3 | Request a P3 canvas even if the screen reports a smaller gamut. Settings show a warning in that case. If WebGL fails the color test, Svelo stays in sRGB. |

The choice stays in this browser. It does not change the photo’s history, the output profile or the original file. To deliver a P3 image, choose **PNG · 16-bit** and **Display P3** in Export. Switch the preview to sRGB when preparing an sRGB file.

[Scene-linear RAW development](scene-input.md) can retain colors that would be lost in a narrower rendering. Converting a previously rendered sRGB photo to a P3 canvas cannot recreate missing color. [Print proofs](proof.md) still use an sRGB simulation. The preview is SDR. The P3 badge describes the canvas. Monitor calibration and panel bit depth still depend on the hardware and operating system.

## Inspect a color

Hover over the photo to see the RGB codes under the histogram. In sRGB, Svelo also shows a hex value. In P3, it labels the three channel values **Display P3** because a CSS hex value would imply sRGB. The live picker and inspector swatches use the active preview space.

Press **I** and click to pin a 5 × 5 sample. The inspector converts its before and after samples to CIELAB using the matching [D65 color matrix](https://www.w3.org/TR/css-color-4/#color-conversion-code) for sRGB or Display P3, then computes ΔE₀₀. Switching the preview updates both readings. The same physical color can have different RGB numbers in each space. Eight-bit rounding can produce small differences in the reported Lab numbers, and colors outside sRGB can change more.

### Reopening a rendered P3 image

On fresh imports, Svelo recognizes Display P3 colorants and transfer curves in supported JPEG, PNG and WebP profiles, and checks PNG cICP metadata. [Metadata reads](../lib/p3-input.js) start at 16 KiB and are limited to 512 KiB. The browser must support P3 Canvas2D. Unsupported or unrecognized profiles follow the standard browser conversion path. P3 image uploads use explicit channel values so the default WebGL unpack conversion cannot narrow the gamut.

The decoded raster path uses 8-bit Canvas2D samples, even for a 16-bit PNG input. To retain original precision and exposure latitude, keep the [RAW project](project.md) or original and sidecar. Rendering an existing photo into P3 preserves its available colors. It cannot restore missing channels.

## What Svelo verifies

The [display helper](../render/display.js) checks two things separately. The [color-gamut media query](https://www.w3.org/TR/mediaqueries-5/#color-gamut) indicates approximate screen support. The [WebGL drawing buffer](https://registry.khronos.org/webgl/specs/latest/1.0/) must also present the requested color correctly.

A temporary 8 × 8 WebGL surface renders a patch with channel values 102, 178 and 77. When the surface is Display P3, an sRGB canvas should read approximately 71, 180 and 59. Switching the drawing buffer back to sRGB should recover the original values. The check allows three levels per channel and releases its temporary context. It runs at preview startup and after context recovery. Sliders do not run the probe.

Open [the test page](http://127.0.0.1:4173/tests/display.html) with Svelo running. The middle WebGL swatch should match the CSS reference for the active space. The page reports any fallback. Run `node --test tests/display.test.js` to exercise screen changes, unsupported surfaces and recovery.

On macOS, headless Chrome 159 and WebKit 26 both passed the canvas check. In compositor screenshots the P3 swatch matched the CSS Display P3 reference exactly at the measured center pixel. Chrome reported an sRGB screen and WebKit reported P3, so Auto chose different targets. Explicit P3, switching back to sRGB and context recovery worked in both engines. These tests verify browser color handling. Checking the physical display still requires an instrument and a known profile.
