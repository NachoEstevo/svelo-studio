# Verification and performance

Results from a local Apple M4 Pro on December 26–28, 2026. The reference run used Node.js 26, Blood 0.0.24, Chrome 159 and WebKit 26. Browser checks used isolated profiles. A WebKit run alone cannot establish compatibility with a particular Safari or iOS release.

## Run the checks

| Command or page | What it verifies |
| --- | --- |
| `(cd engine && blood check && blood test --release && blood lint)` | Type check, 27 native tests and lint. The reference build passed with zero findings. |
| `npm run build` | Rebuilds the 84,300-byte WebAssembly binary with Blood and wasm-ld. The reference rebuild matched the committed file. |
| `npm test` | 346 Node tests, followed by the compiled engine checks. Includes portrait edges, layer history, clipping, noise estimates, crop and mask transforms, Lab, CIEDE2000, export metadata, 56 global color controls and 96 tone ramps. |
| `node tests/color-accuracy.mjs` | Compares an RGB16F interpolation model to an independent exposure reference. [Results and assumptions](color-accuracy.md). |
| [Renderer and 24 MP benchmark](http://127.0.0.1:4173/tests/renderer.html?stress) | Geometry, alpha, split view, sample readings, overlays, masks, detail, supported encoders, seams, zoom versus export, and timings. |
| [Verify X-Trans](http://127.0.0.1:4173/tests/raw-performance.html) | Select **Verify X-Trans** and choose a local RAF. Compare the preview, refined frame, direct development and serial reference at native and Fit resolution. |
| [Portrait comparison](http://127.0.0.1:4173/tests/portrait.html) | Inspect [six native RAW samples](portrait-raw.md) with sharpening off. Compare the v6 and v7 noise filters and isolate Point Color's effect on local lightness and color. |
| [Multiscale checks](http://127.0.0.1:4173/tests/multiscale.html) | Compare correlated noise, strands, fabric and skin texture against a clean reference. [Inspect native camera crops](high-iso.md). |
| [Adaptive detail](http://127.0.0.1:4173/tests/raw-detail.html?bench=1) | Test noise reduction, stripe and edge contrast, the sharpening mask, native zoom, tiled output and draw times. [Measurements and camera files](raw-detail.md). |
| [HueSatMap](http://127.0.0.1:4173/tests/huesat.html) | Compare GPU output with Blood on dual 2D and 3D tables, white balance, masks, extended highlights, tiled P3 export and the original frame. |
| [Library checks](http://127.0.0.1:4173/tests/library.html) | Checks include DCP relinking, file retention, LUT naming and archival, thumbnail recovery, undo, history branching and storage fallback. Uses a temporary database. |
| [Point Color](http://127.0.0.1:4173/tests/points.html) | Skin uniformity, lightness, hue wrap, independent samples, mask scope, monochrome and LUTs. |
| [RAW and PNG](http://127.0.0.1:4173/tests/raw.html) | Generated DNG, library reload, malformed inputs, precision through the GPU, P3 gamut and PNG metadata. |
| [Scene rendering](http://127.0.0.1:4173/tests/scene.html) | Extended input, local light, highlight handling, Blood reference, wide samples, tagged reimport and export. |
| [Reconstruction](http://127.0.0.1:4173/tests/reconstruct.html) | Saturated channel estimation, edge rejection, confidence, processing order and tile margins. |
| [P3 display](http://127.0.0.1:4173/tests/display.html) | WebGL presentation, forced gamut switching, screen reporting and fallback. |
| [Selection](http://127.0.0.1:4173/tests/subject.html) | Skyline coverage, ground exclusion, an interactive subject mask and its saved image. |
| [Sky comparison on camera files](http://127.0.0.1:4173/tests/sky-raw.html) | Compare exposure guides using your own files or [44 known originals](masks/sky-raw.md), including [snow, distant birds and foliage](masks/sky-raw-samples.md). |
| [Selection accuracy](http://127.0.0.1:4173/tests/mask-corpus.html) | Prepare the [four photo sets](masks/README.md) separately. Evaluate foreground spill, false positives, boundary accuracy and click versus box prompts. |
| [Optics and repair](http://127.0.0.1:4173/tests/optics.html) | Source pins across tiles, channel shifts, zoom, tile edges and export. |
| [Patch](http://127.0.0.1:4173/tests/patch.html) | Freehand and straight repairs, blending across edges and the [limits of automatic wire removal](optics.md). |

Run `npm start` before opening the browser checks. All completed on Chrome and WebKit. The renderer page also simulates context loss when the browser exposes the test extension. For a lighter check, omit `?stress` from the renderer URL.

## Automated browser checks

With the studio running, use a separate Playwright installation with Chrome and Playwright WebKit available. Set `PLAYWRIGHT` to the absolute module path if Node cannot resolve it, and set `PORT` if you changed the studio port. These checks use fresh contexts. They do not read your library or require the public camera files.

```sh
node tests/browser-suite.mjs chrome webkit --stress
node tests/subject-input.mjs
node tests/brush-input.mjs
node tests/patch-input.mjs
node tests/gesture-input.mjs
node tests/storage-leave.mjs
node tests/examples.mjs
node tests/controls.mjs
node tests/palette.mjs
node tests/compose-groups.mjs
node tests/compose-context.mjs
node tests/compose-smart-text.mjs
node tests/compose-text-mask-render.mjs
node tests/compose-p3.mjs
node tests/compose-png-background.mjs
node tests/compose-psd.mjs
node tests/linear-raw.mjs
node tests/compose-linked.mjs
node tests/compose-repair.mjs
node tests/compose-deep.mjs
node tests/compose-deep.mjs webkit
node tests/compose-ui.mjs
node tests/compose-type.mjs
node tests/compose-cutout.mjs
node tests/compose-rapid-paint.mjs
```

The [Compose checks](compose.md#reproduce-the-browser-checks) open independent copies, export cutouts, reopen projects and exercise conflicting saves. The paint check pauses a 12 MP PNG encoder while ten strokes arrive, then verifies alpha after undo, redo, export and reload. The [portrait measurements](compose-matte.md) include examples of failures and background warnings.

The control test measures icon and label centers, checks the space beside visible selectors and verifies that keyboard navigation leaves the layer in place. It covers 320, 390 and 1,440 CSS pixels. Supported desktop browsers use the [styled menus](images/controls.jpg). Touch and other browsers use their system picker.

The stress run passed 32 pages in both Chrome and WebKit, including the [layer compositor](compose-render.md), a 24 MP render, 16 overlapping 128-point repairs, color checks, ZIP delivery and project storage. The input checks drive selection boxes, long brush histories, Patch, interrupted gestures and a reload during an outstanding IndexedDB transaction. The [example check](examples/README.md) compares every exported pixel of each of five photos opened two ways in each browser. All 20 comparisons matched within their browser.

## RAW performance

The [local benchmark](http://127.0.0.1:4173/tests/raw-performance.html) accepts one camera file and leaves the library untouched. Repeat the relevant modes with the same file. The legacy option exercises the earlier input process in the current build. For the recorded comparison we used the previous renderer at `d3a2e5d` and the linear renderer at `e3ca719` on the same Mac.

The Canon 5D Mark III [test CR2](scene-input.md#reproduction-and-observations) is 5796 × 3870. The preview was 2560 × 1709 with a 1280 × 800 native viewport. Each browser ran three alternating pairs of legacy and scene-linear measurements. The table shows the median across runs of the individual p50 and p95 measurements in milliseconds. Decode and first render are single timings per run. First render includes decode, creating the reduced source, uploading to WebGL and reading a histogram. Renderer setup and UI loading are excluded.

| Work | Chrome legacy | Chrome linear | WebKit legacy | WebKit linear |
| --- | ---: | ---: | ---: | ---: |
| Worker decode | 1508.8 | 1504.6 | 1153 | 1143 |
| First render including decode | 1537.8 | 1522.3 | 1199 | 1160 |
| Exposure | 2.7 / 3.0 | 1.3 / 1.8 | 3 / 3 | 1 / 2 |
| Exposure with edits | 4.6 / 5.5 | 3.4 / 4.1 | 5 / 6 | 4 / 4 |
| Native zoom with edits | 3.4 / 3.6 | 2.3 / 2.7 | 3 / 4 | 2 / 3 |

Each edit loop uses 10 warm-ups and 60 synchronous renders including histogram readback. Additional edits are temperature, contrast, highlights, shadows, saturation, texture, clarity and sharpening. The loop excludes browser layout, presentation, pointer events and the separately throttled RAW meter. The reference run used sRGB presentation for both processes. Decoder differences of a few milliseconds can reflect normal variability. The separate [X-T4 tests](fuji.md) compare direct three-pass development with the original serial implementation. Parallel development took 2.30 seconds in Chrome and 2.29 seconds in WebKit on the 26 MP RAF.

The Node benchmark measured 1,000 exposure plans at 0.36 ms, a five-control gain table at 0.11 ms and one 65,536-sample light reading at 1.40 ms, all medians. Exposure drags reuse the tone table. In the editor a changed meter reading is calculated on the throttled histogram update. Auto uses the same meter.

### Color and project checks

- [White balance](white-balance.md) passed a 1,001-point spectral comparison. On a separate read-only sweep of 4,296 local RGB camera profiles, 50 combinations of temperature and tint per profile produced finite transforms. The physical white limit was active for 21,480 of 214,800 combinations. Reproduce the [sweep](../tests/profile-sweep.mjs) with `node tests/profile-sweep.mjs /path/to/camera-profiles`. Eight four-channel profiles were excluded. The [HueSatMap survey](profile-analysis.md#test-the-production-reader) counted 1,115 pairs and four single maps without warnings. These are numerical checks, independent of physical camera accuracy.
- Canon and Fuji tests used matching external DCP files. Chrome and WebKit rejected an incorrect camera profile, restored a matching project with its Kelvin, tint and reconstruction values and successfully relinked a missing DCP. On the X-T4, two P3 PNG16 exports requested during and after development matched within each browser.

- A signed camera matrix and a synthetic DNG covered both negative and above-white color. The green reference returned P3 16-bit codes 22886, 59396 and 22882 on both browsers with roll-off at zero. The rendered P3 patch and its edited export matched within one display level. Reopening the P3 PNG preserved the out-of-sRGB green within one 8-bit level.
- Importing a Canon CR2 and exporting a 2048-pixel P3 PNG started one RAW worker. Both browsers retained the tone controls and process on reopening a project. Opening a version 1 project from the previous checkout and developing a separate linear copy preserved the original sampled area in the older edit.
- The [P3 check](display.md) verifies browser behavior. The test has no measurement of the physical monitor, HDR or print accuracy.

## Synthetic timing snapshot

The benchmark enlarges the first sample to 6000 × 4000. It uses a 2304 × 1536 preview and a 1280 × 800 viewport for the native zoom case. The zoom buffer measured 1472 × 1024, including margin. Each step updates exposure and reads a histogram, with 5 warm-ups then 40 timed iterations. Values are median / 95th percentile in milliseconds.

| Workload | Chrome | WebKit |
| --- | ---: | ---: |
| Exposure | 2.80 / 3.10 | 3.00 / 4.00 |
| Exposure with effects and a mask | 4.60 / 5.30 | 5.00 / 5.00 |
| 100% zoom with effects and a mask | 3.30 / 3.50 | 3.00 / 4.00 |
| Single 24 MP JPEG export at quality 94% | 259.80 | 362.00 |

The export timing covers rendering and encoding. It excludes metadata tagging and writing to disk. The preview test excludes decoding, pointer events, layout and presentation to the display. The image is a synthetic workload made from a JPEG. Do not infer end-to-end frame rate or RAW throughput.

A separate import experiment used a 6000 × 4000 JPEG of about 9.5 MiB, a test library with 1,000 entries and five runs in Chrome. Reusing the first decoded image took the median import through first decode from 246.2 ms to 151.3 ms. This excludes GPU upload and display. Treat this as a development comparison under one workload.

## Camera, proof and recovery checks

- The [RAW tests](raw.md#verification) include a Canon EOS 5D Mark III CR2 and a generated DNG. In both engines, opening the Canon original, zooming, exporting a 2048-pixel long-edge PNG in Display P3 and reopening the library succeeded. The P3 test chart contains a green patch that would clip in sRGB.
- Chrome also opened and reloaded three [raw.pixls.us](https://raw.pixls.us/) originals. In the earlier process, a single import took about 1.6 seconds for Sony ILCE-7M3 ARW 2415, 1.9 seconds for Nikon D750 NEF 898 and 13.1 seconds for Fujifilm X-T4 RAF 3914. These are observations for individual files. Camera support varies by compression and shooting mode.
- [Proof tests](proof.md#implementation-and-validation) compared local ICC transforms against an independent reference. The output PNG for the test edit was byte-identical with proofing enabled and disabled. Physical prints were not measured.
- In isolated Chrome and WebKit profiles, opening a [portable project](project.md#verification) recovered its rendered preview. Deleting an adjusted Sky mask, reloading, then undoing restored the same sampled sky pixels. Stopping a two-file import during RAW development kept the first file and skipped the second.
- In the running editor, forcing WebGL loss and restoration preserved a 16 × 16 pixel patch in both browsers. Changing exposure afterward produced new pixels. A real device reset can still fail to return the graphics context.

## Interaction checks

Use a fresh browser profile with sample photos for these steps. The editor saves changes automatically.

- **Controls.** On a color chart, change all three controls in each of the eight mixer bands. Use a textured photo for edge masking, radius and sharpening. Increase saturation before changing a grading hue. Give the three zones different colors before changing Balance. Test the white balance picker on a neutral midtone. Enter a decimal value, undo, redo and double-click a slider label.
- **Portrait.** Press **D**, choose **Skin** and try the sample portrait. Sample a cheek and choose **Limit to face**. Toggle the range with **O**, undo and redo the mask, then use **M** to inspect it. Save a project, reopen a copy and check the correction. Test a six-point preset on a photo with a local sample. The editor should warn and keep all existing edits.
- **Inspection.** Pin a patch with Shift-click. Reset the image and check for zero ΔE₀₀, then raise exposure. Switch clipping and comparison on and off. The sampled pair must exclude decorative overlays. A partly transparent area with no opaque sample should give a message. A crop or photo change clears the pin.
- **Comparison and masks.** Zoom to 300%, pan and press C. The handle should start in the visible center. Create a radial mask, enable its overlay, then hide the mask. The red overlay should disappear. Undo while a checkbox has focus. Switch tools by keyboard.
- **LUTs.** Try malformed input and a known red/blue swap cube. Vary intensity, save the result, rename it, archive an in-use entry and reopen it. Export and reimport the cube. Compare an ordinary saved grade to its original and test a strong positive exposure separately.
- **Library.** Rate two photos, give one a crop and a mask, then select both as sync targets. Hide one via search. Confirm both names remain in the review dialog. Cancel, apply, then undo on only one target. Reload immediately and after thumbnail generation. Verify the original, stars, edits and derived thumbnail.
- **Export.** Compare dimensions with the dialog and inspect the files in a second application. In the reference run, macOS recognized sRGB and 300 ppi on a 1919 × 1919 JPEG and sRGB and 360 ppi on a 1024 × 1024 PNG. File tests also compare compressed pixel streams before and after metadata insertion.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The studio appears empty after restarting | Use the same browser profile and exact origin. `localhost`, `127.0.0.1` and alternate ports have separate storage. Avoid clearing browser data. |
| The library reports unavailable storage | Export finished work before closing the tab. Check free space and permissions for site data. Another tab can block an IndexedDB upgrade. |
| A very large photo fails to export | Try a smaller long edge. A browser may run out of memory when decoding the original or allocating the output canvas even with a tiled GPU pass. |
| A LUT looks washed out or clips highlights | Match the [LUT encoding](cube-spaces.md) to sRGB or Display P3. Log, scene-linear and camera-specific transforms require the correct input encoding. Check that the grade has been applied only once. |
| A print differs from the display | Check the delivery tag, exact product, proofing intent and lab correction settings. Use the [lab workflow](lab-workflows.md) and a physical print under controlled light. |

The [browser matrix](browser-check/README.md) covers Chrome, Brave, Playwright Firefox and WebKit, plus emulated Pixel 5 and iPhone 13 layouts. Safari in the iOS Simulator reached file creation. The installed macOS Safari had remote automation disabled. Physical touchscreens, mobile memory limits, native file saving and calibrated display output still need separate checks.
