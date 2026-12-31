# Patch, spot repair and optics

Choose **Retouch** beside Auto in the Edit panel, click the bandage in the toolbar or press **Q**. **Edit → Optics & repair** also includes the lens controls. For layers, see [Retouch in Compose](compose.md#retouch-a-photo). All changes are reversible. A photo keeps these settings when another photo's color grade is pasted or synchronized.

Hold **Alt** or **Option** and scroll over the image to resize a mask brush, a patch or a selected spot repair. Scroll up to enlarge it and down to shrink it. One continuous wheel gesture on a repair takes one undo. With a selected patch, this changes the existing repair. Choose **New patch** to set the width for the next stroke instead.

## Remove a wire or a small distraction

Try the [Tokyo wire repair example](https://svelo.nachoestevo.com/?example=patch) and open a copy. Select a patch and toggle its eye icon to compare the cable with the repaired background.

**Find wires** in Develop searches the original photo. Press **Q**, choose **Patch → Find wires** and review the numbered paths. Switch between **Show wires** and **Preview** to see the result without adding a history step. Tap a number on the photo or in the panel to keep a rail, roof edge or cable. Tap it again to include it in the repair. The preview updates as you change the selection. **None** clears the selection so you can pick just one. **Apply** saves the chosen paths as editable Auto patches with one undo step. Escape cancels. A patch across the crop continues onto the original, so inspect it after changing the crop.

For a speck or small object, choose **Auto** and tap or paint over it. For an object with an irregular silhouette, try [Remove in Compose](compose.md#remove-an-object). To draw a cable yourself, follow these steps.

1. Press **Q** to open **Retouch → Patch** and leave **Auto** on. Choose [**Wire preset**](reconstruct/wire-preset.md). Drag between the two ends of a span and release. Svelo starts with an 8 px line and can fit a thinner, curved path. Look at the full result at 100%. Hold Space and drag to pan.
2. To keep a fixed width, set **Width (px)** a little wider than the mark. Width uses the original photo's pixels. For a wire about 3 px wide, try 5–6 px first. Press **[** to shrink it or **]** to enlarge it. Trace the wire with **Freehand**, drag between its ends with **Line**, or tap a blemish. Release to apply the correction.
3. Drag the white pin to reposition the patch. Adjust **Feather** to soften the edge and **Opacity** to bring back some of the original. Clear **Pins** to inspect the image or place a second stroke close to the first.
4. Draw again to add another repair with the same settings. To change the brush without modifying the selected patch, choose **New patch** in the repair menu. Each stroke is one undo step. Use the eye to bypass a repair or the trash button to delete it. **Done** or Escape hides the controls.

| Mode | Best for | How to refine it |
| --- | --- | --- |
| Auto | Wires, scratches, dust | Follow the center of the mark. Break a long stroke where the background changes abruptly. |
| Heal | Skin or fabric with a clean area nearby | Drag the colored pin, choose **Set source** or Alt-click on the photo. Adjust **Match color** to blend the source into the surrounding light. |
| Clone | Edges, lettering and repeating patterns | Move the source pin until the pattern lines up. Use a narrow brush and less feather for a sharp edge. |

Auto compares strips on opposite sides of the stroke along nine directions. It looks for a continuation of local edges and transfers fine texture from nearby pixels. For a faint mark over texture, it also measures the color difference across four nearby sections of the line. It drops the extremes in each channel and can apply the remaining correction to the original detail. A tap searches around the spot.

[Find wires](../lib/find-wires.js) samples a guide with a maximum long edge of 1,920 pixels. [Blood](../engine/src/wires.blood) looks for pairs of opposite edges along both axes. [Seed pairs](../engine/src/wire_seeds.blood) establish a direction. The [tracker](../engine/src/wire_trace.blood) follows arcs through short gaps and checks for a second cable at a stable offset. Each path must independently fit the [measured brightness profile](../engine/src/wire_profile.blood). On a native sRGB guide, a reliable subpixel fit can undo partial coverage while retaining the original leaf or edge detail. Opaque centers use nearby texture. Reduced guides, wide-gamut and scene-linear photos use the existing native signal sampler. See the [440-photo comparison](reconstruct/cables.md).

At most twelve suggestions appear. The search can miss faint, short or sharply bending cables. Power lines and architectural edges sometimes have similar profiles. Inspect signs and neighboring wires before applying. The search runs locally with the existing color engine, without loading a neural network.

The preset tests arcs in a narrow strip around the line. It checks support at both ends and looks for a competing parallel wire. If the curve is uncertain, it tries local centering and keeps the chosen brush width. A manual width change, Freehand, a different patch mode or switching off Snap disables automatic width fitting. Choose **Wire preset** again to restore it.

**Snap to wires** applies to new strokes in Auto. Choose a 2–16 px brush and keep the cable inside the stroke. With Line or Freehand, release to center the path on a distinct dark or light wire. For adjacent cables, try one preset drag per line. Turn snapping off to follow a tight corner manually or to keep an exact straight line. The toggle leaves existing patches unchanged. Undo removes the entire new stroke.

Snapping checks up to 96 cross-sections of the original. It accounts for gradual changes in brightness and checks that neighboring sections agree on the cable’s position. It can bridge up to five missing sections between consistent detections. Longer gaps and transparent areas keep the original trace. Short marks, uncertain signals and unfinished RAW previews keep the drawn path. The adjusted path uses the same project format as any other patch.

For long, faint wires, Auto also [measures the original](../lib/wire-signal.js) at 64 evenly spaced cross-sections. The 42 sections with the most similar backgrounds on either side help estimate how much light the wire blocks. Where copying a new strip would damage an edge, the renderer can correct the texture still visible through the wire. It falls back to the local repair for opaque lines, strong color shifts, uncertain measurements and short strokes.

The light-loss measurement runs when you finish a stroke or commit a change to its position or width. It reads at most 768 original pixels. Projects store three numbers per successful estimate, so changing the zoom, crop, orientation, lens corrections or color grade never resamples the line. You can patch a Fujifilm X-Trans RAW during development. The full-size bilinear preview uses a more conservative threshold because its softer edges can make opaque lines look faint. The finished demosaic keeps the estimate that you committed.

Check foliage, lettering and intersections at 100%. Where a thin cable crosses a sharp edge, a short Clone stroke with a source on the same edge can give a cleaner result. Svelo samples the original photo for every repair and composites overlaps in creation order. Earlier projects retain the Auto behavior used when each stroke was created. Redraw an existing patch to use the new wire treatment.

At a sharp turn, an estimate taken along the straight continuation of one segment can miss the next segment. Svelo falls back to the opposite strips if the outer sample would stray more than one brush radius from the neighboring line or the path reverses. This geometry fix can affect pixels around tight bends in strokes created with the first version 18 build. Strokes saved before version 18 never use the wire profile.

Patches and spots share a limit of 16 repairs per photo. Svelo keeps up to 128 points per patch in [sensor coordinates](../lib/patch.js), so the path stays on the subject after crop, straighten, rotation or flips. The [GPU pass](../render/patch.js) uses a fixed 36.25 KiB path texture. Tiled output loads the section of each stroke that can affect that tile, plus its sampling neighborhood. A distant manual source can increase this area beyond the GPU texture limit. Choose a nearer source or a smaller export size if that happens.

## Align architecture

1. Use **Crop → Straighten** first if the whole camera was tilted. Open **Optics & repair** and adjust **Distortion** until bowed lines appear straight.
2. Choose **Vertical** and trace a vertical edge of the building near either side of the photo. Svelo estimates the correction as you release the pointer. Use **Horizontal** on a receding horizontal edge near the top or bottom. Longer lines away from the center give more reliable estimates.
3. Refine either slider as needed. The image automatically enlarges to keep the corrected frame covered. For a line through the image center, use the manual sliders.
4. Check a high-contrast edge near the outer frame at 100% and adjust **Red fringe** and **Blue fringe** separately. These sliders shift the matching channels radially. They target lateral chromatic aberration. Defocus and purple fringing can require different corrections.

The guide fits the slope and intercept of one line at a time. The [lens model](../lib/optics.js) uses a projective mapping, one radial distortion term and independent channel scales. Adjustments are manual and do not depend on a lens profile database.

## Remove a dust spot

1. Choose **Spot**. Click the defect to use a nearby source or drag from the defect to choose an exact source. A white ring marks the target. The dashed accent ring marks the donor.
2. Drag either center to reposition it. Choose a donor with the same texture and similar light. Adjust **Size** and **Feather** to stay inside the area to repair.
3. Raise **Match light** to compensate for differences in brightness. At zero the tool copies donor texture unchanged before global editing. **Opacity** blends the result into the target.
4. Choose any repair from the menu to edit it. Toggle a spot off with its eye icon or remove it with the trash icon. **Done** or Escape hides the pins.

The [spot repair pass](../render/optics.js) compares eight surrounding samples on each side to estimate a luminance offset.

## Validation

Run `node --test tests/optics.test.js tests/patch*.test.js` for geometry, tile bounds, pin placement, signal estimation, history and project validation. With the development server active, open the [optics tests](http://127.0.0.1:4173/tests/optics.html) and [patch tests](http://127.0.0.1:4173/tests/patch.html).

The [Patch input test](../tests/patch-input.mjs) traces two wires with opposite brightness on a striped background and verifies the saved edits through the UI. With Chrome and Playwright WebKit available, run `node tests/patch-input.mjs`. Set `PLAYWRIGHT` to the Playwright module path if it is installed outside the project.

### Wire snapping

Run [`node tests/patch-snap.mjs`](../tests/patch-snap.mjs) to compare Auto with snapping off and on. With a 6 px brush, 2.7 px synthetic wires and tracing errors up to 2 px, snapping reduced total absolute RGB error over the nine full frames by 63.7% in Chrome and 63.8% in WebKit. All nine improved in each browser. Error was unchanged for accurate traces and those off by up to 0.9 px.

After fixing the detector settings, we ran a separate local check on 224 COCO photos. They share no IDs with the 470 photos used to develop and review the detector. Each browser rendered the same injected marks at a 2 px maximum tracing error. The comparison includes changes outside the marks.

| Browser | Less error vs. Snap off | Less error vs. previous Snap | Better / worse vs. previous Snap |
| --- | ---: | ---: | ---: |
| Chrome | 52.3% | 14.8% | 217 / 7 |
| WebKit | 52.1% | 14.5% | 213 / 11 |

All 224 frames improved over Snap off in each browser. Compared with the previous detector, individual frames had up to 3.1% more error. In a separate geometry check, the mean vertical distance from the synthetic wire center fell from 0.566 to 0.376 px in Chrome and from 0.565 to 0.374 px in WebKit, including traces that stayed put.

On the real Tokyo cables, the test moves each hand trace up and down 2 px with an 8 px brush. After snapping, each trace averaged less than 0.6 px from the hand reference. Local contrast ranged from 31–46 levels with Snap off, 4.2–7.9 with the previous detector and 3.4–5.9 with the updated detector. The original hand traces stayed unchanged. There is no clean reference for this photograph.

The fixed-width centering pass copies one small rectangle per cross-section when reading a JPEG. In 35 warm measurements on the Tokyo JPEG with a 10 px brush, median detection time fell from 1.9 to 0.3 ms in Chrome and from 22 to 3 ms in WebKit. These local timings exclude decoding and rendering.

### Auto repair

The [image test](../tests/patch-scenes.js) adds three curved wires and five dark spots to a copy of each photo. It offsets the brush center by up to 0.9 pixels to approximate an imperfect trace. The test compares the absolute RGB error relative to the clean image before and after repair. The whole-frame score also penalizes changes to undamaged neighbors. The browser page runs the nine bundled samples. A local run added 480 COCO validation images, for 3,912 patches per browser.

| Browser | Error reduction on marks | Error reduction over whole frames | Frames with lower total error |
| --- | ---: | ---: | ---: |
| Chrome 159 | 84.29% | 76.73% | 489 / 489 |
| WebKit 26 | 83.81% | 76.88% | 489 / 489 |

These figures describe synthetic marks on real photos. The smallest whole-frame improvement was 29.70%. Whole-frame error reduction with the previous Auto treatment was 72.04% in Chrome and 72.05% in WebKit. As a separate check, three hand-traced cables in the bundled Tokyo photograph dropped from roughly 32, 38 and 46 levels of local contrast to 4, 4 and 4. There is no wire-free reference for that photograph.

### Choosing a brush width

We repeated the eight repairs on **1,509 photos** including the original 489. The test used 2.7 px wires, a trace offset of up to 0.9 px and a fixed 12 px brush for the five spots. Each row covers 12,072 repairs per browser. The percentages pool absolute RGB errors before dividing. The last column shows the smallest whole-frame error reduction on any single image.

| Brush for wires | Browser | On marks | Whole frame | Worst frame |
| --- | --- | ---: | ---: | ---: |
| 4 px | Chrome | 78.30% | 77.19% | 47.31% |
| 5 px | Chrome | 84.68% | 82.95% | 46.93% |
| 6 px | Chrome | 85.21% | 82.57% | 41.01% |
| 6 px | WebKit | 84.91% | 82.63% | 41.38% |
| 10 px | Chrome | 83.76% | 76.15% | 8.44% |
| 10 px | WebKit | 83.27% | 76.29% | 9.19% |

All 1,509 photos had lower whole-frame error at 6 px than at 10 px in each browser. A surfer against white water and dark foliage (COCO 39785) had the smallest improvement at both widths. A wider stroke transfers more neighboring texture. A very narrow trace can leave some of the wire. Inspect the result at 100% before committing to a width on a real photo.

To reproduce the test, start Svelo, prepare the [four local COCO sets](masks/README.md) and use a separate Playwright installation. The [runner](../tests/patch-corpus.mjs) also accepts one set at a time and always adds the nine bundled photos. It prints one JSON report to standard output. Set `WIRE_WIDTH` in original pixels, or omit it for 10 px.

```sh
WIRE_WIDTH=6 node tests/patch-corpus.mjs chrome /path/to/checks /path/to/horizon-checks /path/to/landscape-checks /path/to/object-checks > patch-chrome.json
WIRE_WIDTH=6 node tests/patch-corpus.mjs webkit /path/to/checks /path/to/horizon-checks /path/to/landscape-checks /path/to/object-checks > patch-webkit.json
```

### Thin wires across edges

The [thin-wire test](../tests/patch-wire.js) draws eight curved or sharply bent lines 1.45 pixels wide. It changes each RGB channel by up to 14 levels and offsets the trace by up to 0.48 pixels. The browser page runs four bundled photos. A separate run used 448 COCO photos excluded from the initial thin-wire trials. The table reports mean absolute channel error on the wire core against the clean photo. Ranges cover both browsers.

| Local contrast in the clean image | Before repair | Auto before v18 | Auto v18–19 | Auto v20 |
| --- | ---: | ---: | ---: | ---: |
| Smooth, under 6 levels | 10.95 | 4.39 | 3.26–3.27 | 2.53–2.54 |
| Textured, 6 to 35 levels | 11.36 | 12.47 | 7.48–7.49 | 4.69 |
| Edge, over 35 levels | 11.29 | 26.72 | 16.05 | 7.09 |

Contrast is the average absolute RGB difference between pixels three rows above and below the wire. Compared with the local repair in versions 18 and 19, version 20 lowered the mean error at edges in 446 photos and tied in two. Individual crossings can still need a second pass.

The [opacity test](../tests/patch-transmission.js) composites 12 light and dark wires at widths of 0.95, 1.65 and 2.8 pixels. These results use the same 448 photos. Each row reports only pixels at edges over 35 levels, with coverage above 50%. The strongest lines keep the strip repair.

| Wire opacity | Before repair | Auto v18–19 | Auto v20 |
| --- | ---: | ---: | ---: |
| 10% | 10.31 | 17.96–17.97 | 8.87–8.88 |
| 25% | 25.47 | 21.37–21.38 | 20.30–20.31 |
| 55% | 55.64 | 28.73 | 28.72 |
| 100% | 102.85–102.87 | 31.03–31.04 | 31.03–31.04 |

In Chrome, a separate check injected the same marks into 800 × 640 crops of five real RAWs after demosaicing. It used the [X-T4, D750 and 5D Mark III samples](scene-input.md#reproduction-and-observations) and [RawNIND files 30428 and 29924](iso-check/README.md). Dark wires at 10% opacity averaged 3.48 levels on edges before repair, 13.75 with the local repair and 2.32 with the new estimate. Light wires at the same opacity averaged 26.27, 8.71 and 8.73. The gains vary with signal and noise. This test cannot reproduce how a particular lens or sensor would capture a real cable.

An additional local check injected 3,024 lines directly into the sensor samples before demosaicing eight Fujifilm files. It used the X-T4 and the seven X-T1 files in the [ISO comparison](iso-check/README.md). In Chrome, 10% opacity lines at edges averaged 16.00 levels with local repair, 7.20 when measured on the full-size preview and 6.82 when measured after development. Opaque lines averaged 15.61 in all three cases. Away from edges, 55% opacity marks averaged 3.65, 3.71 and 3.70 respectively.

### Native zoom and output

Run the [optional Patch stress test](http://127.0.0.1:4173/tests/patch-stress.html) in an active tab. It starts with Tokyo and accepts a local JPEG or RAF. It times 8 and 16 overlapping strokes, including paths at the 128-point limit. Each measurement includes a synchronous pixel read to wait for the GPU. These times exclude pointer input and UI work. The page then checks native samples against PNG16, packs the project in memory, decodes its original again and compares the two exports byte for byte.

With 16 paths of 128 points and a 48 px brush on the 4416 × 2944 JPEG, the fit preview took a median 12 ms in Chrome and 11 ms in WebKit on an M4 Pro. The p95 times were 14.1 and 13 ms over 25 samples. The same test on the X-T4 RAF reached 18.7 and 17 ms at p95. These are local measurements.

Separately, 80 estimates on warm sources took a median 0.4 ms in Chrome and 4 ms in WebKit on the large JPEG. The first estimate can trigger a native JPEG decode, which took up to 40.5 ms here. The RAW estimator reads the existing 16-bit frame directly and took at most 1 ms. None of this work runs while painting.

After rotation, mirroring and perspective corrections, the Tokyo photo, the large JPEG and the X-T4 RAF reproduced the same PNG16 bytes when reopened in each browser. Across 58, 64 and 74 native samples respectively, the largest difference from Display P3 export was below 0.6 of an 8-bit level. With a camera RAW, the stress page also reports the opacity test on full-resolution crops.

The fractional-width case reproduces a GPU rounding issue on a 2560 × 1707 preview. At certain radii, a pixel outside every segment could still start a full repair search. The renderer now requires an actual segment hit. In each browser, previews stayed byte-identical across this optimization for 24 and 48 px brushes, 0% and 24% feather, and both generations of Auto.

In both browsers, all 18 sampled points in two PNG exports agreed with the full preview, including a rotated, mirrored crop with lens corrections. A three-tile Display P3 PNG16 test retained 1,576 distinct red values in a repaired scene-linear ramp. On the [X-T4 RAF](fuji.md), eleven samples across a native 1840 × 296 crop matched the 16-bit P3 export within half an 8-bit level with noise reduction and sharpening active.

A local stress test applied 12 long curves and four straight lines, then adjusted perspective, distortion, fringe correction, straightening, rotation and mirroring. It compared the native Display P3 preview with full-resolution 16-bit P3 PNG output at 956 points on Tokyo (2560 × 1707), 1,745 on a Fujifilm JPEG (4416 × 2944) and 2,458 on the X-T4 RAF (6246 × 4170). Of those, 2,507 points lay within two pixels of a tile boundary. The maximum discrepancy was 0.65 of an 8-bit level. Restoring the project reproduced the exact PNG bytes within each browser.
