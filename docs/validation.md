# Verification and performance

Results from a local Apple M4 Pro on December 26, 2026. The reference run used Node.js 26, Blood 0.0.24, Chrome 159 and WebKit 26. Browser checks used isolated profiles. A WebKit run alone cannot establish compatibility with a particular Safari or iOS release.

## Run the checks

| Command or page | What it verifies |
| --- | --- |
| `(cd engine && blood check && blood test --release && blood lint)` | Type check, 8 native tests and lint. The reference build passed with zero findings. |
| `npm run build` | Rebuilds the 29,472-byte WebAssembly binary with Blood and wasm-ld. The reference rebuild matched the committed file. |
| `npm test` | 27 Node tests, followed by the compiled engine checks. Includes crop and mask transforms, history, Lab, CIEDE2000, export metadata, 56 global color controls and 96 tone ramps. |
| `node tests/color-accuracy.mjs` | Compares an RGB16F interpolation model to an independent exposure reference. [Results and assumptions](color-accuracy.md). |
| [Renderer and 24 MP benchmark](http://127.0.0.1:4173/tests/renderer.html?stress) | Geometry, alpha, split view, sample readings, overlays, masks, detail, supported encoders, seams, zoom versus export, and timings. |
| [Library checks](http://127.0.0.1:4173/tests/library.html) | 20 checks including file retention, LUT naming and archival, thumbnail recovery, undo, history branching and storage fallback. Uses a temporary database. |

Run `npm start` before opening the two browser pages. Both completed on Chrome and WebKit. For a lighter check, omit `?stress` from the renderer URL.

## Timing snapshot

The benchmark enlarges the first sample to 6000 × 4000. It uses a 2304 × 1536 preview and a 1280 × 800 viewport for the native zoom case. The zoom buffer measured 1472 × 1024, including margin. Each step updates exposure and reads a histogram, with 5 warm-ups then 40 timed iterations. Values are median / 95th percentile in milliseconds.

| Workload | Chrome | WebKit |
| --- | ---: | ---: |
| Exposure | 2.60 / 2.80 | 3.00 / 3.00 |
| Exposure with effects and a mask | 4.20 / 5.10 | 4.00 / 5.00 |
| 100% zoom with effects and a mask | 3.20 / 3.30 | 3.00 / 4.00 |
| Single 24 MP JPEG export at quality 94% | 237.90 | 341.00 |

The export timing covers rendering and encoding. It excludes metadata tagging and writing to disk. The preview test excludes decoding, pointer events, layout and presentation to the display. The image is a synthetic workload made from a JPEG. Do not infer end-to-end frame rate or RAW throughput.

A separate import experiment used a 6000 × 4000 JPEG of about 9.5 MiB, a test library with 1,000 entries and five runs in Chrome. Reusing the first decoded image took the median import through first decode from 246.2 ms to 151.3 ms. This excludes GPU upload and display. Treat this as a development comparison under one workload.

## Interaction checks

Use a fresh browser profile with sample photos for these steps. The editor saves changes automatically.

- **Controls.** On a color chart, change all three controls in each of the eight mixer bands. Use a textured photo for edge masking, radius and sharpening. Increase saturation before changing a grading hue. Give the three zones different colors before changing Balance. Test the white balance picker on a neutral midtone. Enter a decimal value, undo, redo and double-click a slider label.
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
| A LUT looks washed out or clips highlights | Verify the table expects sRGB. Log, scene-linear and camera-specific transforms require the correct input encoding. Check that the grade has been applied only once. |
| A print differs from the display | Check the delivery tag, exact product, proofing intent and lab correction settings. Use the [lab workflow](lab-workflows.md) and a physical print under controlled light. |

Still to validate on representative hardware are Firefox, physical iOS and Android devices, memory-limited sessions, display calibration and recovery from a lost WebGL context.
