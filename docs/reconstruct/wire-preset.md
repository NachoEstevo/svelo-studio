# Following a cable from two endpoints

In Develop, press **Q → Patch → Find wires** first. Preview the proposed repairs. For a missed cable, choose **Wire preset** and drag a straight line between two visible ends. Svelo fits the curve on release. Use one drag per span between poles. Check the result at 100%, especially where the wire crosses a sign. Undo removes the stroke.

The preset starts with an 8 px brush where the image size allows it. If the evidence supports a narrower line, Svelo reduces the width of that patch. To use an exact width, set **Width (px)** yourself. To keep an exact path too, turn off **Snap to wires**. Use **Freehand** for a sharp turn. Choose **Wire preset** again to return to automatic fitting.

In [Compose](../compose.md#retouch-a-photo), select an unlocked photo and choose **Q → Patch → Wire preset**. A stroke creates a separate repair layer. Svelo samples the original layer and stores the repair as a 16-bit PNG in its color space. Whole-photo detection is available in Develop.

## What the drag tells Svelo

The two coordinates constrain a search in a [narrow strip](../../lib/wire-guide.js) around the stroke. [Blood](../../engine/src/wire_guide.blood) checks 24–96 cross-sections. It tests dark and light peaks, estimates a bend and refines the curve against subpixel samples. A consistent second peak at a fixed distance can indicate another wire. If the two endpoints are ambiguous or the candidate crosses transparency, the preset declines the arc and tries the existing local centering method. When that method finds no support, the original stroke still applies.

On very close pairs, both gestures can follow the same high-contrast line. For a second drag, Blood looks for two distinct peaks 1.5–3.25 pixels apart. It fits their midpoints, estimates the gap and tests which line lies closer to both endpoints. Svelo switches only if the initial curve overlaps an active repair and the other curve remains free. It samples beyond the adjacent strand within the original brush width. In Compose the hints come from unchanged repair layers in the current session. The saved pixels are independent of those hints.

A small crop of at most 262,144 pixels can supply the curve, local centering and the final color measurement. Larger JPEG regions use sparse samples. Linear and 16-bit inputs use the existing pixel data. A fit needs a single line segment of at least 70 native pixels. Short drags, lens-corrected paths with several segments and unfinished RAW previews do not receive this arc fit.

## Tests on original cables

We simulated the drag using only the two endpoints of each [hand trace](../../tests/patch-wire-paths.mjs). We kept the interior points for scoring. The same 75% coverage threshold, two-pixel tolerance and one-to-one assignment apply as in the [automatic test](cables.md#short-wires-in-unmodified-photos). Each offset is a separate pass over the same traces. Positive and negative refer to opposite sides of the chord. We used 40 spans to diagnose failures and kept the other 26 outside the 440-photo collection and preset development.

| Spans reached by a drag | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| 40 diagnostic, endpoints | 28 | 31 | 28 | 31 |
| 40 diagnostic, +2.5 px | 15 | 27 | 15 | 26 |
| 40 diagnostic, −2.5 px | 7 | 23 | 7 | 23 |
| 26 separate, endpoints | 9 | 14 | 9 | 15 |
| 26 separate, +2.5 px | 9 | 14 | 9 | 14 |
| 26 separate, −2.5 px | 5 | 8 | 5 | 8 |

The centered drags gained four diagnostic spans and lost one in both browsers. On the separate set they gained five in Chrome and six in WebKit, with no lost spans. There are only ten images in that separate set. Mean coverage across its 26 spans rose from 50.73% to 69.03% in Chrome and from 50.94% to 69.34% in WebKit.

On the [2,560 px Shinjuku photograph](../../tests/patch-snap.mjs), each straight drag followed an entire hand trace within two pixels in both browsers. All three spans passed with the endpoints indicated and again when shifted two pixels either way. Measured width came to about 3.3 px. Local contrast fell from about 32, 38 and 46 levels to 4.5, 5.7 and 3.9. A correct path can still leave a faint line or a bright rim. None of these original cables has a clean reference.

### When two strokes follow one wire

The two-pixel tolerance overlaps on the sunset photo, COCO 534827. The [first arc fit](https://github.com/NachoEstevo/svelo-studio/commit/e58d682) passed both coverage checks even though the paths almost coincided. We used this image for diagnosis. The [additional check](../../tests/patch-wire-real.mjs) measures median vertical separation across columns 55–472. It also measures how far the nine central pixels differ in brightness from a linear interpolation between three-pixel strips of sky above and below the pair. Contrast is in levels out of 255. The original measures 8.10 in Chrome and 8.11 in WebKit.

| Version | Chrome gap, px | Chrome contrast | WebKit gap, px | WebKit contrast |
| --- | ---: | ---: | ---: | ---: |
| Earlier straight strokes, 6432710 | 3.00 | 7.90 | 3.00 | 7.90 |
| First arc fit, e58d682 | 0.16 | 4.72 | 0.14 | 4.78 |
| [Pair fit](https://github.com/NachoEstevo/svelo-studio/commit/b8d2cf6) | 1.35 | 3.15 | 1.37 | 3.16 |

Separation alone can favor straight strokes that miss both cables. Compare coverage and residual contrast together. A small trace remains near the left pole. In the separate set, COCO 57149 also retains a bright rim despite three passing traces.

## Stress test on the same 440 photographs

The [reference](https://github.com/NachoEstevo/svelo-studio/commit/6432710) and [preset update](https://github.com/NachoEstevo/svelo-studio/commit/b8d2cf6) used the same five injected cables and clean frames as [Find wires](cables.md). For this Develop test a [simulated gesture](../../tests/wire-gestures.mjs) targets each span, offset by two pixels perpendicular to the chord. The sign alternates with photo ID and line index. Every stroke stays applied, even when it misses. A path must cover 75% of the target within 1.25 px. These counts measure the response to a hint. Only Find wires locates spans without hints.

| Five drags per photo | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Reached / 2,200 | 184 | 1,601 | 181 | 1,606 |
| Thin singles / 440 | 39 | 335 | 37 | 332 |
| Crossings / 880 | 103 | 700 | 103 | 701 |
| Parallel spans / 880 | 42 | 566 | 41 | 573 |
| Both parallel lines / 440 pairs | 1 | 241 | 1 | 244 |
| Full-frame error reduction | −18.19% | 43.94% | −18.02% | 43.53% |
| Reduction in 80 foliage regions | −68.40% | 2.74% | −67.94% | 3.20% |

Error includes all damage outside the wires. Negative reduction means applying all five drags made the result worse than leaving the added cables alone. Compared with the previous preset, the new one improved 417 photos, lost 18 and tied 5 in Chrome. WebKit had 413 improvements, 20 losses and 7 ties. Compared with leaving the cables untouched, 75 and 82 photos respectively had more error. The injected pairs are spaced 3.25–6.75 px apart. The final adjustment for touching wires left all 440 coverage and error results unchanged from e58d682. The automatic detector handled parallel runs and crossings over foliage better in this test.

### Crossings in vegetation

In the [same 80 circles](cables.md#what-happens-at-the-crossing-itself), we scored only the two crossing sections within each circle and measured error at the intersection. These measurements use the offset gestures and keep all five marks. They belong to the same inputs as the 440-photo test.

| Inside vegetation | Chrome previous | Chrome current | WebKit previous | WebKit current |
| --- | ---: | ---: | ---: | ---: |
| Traced sections / 160 | 27 | 122 | 27 | 123 |
| Both crossed sections / 80 | 7 | 50 | 7 | 52 |
| Error reduction within 8 px | −35.79% | 9.62% | −34.96% | 10.47% |

The gestures helped locate the lines. The automatic tool left less RGB error in vegetation, including at the center of the crossing. A poorly placed gesture can replace visible foliage, especially when the fit falls back to the full brush. Try Find wires first, then guide only the missing sections.

## Latency

We alternated both builds on an M4 Pro, using the same decoded input for each pair. The table reports median / p95 milliseconds across 440 photos after taking the median of three runs per photo. One operation processes **all five strokes**. Rendering includes a CPU readback. These timings exclude opening the app, RAW development, hand movement and export. WebKit spent much more time on repeated image reads in the previous preset.

| Five strokes | Previous | Current |
| --- | ---: | ---: |
| Chrome, fit and sample | 4.8 / 5.1 | 3.4 / 3.9 |
| Chrome, through readback | 6.6 / 7.1 | 5.2 / 5.9 |
| WebKit, fit and sample | 93 / 114 | 4 / 4 |
| WebKit, through readback | 94 / 115 | 5 / 6 |

The median through readback fell for all 440 matched pairs in each browser. These are warm Develop measurements. Compose also creates a worker on demand and encodes a layer, so its times differ.

## Reproduce

Use the [same servers, images and Playwright setup](cables.md#reproduce). Use the current scripts for both servers. Keep separate output directories per revision. Run the paired speed test only once per browser with the new build on PORT and the previous one on REFERENCE_PORT.

```sh
for browser in chrome webkit; do
  WIRE_PRESET=1 node tests/patch-wire-detail.mjs "$browser"
  WIRE_PRESET=1 node tests/patch-wire-detail.mjs "$browser" foliage
  WIRE_PRESET=1 node tests/patch-wire-real.mjs "$browser"
  WIRE_PRESET=1 node tests/patch-wire-real.mjs "$browser" extra
done
```

On the new build, run `WIRE_PRESET=1 node tests/patch-wire-speed.mjs chrome` and repeat with `webkit`. Use `WIRE_PRESET=1 FIND_WIRES=1 node tests/patch-snap.mjs` to check the Tokyo image and `node tests/patch-input.mjs` to exercise the actual preset, width change, undo and redo. Use `node tests/compose-retouch.mjs` for the [layer workflow](https://github.com/NachoEstevo/svelo-studio/commit/3e0448d), including an explicit width override and a native Display P3 PNG export.
