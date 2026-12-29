# Reconstruction 2.0 · 300 photos

In **Compose → Retouch → Remove**, mark a distraction. **Auto fill** measures nearby detail and explains its suggestion. **Preview** starts with Smooth. Compare **Generate → Natural**, **Detail** and **Soft** at 100%. Use **Erase** over anyone you want to keep. Turquoise areas stay protected even where the margin would have covered them. **Add** and **Lasso** can select them again.

## What changed

- [Blood](../../engine/src/planes.blood) fits a second family of lines to the rejected correspondences when at least three more edges agree. Horizontal and vertical passes reuse the same WASM scratch space. At a crossing, the renderer chooses a single supported projection.
- [Surface reconstruction](../../engine/src/surfaces.blood) transfers fine and wider contrast from intact transverse samples at one and three pixels. It checks the entire path to every tap. The gain ramps up inside the edge, then fades. A contrasting one-pixel island still anchors its nearest neighbor.
- The [profile search](../../lib/compose/structure.js) reuses overlapping seven-row sums. [Matching](../../engine/src/match.blood) rejects impossible proposals after the first four taps and tests nearer donors earlier. The existing local neural predictor and the donor search budget are unchanged.
- Detail and Soft vary the donor proposals, patch spacing, prediction weight and texture gain. Each runs on demand. The draft caches compressed repairs, drops them on refinement and saves only the applied layer. The original remains intact.
- The detector keeps clean space around the box when its extra context would have reached the frame edge. A very large upright selection may include a rider and a vehicle together. In that case Svelo can intersect the initial mask with the local people model. Review the new outline before applying it.

## Two comparisons on every photo

The reference is [c8eca0b](https://github.com/NachoEstevo/svelo-studio/commit/c8eca0b7e9a862cf3a1fb535b5341d533a86f755). The original [80 COCO val2017 photos](../../tests/compose-street-samples.mjs) include 20 tuning photos and 60 established regression cases. The [220 additional photos](../../tests/compose-extra-samples.mjs) were frozen before measuring the fill. All 300 have distinct IDs and decoded image content. The new set includes 88 scenes tagged with traffic categories and 132 more varied scenes. Median annotated person area was 3,770 px² compared with 3,008 px² in the first 80. Comparisons pair the same images, masks and offsets in both builds.

1. Remove the actual person using the annotated silhouette with a three-pixel margin. Check coverage, timing and visual plausibility. The true background is unknown.
2. Shift the same silhouette onto visible content away from annotated people, fill it with magenta and reconstruct it. The original pixels give a reference. These scores quantify the second task. They cannot prove that an invisible object was recovered correctly.

### Generate · Natural, Chrome 159

Lower is better. Each photo has equal weight. Local texture error measures the gap in average absolute luminance differences at the indicated distance within 16 × 16 cells, weighted by valid pairs. This keeps errors in smooth and busy parts from canceling. Signed gradient error separately tests whether edges are in the right place. Line error compares signed contrast on verified straight edges, with 293 usable photos. Margin error charges changes outside the silhouette per hidden pixel.

| Error | Original 80 | Additional 220 | Evaluation 280 | All 300 |
| --- | ---: | ---: | ---: | ---: |
| Local texture, 1 px | 6.299 → 6.061 | 4.869 → 4.906 | 5.241 → 5.216 | 5.251 → 5.214 |
| Local texture, 4 px | 11.974 → 11.274 | 9.117 → 8.989 | 9.828 → 9.568 | 9.879 → 9.598 |
| Whole-hole contrast, 4 px | 10.501 → 9.671 | 7.793 → 7.566 | 8.451 → 8.091 | 8.515 → 8.127 |
| Lines | 60.769 → 59.075 | 54.840 → 54.118 | 56.080 → 55.262 | 56.458 → 55.471 |
| RGB | 31.112 → 31.115 | 24.256 → 24.338 | 25.837 → 25.927 | 26.085 → 26.145 |
| Margin | 12.108 → 11.935 | 7.699 → 7.586 | 8.882 → 8.757 | 8.875 → 8.746 |
| Signed gradient, 1 px | 17.228 → 17.359 | 14.110 → 14.036 | 14.936 → 14.913 | 14.942 → 14.922 |
| Signed gradient, 4 px | 27.529 → 27.688 | 21.987 → 21.976 | 23.395 → 23.436 | 23.465 → 23.499 |

The local 4 px gap fell on 66/80 original photos and 129/220 new photos. Across the 280 evaluation cases, it fell 2.65%. On the new 220, the 1 px gap rose 0.75%. RGB error rose 0.23% overall. WebKit 26 showed the same tradeoff across 300 photos. The local 4 px gap fell 2.49%, line error fell 1.82% and RGB error rose 0.25%.

Auto picked Generate for 297 real silhouettes and Texture for three. The set favors complex backgrounds. Auto uses only exterior cues, so compare the alternatives manually when a pattern or color looks wrong. On the 280 shifted silhouettes, Texture preserved 4 px contrast slightly better than Generate (9.411 versus 9.568), with larger RGB error (28.911 versus 25.927) and more broken lines (64.573 versus 55.262).

## From an actual box in Compose

The separate [browser test](../../tests/compose-remove-boxes.mjs) imports each JPEG into a fresh Chrome page, draws the annotated bounding box without supplying the silhouette, opens Preview and switches to Generate. The previous 80 use the existing run on the same Chrome release. The two failed cases in the additional 220 were used to diagnose and correct detection, so this is a regression test. A missing output counts as zero changed pixels. Changes count when any RGB channel differs by more than three codes.

| Chrome, 300 boxes | Previous | Current |
| --- | ---: | ---: |
| Previews completed | 298 | 300 |
| Average selection IoU | 75.46% | 75.54% |
| Target covered by selection | 84.74% | 84.60% |
| Target changed by Generate | 94.68% | 95.12% |
| Neighbor pixels changed per target area | 6.99% | 7.03% |
| Detection median / p95 | 197.6 / 200.2 ms | 197.5 / 199.4 ms |
| Generate click to preview median / p95 | 98.4 / 115.2 ms | 98.4 / 115.2 ms |

Completion does not imply a convincing removal. On #499622, the person check misses parts of the rider. On #522889, the box no longer reaches the frame edge, but includes a nearby person. Neighbor spill on the 117 overlapping cases averaged 17.76% of target area, compared with 0.17% on the other 183. Use the turquoise Erase brush to protect faces and hands. Check small letters and repeated features for invented content.

## Engine timing

The [interleaved test](../../tests/compose-street-speed.mjs) uses one browser with two origins. It decodes the photo and rasterizes the same silhouette before timing. After eight warm-ups, it alternates six trials per version per image, reversing the starting tab between photos. Each image contributes the third sorted time of six. This excludes file loading, the detector, model initialization, PNG encoding and presentation. Timings depend on the device, concurrent work and browser timer precision.

| Per-image median / p95, milliseconds | Previous | Current |
| --- | ---: | ---: |
| Chrome original 80 | 6.3 / 8.9 | 6.3 / 9.0 |
| Chrome additional 220 | 6.7 / 10.6 | 6.7 / 10.6 |
| Chrome all 300 | 6.6 / 10.6 | 6.6 / 10.5 |
| WebKit all 300 | 7 / 11 | 7 / 11 |
| Chrome all 300, repeat | 6.5 / 10.3 | 6.5 / 10.3 |
| WebKit all 300, repeat | 6 / 10 | 7 / 11 |

The repeat reversed browser order after the box tests. Chrome means changed from 6.949 to 6.948 ms and from 6.804 to 6.799 ms. WebKit reported whole milliseconds per trial. Its means shifted from 7.013 to 6.907 ms and from 6.817 to 6.860 ms. The second WebKit pass was slightly slower. The runs do not demonstrate a universal speedup.

A separate [scale check](../../tests/compose-remove-scale.mjs) uses synthetic silhouettes over a grid. At 1,000 px high, the 8-bit / 16-bit medians were 62.8 / 66.6 → 62.8 / 66.9 ms in Chrome and 54 / 60 → 53 / 60 ms in WebKit. These figures cover a bounded patch, not the development time of a full RAW.

## Reproduce

Follow the [local dataset instructions](README.md#testing-on-urban-photographs). Serve the reference on 4174 and this revision on 4173. Run the current tests against both. Set PLAYWRIGHT to the local Playwright entry point if needed. The JPEGs and generated crops stay outside the repository.

```sh
export REPAIR_COCO=/path/to/val2017
for browser in chrome webkit; do
  PORT=4173 REFERENCE_PORT=4174 node tests/compose-street-speed.mjs "$browser"
  for split in dev test extra; do
    PORT=4174 STREET_OUTPUT=/tmp/old-$browser node tests/compose-remove-street.mjs "$split" "$browser"
    PORT=4173 STREET_AUTO=1 STREET_OUTPUT=/tmp/new-$browser node tests/compose-remove-street.mjs "$split" "$browser"
    node tests/compose-compare-street.mjs "/tmp/old-$browser/$split-$browser.json" "/tmp/new-$browser/$split-$browser.json"
  done
done
PORT=4173 REFERENCE_PORT=4174 node tests/compose-remove-scale.mjs
for group in all extra; do
  PORT=4173 STREET_OUTPUT=/tmp/boxes-$group node tests/compose-remove-boxes.mjs "$group" chrome
done
```
