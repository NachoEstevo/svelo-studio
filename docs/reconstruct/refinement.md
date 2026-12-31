# Wire finding, texture and selection across 440 photographs

[Start with Patch](../optics.md#remove-a-wire-or-a-small-distraction) for wires, spots and small distractions. [Use Remove](../compose.md#remove-an-object) when you need a selection and a separate repair layer. Both work locally.

We compared [the previous release](https://github.com/NachoEstevo/svelo-studio/commit/54184bc) with [joint refinement](https://github.com/NachoEstevo/svelo-studio/commit/55fb199) and [the wider selection check](https://github.com/NachoEstevo/svelo-studio/commit/143d07f). [Automatic wire finding](https://github.com/NachoEstevo/svelo-studio/commit/e5fce49) is a separate path. Tests ran on an M4 Pro in Chrome 159 and WebKit 26.0. Numbers describe these photos, browser versions and test conditions.

## Wires

The numbers below describe the first release of Find wires. See the [new comparison on the same 440 photos](cables.md) for subpixel profiles, parallel pairs and crossings through foliage.

The [Shinjuku check](../../tests/patch-snap.mjs) uses three hand-traced cables across illuminated signs on the right of the original 2560 × 1707 photograph. The automatic suggestions covered all 1,459 reference columns on each line within 2 px in both browsers. In Chrome, mean local contrast on those lines fell from 32.17, 37.52 and 45.75 to 4.24, 4.33 and 3.50. WebKit gave 4.20, 4.28 and 3.49 after repair. The test using ImageBitmap returned seven paths, including lines beyond the three references. A clean background for the real cables is unavailable. The contrast test cannot establish whether neighboring lettering was reconstructed correctly.

The [controlled test](../../tests/patch-find-corpus.mjs) adds three dark straight lines, 1.25, 2 and 3 pixels wide, to every COCO photograph. Each crosses the frame at a different angle. A detection must span over half the width and stay within two vertical pixels at every saved vertex. We apply **all** suggestions to measure total absolute RGB error against the clean image, including changes off the lines. The first 80 photos informed the thresholds. The remaining 360 are separate checks.

| Browser and set | Lines detected | Lower / higher / equal error by photo | Overall error reduction |
| --- | ---: | ---: | ---: |
| Chrome, 440 | 1,058 / 1,320 | 400 / 29 / 11 | 53.17% |
| Chrome, remaining 360 | 875 / 1,080 | 326 / 25 / 9 | 55.23% |
| WebKit, 440 | 1,064 / 1,320 | 402 / 27 / 11 | 53.37% |
| WebKit, remaining 360 | 884 / 1,080 | 328 / 23 / 9 | 55.47% |

On the 440 unmodified photos, detection took a median / p95 of 27.4 / 71.1 ms in Chrome and 43 / 108 ms in WebKit, including worker startup on a local server. The small images were already decoded. RAW development, remote downloads and rendering are separate. The unmodified photos produced 257 suggestions in Chrome and 249 in WebKit. They lack cable labels, so those counts cannot measure precision. Check the numbered paths, especially on railings and structures. The automatic finder favors long spans. Trace short, cluttered, faint or sharply curved sections with **Wire preset**.

## Fixed-mask reconstruction

The [sample groups](../../tests/compose-street-sets.mjs) contain distinct COCO val2017 photo and annotation IDs. The original 80 include 20 development examples. Another 220 form the rest of the historical 300. After seeing the first 60 new results we revised texture recovery using the development set. We froze the new version before testing the last 80, split evenly between crowded and less crowded boxes. Those people tend to be larger. Compare revisions within a row. All these photos are now regression cases.

[Generate](README.md#training) uses a jointly refined 681,948-byte model trained on synthetic scenes. The reconstruction test paints a shifted person silhouette magenta on known background, using the same mask and a 3 px margin in both versions. The real removal is also rendered, but the original scene behind that person is unknown. Scores below are per-photo averages in Chrome. Lower is better.

| Set | RGB error | Streak error | Local 1 px contrast error | Local 4 px contrast error |
| --- | ---: | ---: | ---: | ---: |
| Original 80 | 31.115 → 30.904 | 2.884 → 2.653 | 6.061 → 6.022 | 11.274 → 11.272 |
| Historical 300 | 26.145 → 26.069 | 2.038 → 1.847 | 5.214 → 5.161 | 9.598 → 9.559 |
| Next 60 | 22.951 → 22.958 | 1.473 → 1.284 | 4.907 → 4.916 | 8.882 → 8.918 |
| Final 80 | 24.030 → 23.933 | 1.717 → 1.585 | 4.567 → 4.499 | 8.387 → 8.321 |
| All 440 | 25.325 → 25.256 | 1.903 → 1.723 | 5.054 → 5.007 | 9.280 → 9.246 |

The [streak metric](../../tests/compose-streak-score.mjs) compares sustained horizontal and vertical contrast against the clean reference. It uses the weakest aligned gradient across six samples of consistent polarity and compares totals in 16 px cells, by direction. Lower streak error can coexist with smoothing. The local texture scores compare contrast strength in those cells. Signed gradients test placement and polarity separately.

Streak error improved in 367 of 440 photos in Chrome and 370 in WebKit. RGB error improved in 235 and 227. WebKit's aggregate streak error fell 9.66% and its fine local contrast error fell 0.48%, though the latter rose 2.19% on the first 60 new photos. In Chrome, signed gradient errors rose 0.47% at 1 px and 0.13% at 4 px across the 440. Margin error rose 0.07%. Check detail in each preview before applying.

Six warm calls per version alternated on the same actual person mask. Across 440 per-photo lower medians, Chrome median / p95 changed from 6.7 / 10.4 to 6.6 / 10.5 ms, WebKit held at 7 / 11 ms. Mean Chrome time rose from 6.94 to 6.96 ms. On a separate 208,545-pixel 16-bit test, Chrome went from 64.6 to 65.2 ms and WebKit from 60 to 61 ms. These timings cover decoded input to an unencoded patch.

## Automatic object selection

A second crop reuses the local worker and runs only on certain upright, incomplete or fused selections. The [browser test](../../tests/compose-remove-boxes.mjs) drags each annotated box, previews and generates a patch. In both revisions 439 of 440 completed. The same overlapping person in photo 305309 had no detection. A missing selection counts as zero coverage and spill. Of nine changed masks, eight improved intersection over union. The nine were checked again after adding size, time and border limits.

| Chrome set | Mean mask IoU | Target coverage | Other person pixels / target area |
| --- | ---: | ---: | ---: |
| Historical 300 | 75.54 → 75.90% | 84.60 → 84.93% | 2.76 → 2.74% |
| Next 60 | 72.85 → 73.60% | 82.29 → 82.96% | 1.77 → 1.43% |
| Final 80 | 72.81% unchanged | 82.98% unchanged | 7.83% unchanged |

The final patch also covers a margin. On the first 300 photos, changed pixels on other people rose from 7.03% to 7.05% of the target area. On the final 80 this stayed near 16.3%. Use Erase to protect a neighbor. With exact box coordinates, a separate serial Chrome run on 440 photos measured median detection at 161.6 → 161.3 ms and p95 at 202.0 → 257.8 ms. Retrying adds latency in difficult cases. Patch and Find wires skip this step.

## Reproduce

Use the [COCO setup](README.md#testing-on-urban-photographs) and the current test scripts with each checkout served separately. Keep originals and generated crops outside the repository. Serve the old version on REFERENCE_PORT and the new one on PORT. Repeat for WebKit as needed.

```sh
export STREET_OUTPUT=$(mktemp -d)
export STREET_PAIRED=1
for group in dev test extra blind confirm; do
  node tests/compose-remove-street.mjs "$group" chrome
  STREET_FAST=1 STREET_OUTPUT="$STREET_OUTPUT/boxes-$group" node tests/compose-remove-boxes.mjs "$group" chrome
done
node tests/compose-street-speed.mjs chrome confirm
STREET_DETECT=1 node tests/compose-street-speed.mjs chrome confirm
node tests/compose-remove-scale.mjs
node tests/patch-find-corpus.mjs chrome
FIND_WIRES=1 node tests/patch-snap.mjs
node tests/patch-find.mjs
```

The box test saves rows and exits with a failing assertion for any unresolved box. Inspect saved rows even when the batch fails. Run the wire tests on the new checkout only.
