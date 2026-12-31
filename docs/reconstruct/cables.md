# Thin wires and crossings on the same 440 photographs

In Develop, press **Q** and choose **Patch → Find wires**. Match the numbers to the lines in the photo. **Preview** hides the paths and renders the selected repairs. Uncheck a number to see what it restores. **Show wires** returns to the overlay. **Apply** saves the selected paths as separate patches in one undo step. **Escape** drops the preview. Inspect signs, rails, windows, stairs and paving lines in particular.

## Method

The [reference release](https://github.com/NachoEstevo/svelo-studio/commit/6432710) and the [short-span release](https://github.com/NachoEstevo/svelo-studio/commit/ef2d41e) saw the same [440 COCO val2017 images](../../tests/compose-street-sets.mjs). Within each browser, the image IDs and input error sums matched for every pair. We used 20 backgrounds to develop the five-line test and ran the first detector on the other 420 after freezing it. Later we examined 15 of the 440 originals for shorter wires. The 420 count below denotes the original split, not an independent blind test of that second pass.

The [new test](../../tests/patch-wire-detail.mjs) draws five curved cables per photograph at deterministic angles. One is 0.45–0.75 px wide and may be light or dark. Two run parallel with centers 3.25–6.75 px apart. Two cross, including one steep span. In 80 photographs the crossing is placed in a [manually identified area of vegetation](../../tests/patch-foliage.mjs). The test scores 129 points along each centerline. A detection must cover at least 75% within 1.25 px. [One-to-one assignment](../../tests/wire-cases.mjs) prevents counting one wide patch twice.

| Detected | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Thin singles / 440 | 192 | 308 | 196 | 303 |
| Crossing spans / 880 | 527 | 692 | 521 | 693 |
| Parallel spans / 880 | 526 | 758 | 536 | 771 |
| Both parallel lines / 440 photos | 227 | 368 | 235 | 374 |
| Total / 2,200 | 1,245 | 1,758 | 1,253 | 1,767 |
| Original 420 / 2,100 | 1,184 | 1,674 | 1,192 | 1,687 |

## What the repair changes

We applied every suggestion, including any extra ones. Error is the sum of absolute RGB channel differences against the original photo. Reduction compares the repaired image to the image with added cables. Negative values indicate more error. The off-wire row sums changes wherever the added cables caused zero visible change and divides by the original injected error. This counts damage outside the repair as well as partial coverage at the edges.

| Measure | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Full-frame error reduction | 32.64% | 61.70% | 32.62% | 70.83% |
| Error reduction in 80 foliage regions | −4.51% | 32.41% | −1.32% | 36.13% |
| Off-wire error | 22.85% | 5.93% | 22.00% | 5.30% |
| Improved / worse / tied vs. added cables | 348 / 61 / 31 | 422 / 12 / 6 | 350 / 59 / 31 | 426 / 11 / 3 |
| Full-frame reduction on the original 420 | 33.01% | 61.62% | 32.82% | 70.76% |

A direct comparison against the previous repair gave 395 better, 41 worse and 4 unchanged frames in Chrome, and 427 better, 11 worse and 2 unchanged in WebKit. Some errors come from removing architectural lines. The two browsers rasterize thin strokes differently. Compare revisions within each browser.

### Original three-line regression

The unchanged [first test](../../tests/patch-find-corpus.mjs) draws three dark straight lines with widths of 1.25, 2 and 3 pixels. Its criterion is different. Each path must span more than half the frame and stay within two vertical pixels of the line at every vertex.

| Measure | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Detections / 1,320 | 1,058 | 1,254 | 1,064 | 1,252 |
| Full-frame error reduction | 53.17% | 75.14% | 53.37% | 74.95% |
| Improved / worse / tied vs. added cables | 400 / 29 / 11 | 434 / 6 / 0 | 402 / 27 / 11 | 434 / 6 / 0 |
| Suggestions on unmodified photos | 257 | 182 | 249 | 186 |

The underlying photos are real. Only the added wires have a clean reference. Suggestions on unmodified photos include real cables, so these counts cannot establish precision.

## Short wires in unmodified photos

We [traced 40 visible spans](../../tests/patch-wire-paths.mjs) on 15 original frames and used them to diagnose short cables that stop at a pole, a tree or a train. The [additional Blood pass](../../engine/src/wire_segment.blood) follows up to 96 remaining seeds per axis. It tests the arc against its two sides at several distances and looks for a clear stretch overhead. A separate pixel fit checks direction, width and contrast before suggesting a patch. The earlier long-span pass still runs across the entire frame.

The [real-wire check](../../tests/patch-wire-real.mjs) samples the hand traces about once per pixel, allows two pixels of error and requires at least 75% coverage by one unique proposal. These counts describe detection only. We lack a clean background and an exhaustive list of every cable. On a further ten photos outside the 440, we fixed 26 traces before evaluating the detector and kept them out of development.

| Original lines detected | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| 40 diagnostic spans | 7 | 18 | 6 | 18 |
| 26 separate spans | 6 | 7 | 6 | 7 |

The independent sample gained three spans and lost two in both browsers. The detector still misses sagging lines, occlusions and faint parallel runs. In the 440 five-line comparisons, the extra short pass also raised off-wire error from 5.35% to 5.93% in Chrome and from 4.73% to 5.30% in WebKit relative to the [first pass](https://github.com/NachoEstevo/svelo-studio/commit/e4265d1). Review short proposals before applying. For a miss, use **Wire preset** and drag along the visible span. **Freehand** with **Snap to wires** follows a curved manual trace.

## Latency

The [paired runner](../../tests/patch-wire-speed.mjs) alternates revisions and takes the median of three runs per image after a warm-up. Each detection starts a new worker. We report the median and 95th percentile across photos in milliseconds on an M4 Pro. The originals were already decoded. These figures exclude RAW development, opening the editor, user interaction and export. Readback includes detecting, applying all proposals and copying the rendered image into a CPU buffer.

| Browser and operation | Previous median / p95 | Current median / p95 |
| --- | ---: | ---: |
| Chrome, unmodified | 24.1 / 64.7 | 13.8 / 35 |
| Chrome, five cables | 29.4 / 67.6 | 15.8 / 36.7 |
| Chrome, through readback | 31.4 / 69.9 | 18.3 / 39.3 |
| WebKit, unmodified | 34 / 96 | 21 / 52 |
| WebKit, five cables | 80 / 132 | 24 / 55 |
| WebKit, through readback | 82 / 134 | 26 / 57 |

Through readback, all 440 pairs ran faster in Chrome. In WebKit, 436 ran faster, two were slower and two tied. The five-cable timing run produced the same suggestion counts as the quality run for all repetitions of every pair. The unmodified latency run uses a canvas while the three-line regression counts existing marks directly on the decoded bitmap. Those counts differed by one on at most two frames per browser and revision.

## Real cables at 2,560 pixels

In the [Shinjuku check](../../tests/patch-snap.mjs), both versions covered every sampled column within two pixels of all three hand traces. Local contrast along those lines was about 32, 38 and 46 before repair. The current detector suggested three paths in Chrome and four in WebKit, down from seven in each. The narrower footprint leaves slightly more residual contrast on these particular cables, especially the second. There is no clean frame for this scene. Low contrast alone cannot prove accurate restoration.

| Browser | Previous contrast after repair | Current contrast after repair |
| --- | --- | --- |
| Chrome | 4.24 / 4.33 / 3.50 | 4.44 / 5.57 / 3.93 |
| WebKit | 4.20 / 4.28 / 3.49 | 4.48 / 5.57 / 3.98 |

## Reproduce

Use Playwright with Chrome and WebKit, set `REPAIR_COCO` to the val2017 JPEG directory and run `node server.js` in each checkout on its own port. Use the current test scripts for both. Point `PORT` at each checkout in turn for the quality tests. Set `PORT` to the candidate and `REFERENCE_PORT` to the previous build for latency. Set `STREET_OUTPUT` to a separate existing output directory per checkout to retain per-photo measurements.

```sh
for browser in chrome webkit; do
  node tests/patch-find-corpus.mjs "$browser"
  node tests/patch-wire-detail.mjs "$browser"
  node tests/patch-wire-real.mjs "$browser"
  node tests/patch-wire-real.mjs "$browser" extra
done
FIND_WIRES=1 node tests/patch-snap.mjs
```

Run `node tests/patch-wire-speed.mjs chrome` and then `node tests/patch-wire-speed.mjs webkit` with both servers running. Use `node tests/patch-find.mjs` on the candidate to check the full review, cancellation and apply flow.
