# Repeating details in Remove

Open **Compose → Retouch (Q) → Remove**. Try [Quick brush](brush.md) over the distraction, or make a selection and choose **Preview → Generate → Natural**. Leave a few visible repetitions on both sides. Check the joint at **100%**. If the spacing changes or two surfaces meet, compare **Detail** and **Soft** before applying.

## What Blood checks

[Blood](../../engine/src/repeat.blood) looks for a translation that keeps the same color and spacing across a small selection. It tests 32 points on the four sides of the bounding box, looking outwards. The four best candidates can move up to 28 pixels along either axis. For each candidate the kernel checks both ends of each masked run, including separate runs around protected areas. It measures RGB error and compares aligned luminance samples to deliberately offset samples.

If both sides agree, it interpolates between the nearest visible repetitions in the source bit depth. This preserves the spacing while letting light change across the hole. It skips neural inference for that patch. The existing model and runtime still load when Generate starts. No weights changed. Boxes outside 8–160 native pixels on either side, crops that exceed the shared scratch space, ambiguous repeats and other variations use the [usual generator](README.md#what-runs-on-the-device).

The technique needs another visible copy. It cannot read missing words or establish the original end of a hidden object. It can extend a regular surface through something that should interrupt it.

## Comparison with [the previous release](https://github.com/NachoEstevo/svelo-studio/commit/6432710)

We fixed [40 locations](../../tests/compose-repeat-regions.mjs) in the original [440 COCO val2017 photos](../../tests/compose-street-sets.mjs) before measuring the repairs. We looked for regular spacing on the unobstructed images and checked the candidates by eye. Seven photographs belonged to the development set. Each location received a tap and a short diagonal stroke with a three-pixel repair margin. The [runner](../../tests/compose-repeat.mjs) covers the pixels in magenta and checks full coverage. Auto chose Generate for all of these trials.

Combined error sums absolute RGB differences from the clean image, including changes outside the mark, divided by three times the number of covered pixels. Gradient error compares signed luminance changes between adjacent pixels inside the mask on both axes. Values use an 8-bit scale, averaged per case. Lower is better.

| Photographic details | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Combined error, 80 repairs | 48.89 | 44.70 | 48.88 | 44.69 |
| Gradient error, 80 repairs | 15.51 | 14.57 | 15.52 | 14.59 |
| Combined error, 66 outside development | 51.14 | 46.72 | 51.13 | 46.72 |

In both browsers, 18 of 80 repairs improved, 62 were unchanged and none got worse. Of those improvements, 15 were outside development. Roof ridges, boards and siding benefited. An irregular brick wall in image 526728 still looks soft. This is a targeted sample of repeating surfaces.

A separate [controlled test](../../tests/compose-repeat-cases.mjs) uses brickwork, windows, a repeated letter, roof ridges and shutters. It varies the angle and perspective, bit depth (8 or 16) and mask shape. In both browsers, 70 of 80 improved and ten tied. Combined error fell from 51.70 to 11.77 and gradient error from 17.94 to 5.88. These synthetic repetitions are much more regular than those in photographs.

## Full corpus

We reran the [small-object test](brush.md#known-backgrounds) with the same strokes and cutouts, then the [original street test](refinement.md) with the original person masks and their fixed translations. Only the translations have a known clean background for the people. The 440 saved crops at the original person locations were byte-identical to the reference in each browser.

| Mean error over 440 | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Small object, inside | 22.75 | 21.35 | 22.71 | 21.36 |
| Small object, outside | 29.79 | 21.64 | 29.77 | 21.64 |
| Small object, combined | 52.54 | 42.99 | 52.47 | 43.00 |
| Shifted person mask, combined | 33.6449 | 33.6420 | 33.6384 | 33.5885 |

Compared to Add + Auto, Quick brush with this version improved 432 composites in each browser, lost seven and tied one. Most of the improvement comes from the smaller affected area. Compared to [Quick brush alone](https://github.com/NachoEstevo/svelo-studio/commit/8f16085), the pattern pass reduced mean error another 0.95% in Chrome and 1.05% in WebKit. Twenty cases improved in each browser, three worsened in Chrome and two in WebKit.

Results on the shifted person masks were essentially flat. Chrome had three wins and one loss, WebKit four wins and one loss. Image 86755 regressed in both. The outside error in Chrome rose from 8.3887 to 8.3898. A lower average does not guarantee a better repair of a particular subject.

## Latency

Median / p95 in milliseconds over the same 440 inputs, on an M4 Pro with local servers. The versions ran in alternating order. [Quick brush timing](brush.md#timing) includes selection fitting. Packed preview includes a fresh worker, mask encoding, opening the source PNG and returning the 16-bit patch. [Warm Generate](../../tests/compose-street-speed.mjs) uses the original person mask and takes the lower median of six calls on each decoded input. These are separate tests. They exclude RAW development, user input, drawing the final layer and export.

| Operation | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Small object, warm | 4.9 / 6.7 | 4.4 / 6.4 | 5 / 6 | 4 / 6 |
| Small object, packed preview | 62.8 / 70.3 | 57.9 / 65.0 | 91 / 100 | 83 / 94 |
| Warm Generate, person mask | 6.8 / 10.6 | 6.7 / 10.2 | 7 / 11 | 7 / 10 |

For [larger masks](../../tests/compose-remove-scale.mjs) the pattern pass is skipped. At 1,000 pixels tall, median Generate time over nine 16-bit calls went from 63.7 to 61.0 ms in Chrome and 59 to 56 ms in WebKit. The [transfer code](../../engine/reconstruct.js) uses larger bands within the existing scratch space. Blood [checks patch cost in batches](../../engine/src/match.blood) and [accumulates four adjacent samples before converting to floating point](../../engine/src/blend.blood).

## Reproduce

Use the [wire test setup](cables.md#reproduce) and set `COCO_INSTANCES` if the annotations are outside the parent of `REPAIR_COCO`. Run these scripts from the current checkout with `PORT` pointing first at the reference and then the candidate. Use different existing `STREET_OUTPUT` directories per revision and browser.

```sh
node tests/compose-repeat.mjs chrome
for split in dev test extra blind confirm; do
  STREET_PAIRED=1 STREET_AUTO=1 node tests/compose-remove-street.mjs "$split" chrome
done
```

Repeat with `webkit`. For paired timing set `PORT` to the current server and `REFERENCE_PORT` to the reference. Run the [Quick brush commands](brush.md#reproduce), `node tests/compose-street-speed.mjs chrome confirm`, the same command with `webkit` and `node tests/compose-remove-scale.mjs`. Run the timing jobs one at a time.
