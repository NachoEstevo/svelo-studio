# Perspective in local object removal

Open **Retouch → Remove in Compose** in Develop. In Compose, choose **Retouch → Remove**. Draw a tight box around the distraction and use **Add** for any shadow. Keep the edges of the structure visible on both sides. Choose **Preview → Generate**, then compare **Before** and **After** at 100%. **Apply** puts the repair on a separate layer.

The local model and the object detector are unchanged. The repair uses visible edges to guide perspective. It can still invent a window, break a crossing stripe or turn a sign into a smear. Refine the mask first. For a long cable across several surfaces, try shorter sections with Patch.

## How geometry guides the fill

1. [Blood blends patches](../../engine/src/blend.blood) into the model prediction at the photo's native resolution. A donor must be entirely outside the mask and its feather. The [donor lookup](../../lib/compose/texture-fill.js) uses one byte per pixel, down from four. Each overlap updates the same WebAssembly crop used for matching.
2. [The geometry pass](../../engine/src/geometry.blood) checks two directions, transposing the axes for vertical structure. It pairs edges on opposite strips using contrast polarity and a seven-sample neighborhood. Two further probes check whether the edge continues outside the hole. It retains at most 40 candidate pairs per direction.
3. If the intercepts on the two strips obey `R = aL + b`, lines meet at `(xLeft + gap/(1-a), b/(1-a))` in local crop coordinates. Parallel lines have `a = 1`. The solver votes on pairs of correspondences, requiring at least three consistent edges for a family. A strong isolated stroke can guide a narrow band. Weak evidence leaves the texture pass in place.
4. At fraction `t` across the gap, a pixel at height `y` samples `L = (y - tb)/(1 + t(a - 1))`. Repeated edges with the same polarity can extend support between the first and last inliers. Their measured pitch must agree with the visible pattern at both ends, scaled by `a` on the far side. Conflicting colors reduce the blend. A separate run on the scanline suppresses the projection across it.
5. [The boundary pass](../../engine/src/surfaces.blood) restores some fine contrast from adjacent intact pixels. It caches the two colors, detail and agreement for each run and fades toward the interior, reaching zero at 24 px. This also works on narrow crops that cannot fit a donor square. Both passes reuse the model's scratch space and preserve alpha and depth. The same worker produces the preview and its applied repair.

There is at most one dominant family per axis. The method cannot reliably separate several facades at different angles, identify hidden text or infer the exact depth of overlapping objects. The model stays on device. No new model download, backend or user setting is required.

## Fixed 80-photo comparison

Baseline [846274e](https://github.com/NachoEstevo/svelo-studio/commit/846274e) and this revision used the [same COCO val2017 scenes and silhouettes](../../tests/compose-street-samples.mjs). Twenty were used for tuning and 60 for evaluation. This is a regression set reused across revisions. The [architecture and partially hidden object labels](../../tests/compose-street-labels.mjs) overlap. Each scene contributes equally.

Only the second, shifted silhouette has a known background. The [directional score](../../tests/compose-geometry-score.mjs) selects straight edges in the original image before looking at any fill. It tries 12 orientations, requires at least 24 levels of luminance contrast over four pixels and checks polarity and strength at offsets of 3 and 6 px along the edge. Both endpoints of the scored contrast must be hidden. The error is the mean absolute difference between the original and reconstructed **signed** contrast in this direction. Lower is better. A flat hole without eligible edges would be excluded. All 80 qualified, with 29,273 samples total.

| Known background in Chrome | Photos | Line error before → after | Lower line error | RGB error before → after | Lower RGB error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Evaluation | 60 | 62.616 → 60.483 | 48 | 32.418 → 31.634 | 42 |
| Architecture in evaluation | 26 | 65.176 → 63.326 | 22 | 33.299 → 32.788 | 20 |
| Partial objects in evaluation | 41 | 62.560 → 60.366 | 35 | 33.404 → 32.601 | 31 |
| All, including tuning | 80 | 63.079 → 60.769 | 63 | 31.817 → 31.112 | 58 |

On the 60 evaluation images, 1 px and 4 px gradient errors fell from 18.512 to 17.962 and 29.457 to 28.557. Error outside the silhouette, normalized by its area, fell from 13.348 to 13.219. **Contrast is a tradeoff.** The 4 px contrast gap increased from 10.502 to 10.864 and the 1 px gap increased from 5.255 to 5.431. A better local edge score can coexist with softer texture or a missing part of a long line.

With just the perspective projection disabled, line error was 61.390 and RGB error was 32.102. Reinstating it improved the directional score in 29 scenes, left it unchanged in 12 and increased it in 19. The projection accounts for part of the gain. Boundary refinement also matters. In the known-background trial on #413689, some crossing stripes reappear but remain blurred. On #531036, the pole is more continuous but still soft. On #61268, horizontal streaks across the wall increase the error.

## Performance

Apple M4 Pro, Chrome 159 and WebKit 26.0. The [decoded fill test](../../tests/compose-remove-street.mjs) times the annotated person removal from crop through overlay, excluding the first call. The [UI test](../../tests/compose-remove-boxes.mjs) opens a fresh Chrome session per photo, draws the same box and previews Smooth before clicking Generate. The UI time includes preparing and displaying the repair. The original and mask screenshots from the previous run were reused for comparison after verifying them byte for byte.

| Measurement | Before median / p95 | After median / p95 |
| --- | ---: | ---: |
| Decoded fill, Chrome, 59 warm calls | 6.5 / 9.5 ms | 6.3 / 9.4 ms |
| Decoded fill, WebKit, 59 warm calls | 7 / 10 ms | 6 / 10 ms |
| Click Generate to preview, Chrome, 80 photos | 98.4 / 115.2 ms | 98.4 / 114.9 ms |

The UI completed all 80 removals. Average mask IoU stayed at 75.57%. In the 36 overlapping scenes the area changed on other people, relative to target area, moved from 12.22% to 12.19%. The same mask can remove part of an adjacent person. Check the selection and use **Erase** to protect them.

At this scale a few tenths of a millisecond are within run-to-run variation. The first decoded call on the evaluation split, including model setup, changed from 39.6 to 42.6 ms in Chrome and 55 to 56 ms in WebKit. The shared WASM binary grew from 94,620 to 121,721 bytes before compression.

### Large selections

The [scale test](../../tests/compose-remove-scale.mjs) uses a synthetic silhouette over a window grid. Each cell is the median of nine alternating warm trials in milliseconds. The test changes bit depth in the same page, which can affect browser optimization, especially in WebKit. These numbers do not predict single-depth throughput on a specific device.

| Height | Chrome 8-bit | Chrome 16-bit | WebKit 8-bit | WebKit 16-bit |
| --- | ---: | ---: | ---: | ---: |
| 300 px | 11.3 → 11.7 | 14.0 → 11.9 | 13 → 12 | 29 → 13 |
| 600 px | 30.3 → 27.1 | 34.5 → 28.9 | 87 → 24 | 88 → 27 |
| 1,000 px | 66.9 → 61.2 | 77.9 → 64.7 | 221 → 51 | 221 → 57 |

The 300 px Chrome 8-bit case took 0.4 ms longer. Larger masks benefited from caching each intact boundary once per run. The cache produced byte-identical results on all 160 Chrome benchmark panels and all 80 UI results compared with the equivalent per-pixel computation.

## Reproduce

Follow the [corpus setup](README.md#testing-on-urban-photographs) and serve the current and baseline sources on separate ports. Run the **current test scripts** from the same checkout for both URLs to keep the scoring method fixed. Set PORT to the desired server before each run. Use a fresh output directory for each revision and ensure the same JPEGs, masks and browser version. Timing the intercepted control is inappropriate because Playwright replaces a module during loading.

```sh
node --test tests/compose-geometry.test.js tests/compose-scene.test.js tests/match-blood.test.js
PORT=4174 STREET_OUTPUT=/tmp/previous node tests/compose-remove-street.mjs test chrome
PORT=4173 STREET_OUTPUT=/tmp/current node tests/compose-remove-street.mjs test chrome
PORT=4173 STREET_NO_PLANES=1 STREET_OUTPUT=/tmp/control node tests/compose-remove-street.mjs test chrome
node tests/compose-compare-street.mjs /tmp/previous/test-chrome.json /tmp/current/test-chrome.json
node tests/compose-compare-street.mjs /tmp/control/no-planes-test-chrome.json /tmp/current/test-chrome.json
PORT=4173 REFERENCE_PORT=4174 node tests/compose-remove-scale.mjs
```
