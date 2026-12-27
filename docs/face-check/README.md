# Skin with Limit to face

In **Point Color → Skin**, sample a midtone on a cheek, choose **Limit to face** and inspect **Show range**. Check the forehead, hairline and anyone standing nearby. In **Masks**, paint missing areas or erase an obstruction. If selection fails, check the scope. An enabled point left on **Whole photo** can still change similar colors anywhere in the picture.

The [local comparison](http://127.0.0.1:4173/tests/face-check.html) tests the actual click, mask and rendered color change. In Chrome 159 and WebKit 26, all six camera RAWs and 67 of 69 color JPEGs linked to a face. Two JPEG selections failed. A separate monochrome control stopped at the color picker as expected. Disabling the linked mask restored the unadjusted RGB values for every measured patch and complete JPEG in both browsers.

## What changed in the photographs

Each arrow compares **Whole photo → Limit to face** on the same successfully linked files. Counts are pixels with at least one changed 8-bit sRGB channel. We use the same underlying grade as the reference for both. A change of one level can come from rounding. The last column counts pixels where any channel moved by more than two levels.

| Sampled area | Pixels | Chrome | WebKit | Chrome above two levels |
| --- | ---: | ---: | ---: | ---: |
| Six RAW cheeks | 38,400 | 34,748 → 34,729 | 34,748 → 34,730 | 8,324 → 8,251 |
| Six RAW controls outside the face | 38,400 | 16,721 → 0 | 16,721 → 0 | 9,736 → 0 |
| Second musician in the Z 50 frame | 6,400 | 4,960 → 0 | 4,960 → 0 | 1,121 → 0 |
| 67 JPEG cheeks | 3,283 | 2,328 → 2,320 | 2,269 → 2,266 | 399 → 377 |
| 67 second face patches | 3,283 | 2,873 → 2,712 | 2,864 → 2,793 | 1,435 → 1,295 |
| 67 JPEG controls outside the face | 3,283 | 2,405 → 0 | 2,329 → 0 | 1,308 → 0 |
| 35 patches on another person | 1,715 | 1,306 → 0 | 1,288 → 0 | 763 → 0 |
| All other labeled people | 1,675,377 | 327,563 → 393 | 327,124 → 345 | 170,561 → 112 |
| All labeled objects and background | 11,518,270 | 1,204,086 → 9,857 | 1,164,979 → 9,896 | 679,476 → 5,898 |

**Whole-image checks matter.** The small control patches missed the remaining spill. COCO labels cover entire people, including clothes. We use the person containing the click as the selected instance. Other people and non-person regions count separately. We skip unlabeled pixels and crowds of people. A label under an occlusion can be ambiguous. These counts do not measure face segmentation accuracy.

**RAW texture.** With **Recover texture** on, both browsers measured 34,813 → 34,799 changed cheek pixels, 16,733 → 0 in the controls and 4,974 → 0 on the second musician. **Protect skin** in Adaptive detail stays global throughout. The table below uses Chrome's native 80 × 80 cheek reads. Distance reduction describes how much closer the colors moved to the chosen sample in the OKLab a,b plane. The slope measures local lightness contrast against the base, using the center minus its eight-neighbor mean.

| RAW | Distance reduction, global → limited | Local L slope, limited → limited with recovery |
| --- | ---: | ---: |
| Sony daylight | 31.81% → 31.71% | 98.44% → 98.84% |
| Sony night | 18.47% → 18.41% | 99.77% → 101.75% |
| X-T4 | 27.65% → 27.57% | 99.14% → 99.27% |
| D810 | 29.80% → 29.70% | 99.30% → 100.45% |
| X-H1 | 30.93% → 30.80% | 96.15% → 96.95% |
| Z 50 | 22.12% → 22.03% | 98.01% → 105.01% |

The Z 50 slope shows that recovery can boost local contrast. The samples have no paired clean exposures to separate detail from noise. In the X-H1 cheek, five pixels reached a display endpoint with Skin, with or without recovery. Inspect at 100% under strong colored stage light. The face mask also covers most of the two eye patches and about 86% of the Sony night beard patch in Chrome. The sampled color range still matters.

## Small faces

The [face worker](../../lib/face-refine.js) tries a closer view only after the first selection succeeds, occupies less than 1% of the frame at a 0.5 threshold and scores below 0.90 at the click. It runs the same model again on a square crop from the higher-resolution guide. The candidate needs a click score of at least 0.75 and at least the original score. Its projected area must be between half and four times the first area. The worker feathers internal crop edges and keeps the original if the crop is unavailable or unreliable. Saved bitmaps and selections of all faces stay unchanged.

Each arrow here compares the **single pass → conditional second pass**. We served the same comparison page with the worker from `d3d3725` for the single pass. Coverage is the mean grayscale weight in the saved mask, resampled to each patch and averaged by photo. It measures spatial inclusion before the point's color range.

| Linked photos | Chrome cheek coverage | WebKit cheek coverage | Chrome second face patch | WebKit second face patch |
| --- | ---: | ---: | ---: | ---: |
| Six RAWs | 97.35% → 99.63% | 99.20% → 99.63% | — | — |
| 26 original JPEGs | 92.66% → 99.38% | 92.18% → 99.40% | 92.85% → 97.98% | 92.78% → 98.40% |
| 41 additional JPEGs | 97.20% → 98.40% | 97.60% → 99.61% | 89.08% → 90.20% | 91.42% → 94.39% |

- On crowded frame `5001`, cheek coverage went from 15.10% to 96.80% in Chrome. Changed pixels on other people went from 531 to 155. On tilted profile `185950`, coverage rose from 59.14% to 99.61%.
- Across the 26 original JPEGs, changes on other people fell from 706 to 330 in Chrome and 687 to 287 in WebKit. Changes on the background rose from 333 to 342 and 312 to 320. On the additional set, background counts held steady. Overlapping heads in `482800` added six changed pixels on another person in Chrome and five in WebKit. All moved by at most two levels.
- The linked mask changed on 14 photos in Chrome and 16 in WebKit. Median paired time increases there were 116 ms and 135 ms. Across all 67 linked JPEGs, the current median selection and link took 258 ms and 274 ms. These single runs on an Apple M4 Pro include worker startup and exclude photo decoding. Browser resampling, cache and system load can affect results.

### Cases to inspect

- The inverted sepia frame `270908` and the small shaded face under a cap in `229849` failed in both browsers. The scope stayed on **Whole photo**, with a warning. Leaving those two points active changed 3,200 pixels on other people and 99,372 non-person pixels in Chrome. These failures are outside the paired totals above. Disable the point or assign a manual mask. The neutral sample in `78170` created no point.
- On `522889`, the Chrome crop exceeded the area bound. The retained mask covered only 49.53% of the cheek. WebKit covered 99.64%. Dark frames in `532690` and the edge of a crowd in `441543` illustrate how a good cheek score can miss a second region. Check both sides of glasses.
- The orange obstruction in `79014` accounted for 7,294 of the 9,857 changed non-person pixels in Chrome. The close crop and glasses in `500716` contributed 1,351 more. A color match can extend onto an object inside the face outline. Inspect the overlay before exporting.

## Reproduce locally

1. Use the [six camera files and credits](../portrait-raw.md#six-camera-files) for the RAW checks. The [landmarks](../../tests/portrait-range.js) specify the upright crop coordinates and exposure. RAWs use full scene development, Adaptive Auto with sharpening off, and a 5 × 5 Display P3 sample. JPEGs use the default sRGB path. The [browser test](../../tests/face-check.js) uses the studio preview's ungraded mask source, actual Skin controls and native WebGL reads with **Show range** off. Default Skin uses hue uniformity 45, chroma 24 and lightness zero.
2. For JPEGs, follow the [COCO terms](https://cocodataset.org/#termsofuse) and individual photo licenses. The [probe list](probes.js) includes the source links, SHA-256 hashes and fixed coordinates. License 4 is [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) for 41 photos. License 5 is [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) for 29. Use 12-digit IDs with a `.jpg` extension from [COCO val2017](https://cocodataset.org/#download), or fetch just these files in step 3. Keep all sources and reference masks outside the repository.
3. To measure whole-image spill, extract `panoptic_val2017.json` and the inner `panoptic_val2017.zip` into a scratch folder. Use Python 3.9 or later and the [offline mask environment](../masks/README.md#public-annotations) with NumPy and Pillow. The optional `--photos` folder receives missing JPEGs. The script verifies the hashes of all generated labels and requested originals.

```sh
/tmp/svelo-masks/bin/python docs/face-check/reference.py /path/to/annotations /path/to/labels --photos /path/to/photos
npm start
```

4. Open the [local comparison](http://127.0.0.1:4173/tests/face-check.html). Choose any subset of the originals and optionally the generated `.bin` files. Click **Measure**, then **Save measurements**. The report contains numbers, source names and notices. The photographs stay in the browser and outside the library.
5. Summarize the exported JSON and run the synthetic regression tests.

```sh
python3 docs/face-check/report.py /path/to/svelo-face-check.json
node --test tests/face-refine.test.js
```

**Selection limits.** We chose the first 27 JPEGs from the tuning portions of the existing mask checks. These and the RAWs informed development. After fixing the crop rules, we chose 43 more from 64 candidates favoring overlapping people, smaller subjects and close crops. These IDs exclude all three previous COCO suites. We marked the cheek, a second area on the same face, an outside control and, where practical, another person before running the comparison. Each JPEG patch spans 7 × 7 pixels around the listed center. We selected for visible sampling locations and difficult lighting. The results describe this specific set.
