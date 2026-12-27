<div align="center">
  <img src="assets/luma.svg" width="56" alt="">
  <h1>Luma</h1>
  <p><strong>A local photo studio for the browser.</strong><br>
  Shape light, measure color and carry a look across a shoot.</p>
  <p><a href="#start-editing">Get started</a> · <a href="#looks-and-luts">LUTs</a> · <a href="docs/color-science.md">Color science</a> · <a href="docs/ROADMAP.md">Roadmap</a></p>
</div>

![Luma editing the sunrise on Mount Fitz Roy, with the RGB histogram, light adjustments and filmstrip visible](docs/images/studio.jpg)

Luma uses **Blood compiled to WebAssembly** for color calculations and **WebGL 2** for preview and tiled export. Photos, adjustments, presets and LUTs stay in your browser. The studio runs locally with the compiled engine, fonts and eight sample photos included.

## Start editing

On macOS, double-click **Open Luma.command**. On any platform with Node.js and npm, run the following from the project folder.

```sh
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/). No package installation or Blood compiler is needed to use the editor. The server listens on the loopback interface. Keep the terminal open while you work.

1. Start with **Fitz Roy** or drop photos onto the studio. The first sample has a reversible edit called *Andean light*. Imported photos start untouched. The filename menu includes photo information, copy and paste, sample visibility and removal.
2. Choose **Edit**. Click **Auto** for a starting exposure, then drag sliders or type exact values. Double-click a label to reset its control. Hold the backslash key to see the original with the current framing.
3. Press **I** and click a point. The inspector compares RGB, Lab and ΔE₀₀ before and after editing. Shift-click to move the sample. Use the eyedropper beside **Color** to neutralize a gray area.
4. Choose **Crop** to reframe, rotate, flip or straighten. In **Masks**, add up to six radial or linear gradients. Drag the handles, feather the transition or invert the selection.
5. Press **B** to find photos by filename, photographer or camera, filter by stars and apply global settings to a selection. Each target keeps its crop, masks, rating and undo history.
6. **Export** at full size or set a long edge. JPEG and PNG support print-density tags and a physical-size preview. Changing ppi alone leaves pixel dimensions unchanged. [Prepare a lab print](docs/lab-workflows.md).

| [Inspect a color](docs/images/inspector.jpg) | [Apply a saved LUT](docs/images/luts.jpg) |
| --- | --- |
| ![Inspector reading a 5 × 5 area on Fitz Roy](docs/images/inspector.jpg) | ![Three saved LUTs and the intensity control on Tokyo at night](docs/images/luts.jpg) |
| [Shape a radial mask](docs/images/masks.jpg) | [Organize a shoot](docs/images/library.jpg) |
| ![Radial mask with local adjustments on dunes](docs/images/masks.jpg) | ![Photo grid with two selected images](docs/images/library.jpg) |

[Three-way grading](docs/images/grading.jpg) · [Print export](docs/images/export.jpg) · [Mobile crop](docs/images/mobile.jpg)

## Looks and LUTs

| Goal | Use | What travels |
| --- | --- | --- |
| Keep an editable grade | **Presets → Save preset** | Global light, color, curves, calibration, LUT reference, detail and effects. Crops and masks stay with each photo. |
| Bring a look from another app | **LUTs → Import** | A text-based 3D `.cube` from 2³ to 65³, up to 32 MB. Luma applies it after global color with 0–100% intensity. Use a table intended for sRGB input. |
| Keep a reusable color transform | **LUTs → Save LUT** | A named 33³ table in this browser. Applying one replaces global color so the grade is applied once. Geometry, masks, detail and effects remain. |
| Share a look | **LUTs → Export .cube** | The current global color, including the selected LUT at its current strength. Spatial effects and local adjustments require an image export. |

You can rename LUTs. Removing a referenced LUT archives it so existing edits and presets can still render. Restore it from **Archived LUTs**. For large exposure boosts, a preset retains the exact settings while a uniform 33³ table can shift shadow tones. [See the measured difference](docs/color-accuracy.md).

## Controls worth exploring

- **Tone curve** supports a master curve and red, green and blue channels. Click to add points and double-click a point to remove it.
- **Color mixer** covers eight overlapping hue bands. Choose a band present in the photo. **Color grading** separates shadows, midtones and highlights. Hue takes effect with saturation, and Balance redistributes the three zones.
- **Calibration** changes the hue and saturation of RGB primaries in linear light. **Detail** includes noise reduction and sharpening. Increase sharpening to activate radius and edge masking. Judge fine texture and grain at 100%.
- **Clipping** can be switched on separately for shadows and highlights at the corners of the histogram. These are tonal warnings. The inspector ignores the warning colors, comparison divider and mask overlay.
- **Settings** offers five accent colors, four canvas backgrounds, reduced motion and shortcuts. The background never becomes part of the image.

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Keys | Action |
| --- | --- |
| E · R · M · P · L · H | Edit · Crop · Masks · Presets · LUTs · History |
| I or Shift-click in Edit | Pin a color sample |
| C · hold `\` · J | Split comparison · Original · Clipping warnings |
| F · G · B | Focus · Filmstrip · Library |
| ← / → · 1–5 · 0 | Previous / next · Rate · Clear rating |
| + / − | Zoom in / out |
| ⌘ O · ⌘ E | Import · Export |
| ⌘ C · ⌘ V | Copy · Paste settings |
| ⌘ Z · ⇧ ⌘ Z | Undo · Redo |
| ? | Shortcut guide |

Use Ctrl in place of ⌘ on Windows and Linux.
</details>

## Support and limits

| Area | Current support |
| --- | --- |
| Browser | WebAssembly, WebGL 2 with hardware acceleration, IndexedDB and local storage. Tested on macOS with Chrome 159 and WebKit 26. Mobile layouts have been checked in emulation. |
| Import | JPEG, PNG, WebP and AVIF through browser decoders. HEIC and HEIF require a compatible browser and OS. |
| Export | 8-bit sRGB JPEG and PNG with color identification. WebP appears when the browser can encode it. EXIF from the source is omitted. |
| Color | Rendered sRGB images. No camera RAW development, 16-bit output, HDR delivery or built-in printer ICC proofing yet. |
| Library | Original plus up to 80 history steps per photo. Editing from an earlier step replaces later steps. The studio can continue in memory when browser storage fails. |

**Keep your original files and download finished work.** IndexedDB holds the library and LUTs. Local storage holds presets and interface preferences. Reopen the same browser profile, host and port. Changing origins opens a different library. Clearing site data removes local work.

If the preview fails, check WebGL 2 and hardware acceleration. If an export runs out of memory, reduce the long edge. Tiled processing still needs a decoded source and a final output canvas. See [verification and troubleshooting](docs/validation.md).

## Development

The checked-in WebAssembly module was built with [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24), a pre-alpha toolchain. Rebuilding also needs `wasm-ld` on PATH, at `engine/.tools/bin/wasm-ld`, or through `BLOOD_WASM_LD`.

```sh
(cd engine && blood check && blood test --release && blood lint)
npm run build
npm test
node tests/color-accuracy.mjs
```

The [Blood engine](engine/src/) builds the color transform, samples curves, estimates neutral balance and computes the RGB histogram. The [GPU renderer](render/) applies it with spatial detail, masks and effects. A bounded window draws high-resolution zooms. The [test report](docs/validation.md) includes browser checks, measurements and reproduction steps.

### Research notebook

- [Color science and product decisions](docs/color-science.md) compares workflows in Adobe, Capture One, Fujifilm and darktable.
- [Camera profiles](docs/profile-analysis.md) surveys 4,304 local DCP headers and their declared processing stages.
- [Accuracy](docs/color-accuracy.md) tests exposure, neutral preservation and interpolation.
- [Paper comparison](docs/paper-comparison.md) simulates five lab profiles on 4,913 colors.
- [Roadmap](docs/ROADMAP.md) covers project portability, selective color, RAW, proofing and retouching.

### Credits

[Sample photographs and authors](assets/photos/sources.md) · [DM Sans, SIL Open Font License](assets/fonts/OFL.txt) · [Compact sRGB profile by Clinton Ingram, CC0](assets/profiles/srgb.js) · [Tool switcher inspiration by Fabian Albert](https://x.com/fabiuix/status/2136933518768795814)
