# People masks in Develop and Compose

Choose **Masks → People → All people** in Develop or **Object selection → People → Select** in Compose. In Compose, press **O** to inspect the mask. Check gaps between curls, clothing, fingertips and objects in front of the subject. For one person in a group, draw a box with **Subject** in Develop or **Object** in Compose. Use the brush for small corrections.

Both editors can now flag a mask that may include background. You can keep working, including on the separate Foreground layer created by **Text behind foreground**. The notice clears when you switch tools. Existing saved masks keep their pixels.

## Edge recovery

People starts from the existing six-class portrait model. Blood fits a local linear relationship between color and coverage on the 256 × 256 grid. At each output pixel, the worker interpolates four nearby fits and compares the result to the original bilateral estimate. If the bilateral coverage is `a` and the fitted coverage is `g`, the new coverage is `a + 4a(1−a)(g−a)`. The correction peaks at half coverage and vanishes in solid areas. It uses the existing 1,536 px guide limit.

To avoid redundant work, the worker computes bounds on coverage over each 3 × 3 neighborhood. If both limits round to the same byte, it can assign that value directly on opaque pixels. Partial source transparency takes the full path in Develop. Compose accounts for source transparency at render time. If Blood is unavailable, People keeps the original bilateral result. The change applies only to new People selections. Hair, Face, Skin and clicked Object use their own existing paths.

### Paired measurements

We split the [PPM-100 portraits](https://github.com/ZHKKKe/PPM) by sorted JPG name. Even positions informed development. Odd positions gave 50 separate evaluation photos. Before scoring, we marked 38 rectangular windows around hair on the source photos, 19 per split. A window can also include a hat, skin or clothing. The reference labels indicate person coverage. They do not identify individual hairs.

The table compares the **bilateral mask → refined People mask** on the evaluation split. Both browsers improved the average absolute error in 39 of 50 whole photos and all 19 boundary windows.

| Measurement | Chrome 159 | WebKit 26 |
| --- | ---: | ---: |
| Whole photo mean absolute error | 1.638% → 1.597% | 1.580% → 1.542% |
| Whole photo intersection over union | 95.35% → 95.52% | 95.72% → 95.85% |
| Partial boundary mean absolute error | 20.42% → 18.30% | 20.95% → 18.69% |
| Missing coverage at partial boundaries | 9.89% → 9.07% | 9.32% → 8.33% |
| Excess coverage at partial boundaries | 10.52% → 9.24% | 11.63% → 10.36% |
| Spill onto clear background per window | 0.372% → 0.361% | 0.306% → 0.294% |
| Loss in solid foreground per window | 0.224% → 0.224% | 0.234% → 0.235% |
| Median time | 304 → 282 ms | 295 → 275 ms |
| 95th percentile time | 337 → 325 ms | 329 → 324 ms |

We sampled the reference at output size and weighted photos equally. Intersection over union thresholds both masks at 128. Partial boundaries include reference levels 24–231. The mean missing and excess amounts are the positive parts of each signed error, with all partial pixels in the denominator. The last two coverage rows count excess at reference levels ≤ 8 and loss at ≥ 247 divided by the entire window. All error percentages use 255 as full coverage.

The table reports one local run on an Apple M4 Pro, from decoded image to mask canvas. A repeat measured 304 → 290 ms median in Chrome and 308 → 279 ms in WebKit with identical mean errors. We alternated order, loading both paths from a local server with Playwright routing. The control simulates an unavailable guided fit in Develop. The new path uses Compose on a fresh photo. The timing includes worker startup and model loading, excludes PNG encoding and can vary with machine load. The [selection checks](compose-selection.md#verify-locally) also compare both editors on identical opaque inputs.

### Cases worth checking

These are individual observations from Chrome. Photo numbers are zero-based positions in the sorted set.

- A close crop of a child with curls (9) improved from 98.31% to 98.61% intersection over union. An older adult (79) went from 98.79% to 99.04%.
- A full figure (3) went from 92.39% to 92.62% and windblown hair (75) from 96.50% to 96.90%. A rear view in the development split (48) went from 98.05% to 98.41%.
- A small figure leaning away near a pool (61) fell from 64.13% to 63.47%. Edge recovery cannot fix a missed body region. Start with a tighter box there.

## Background warnings

The People model sometimes returns large masks on empty landscapes. The worker checks the existing probability map without another inference. A pixel above 0.5 is active. The editor shows a hint if fewer than 15% of active pixels reach 0.95, or if fewer than 25% reach 0.98 while the average outside the active region exceeds 0.14. This heuristic never rejects a mask. The existing minimum area check still applies.

We selected 470 [COCO val2017](https://cocodataset.org/#download) photos with license IDs 4 or 5, excluding the [earlier face probes](face-check/probes.js). In ascending image ID order, we grouped them by the largest person annotation's area as a fraction of the frame. Each group contributed up to 80 photos, or 160 for the group with no person annotation. We alternated development and evaluation photos within each group. The 235 evaluation images were held back when choosing thresholds.

The counts below show **masks returned / warnings shown**. A returned mask can cover the wrong region. This test measures the warning behavior. It does not measure the fraction of correctly segmented people.

| Largest person area | Photos | Chrome 159 | WebKit 26 |
| --- | ---: | ---: | ---: |
| No annotated person | 80 | 54 / 32 | 54 / 31 |
| Below 0.5% | 40 | 12 / 12 | 12 / 11 |
| 0.5% to under 5% | 40 | 37 / 12 | 37 / 13 |
| 5% to under 25% | 40 | 39 / 1 | 39 / 1 |
| At least 25% | 35 | 35 / 0 | 35 / 0 |
| Separate PPM-100 portraits | 100 | 100 / 0 | 100 / 0 |

Of 80 photos without person annotations, 22 in Chrome and 23 in WebKit still returned a mask without warning. Distant real people can also trigger the hint. Of five bundled photos without people, both paths returned masks on the same three scenes, Fitz Roy, Dunes and Bow Lake. All three triggered the hint in both browsers.

## Reproduce locally

The tests read external reference files only when requested. Keep all photos and annotations outside the repository. Start the source server with `node server.js` and run the following in another shell with Playwright and local Chrome available. Set `PLAYWRIGHT` to an external installation and `PORT` to the source server port if needed.

```sh
node --test tests/compose-selection-matte.test.js
node tests/compose-selection-people.mjs
export PPM100=/path/to/PPM-100
node tests/compose-selection-matte.mjs
COCO_PHOTOS=/path/to/val2017 COCO_INSTANCES=/path/to/instances_val2017.json \
  node tests/compose-selection-confidence.mjs
```

Use `TUNE=1` for the development split and `VERBOSE=1` for per-photo matte scores. The first browser test covers the advisory, cancellation and tool changes on desktop and mobile layouts. The remaining tests use the author's `image` and `matte` folders and the original COCO image IDs. No test downloads a dataset.

PPM-100 comes from Zhanghan Ke, Jiayu Sun, Kaican Li, Qiong Yan and Rynson W. H. Lau, [MODNet](https://arxiv.org/abs/2011.11961), AAAI 2022. Follow the [authors' licensing terms](https://github.com/ZHKKKe/PPM#license) for the Flickr portraits and CC BY-NC-SA 4.0 annotations. For COCO follow the [dataset terms](https://cocodataset.org/#termsofuse) and each photo's license. Svelo ships neither these reference images nor their labels.
