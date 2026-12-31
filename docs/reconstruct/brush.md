# Quick brush

In **Compose**, press **Q** and choose **Remove → Quick brush**. Or open **Cmd/Ctrl K** in either workspace and type **Quick brush**. Set the brush just wider than the object. Tap it or paint through the middle, including the edges. When you release, Svelo fits the selection, chooses a fill and shows a preview.

Press **C** to compare and **100%** to check the boundary. **Refine selection** lets you paint missed areas with **Add** or protect a neighbor with **Erase**. **Apply** puts the repair on a separate layer and leaves Quick brush ready. **Cancel** discards the draft. For long wires, use [Find wires](cables.md). For people or a shadow that needs careful protection, use [Object or Lasso](../compose.md#remove-an-object).

## What the brush can infer

The [Blood kernel](../../engine/src/brush_outline.blood) compares paths from the middle of the stroke and the unpainted background. A sharp color change is more expensive to cross. It trims painted pixels that clearly belong to the outside and never grows the original stroke. A pure distance measurement prevents a large brush from cutting into flat color. The separate **Margin** control still expands the repair by three native pixels by default.

The brush samples a local preview up to 65,536 pixels with a 512 px side limit. Larger strokes, very small taps, transparent crops and ambiguous edges keep the painted shape. The [mask tile](../../lib/compose/outline-stroke.js) keeps its coordinates on the full layer. The worker projects it onto the original at native precision. Ordinary Add and Erase strokes remain manual. No new model, upload or service is needed.

## Real objects

The [60 annotated objects](../../tests/patch-object-samples.mjs) come from the same 440 COCO val2017 photographs. The gestures are 13 taps and 47 straight strokes chosen by looking at the photograph and its annotation. They are deliberately well centered. We used the first 20 for development and checked the remaining 40 separately. Each percentage is a mean over photographs.

| Selection measure | Chrome Add | Chrome Quick | WebKit Add | WebKit Quick |
| --- | ---: | ---: | ---: | ---: |
| Intersection over union, all 60 | 66.56% | 78.99% | 66.58% | 79.01% |
| Intersection over union, remaining 40 | 66.10% | 77.29% | 66.14% | 77.32% |
| Object covered before margin | 99.77% | 97.20% | 99.77% | 97.15% |
| Fully covered with 3 px margin | 100.00% | 99.96% | 100.00% | 99.96% |
| Fully opaque repair area relative to Add | 100% | 86.59% | 100% | 86.55% |

The outline improved on 59 of 60 objects in Chrome and 58 in WebKit. The least complete Quick selection covered about 97.8% after the margin. Check fine protrusions and shadows before applying. The hidden background in a real object photograph is unknown.

## Known backgrounds

The figures below describe the [first Quick brush release](https://github.com/NachoEstevo/svelo-studio/commit/8f16085). See [the same tests with pattern recovery](patterns.md#full-corpus) for updated quality and latency.

We placed one of the 60 real cutouts over the known background in each of the [same 440 frames](../../tests/compose-street-sets.mjs), using the shifted evaluation location. A deterministic schedule reuses cutouts across backgrounds. These are composites. Hard cutout edges can be easier to detect than hair, shadows or a blurred object in a camera frame.

We compared **Add → Auto fill** on [the reference release](https://github.com/NachoEstevo/svelo-studio/commit/6432710) with **Quick brush**, with identical inputs and a 3 px margin. Each error sums absolute channel differences against the original clean photo and divides by three times the object area. The outside term charges damage in the margin and feather. An uncovered piece of the object counts even if outside the repair rectangle.

| Mean per photograph | Chrome Add | Chrome Quick | WebKit Add | WebKit Quick |
| --- | ---: | ---: | ---: | ---: |
| Error under the object | 22.75 | 21.60 | 22.71 | 21.63 |
| Error outside the object | 29.79 | 21.80 | 29.77 | 21.82 |
| Combined error | 52.54 | 43.40 | 52.47 | 43.46 |

Total error dropped 17.4% in Chrome and 17.2% in WebKit. Most of the gain came from changing less surrounding detail. Chrome had 433 better frames, six worse and one tie. WebKit had 432 better, seven worse and one tie. In image 425702, the inserted backpack hid the tip of a surfboard. Both fills lost part of the board and the Quick result cut it shorter. A precise mask alone cannot determine where a hidden shape ends.

## Timing

Median / p95 in milliseconds across 440 photos on an M4 Pro, served locally. We alternate the order of the two versions. The warm path measures three calls per image in a page with the decoded input, including fitting, reading the mask, choosing the fill and producing the repair pixels. The packed path measures one fresh worker per photo and version on identical PNG inputs, from the completed gesture through encoding the selection, opening the original, loading the local runtime when needed and returning the 16-bit patch. Both exclude human interaction, drawing the final layer and export.

| Operation | Chrome Add | Chrome Quick | WebKit Add | WebKit Quick |
| --- | ---: | ---: | ---: | ---: |
| Warm repair | 4.9 / 6.7 | 4.4 / 6.3 | 5 / 6 | 4 / 6 |
| Packed patch | 62.8 / 70.3 | 57.6 / 64.6 | 89 / 97 | 81 / 88 |

## Reproduce

Use the [same setup as the cable tests](cables.md#reproduce), with the current server on `PORT` and the reference on `REFERENCE_PORT`. Set `COCO_INSTANCES` to the val2017 instances JSON if it is outside the parent of `REPAIR_COCO`. Use a separate `STREET_OUTPUT` directory for each browser. Set `STREET_CROPS=1` to save the clean, covered and repaired views of each test.

```sh
for browser in chrome webkit; do
  node tests/patch-object-corpus.mjs "$browser"
  node tests/compose-quick-corpus.mjs "$browser"
  STREET_WORKER=1 node tests/compose-quick-corpus.mjs "$browser"
done
node tests/compose-remove.mjs
```
