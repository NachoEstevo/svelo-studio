# Patch, spot repair and optics

Open **Edit → Optics & repair**. All changes are reversible. A photo keeps these settings when another photo's color grade is pasted or synchronized.

## Remove a wire or a small distraction

1. Press **Q** to open **Patch** and leave **Auto** on. Zoom to 100% to check the edges. Hold Space and drag to pan while zoomed in.
2. Set **Width (px)** a little wider than the mark. Width uses the original photo's pixels. Press **[** to shrink it or **]** to enlarge it. Trace the wire with **Freehand**, drag between its ends with **Line**, or tap a blemish. Release to apply the correction.
3. Drag the white pin to reposition the patch. Adjust **Feather** to soften the edge and **Opacity** to bring back some of the original. Clear **Pins** to inspect the image or place a second stroke close to the first.
4. Draw again to add another repair with the same settings. To change the brush without modifying the selected patch, choose **New patch** in the repair menu. Each stroke is one undo step. Use the eye to bypass a repair or the trash button to delete it. **Done** or Escape hides the controls.

| Mode | Best for | How to refine it |
| --- | --- | --- |
| Auto | Wires, scratches, dust | Follow the center of the mark. Break a long stroke where the background changes abruptly. |
| Heal | Skin or fabric with a clean area nearby | Drag the colored pin, choose **Set source** or Alt-click on the photo. Adjust **Match color** to blend the source into the surrounding light. |
| Clone | Edges, lettering and repeating patterns | Move the source pin until the pattern lines up. Use a narrow brush and less feather for a sharp edge. |

Auto compares strips on opposite sides of the stroke along nine directions. It looks for a continuation of local edges and transfers fine texture from nearby pixels. For a faint mark over texture, it also measures the color difference across four nearby sections of the line. It drops the extremes in each channel and can apply the remaining correction to the original detail. A tap searches around the spot.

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

Run `node --test tests/optics.test.js tests/patch.test.js` for geometry, tile bounds, pin placement, history and project validation. With the development server active, open the [optics tests](http://127.0.0.1:4173/tests/optics.html) and [patch tests](http://127.0.0.1:4173/tests/patch.html).

The [image test](../tests/patch-scenes.js) adds three curved wires and five dark spots to a copy of each photo. It offsets the brush center by up to 0.9 pixels to approximate an imperfect trace. The test compares the absolute RGB error relative to the clean image before and after repair. The whole-frame score also penalizes changes to undamaged neighbors. The browser page runs the nine bundled samples. A local run added 480 COCO validation images, for 3,912 patches per browser.

| Browser | Error reduction on marks | Error reduction over whole frames | Frames with lower total error |
| --- | ---: | ---: | ---: |
| Chrome 159 | 84.29% | 76.73% | 489 / 489 |
| WebKit 26 | 83.81% | 76.88% | 489 / 489 |

These figures describe synthetic marks on real photos. The smallest whole-frame improvement was 29.70%. Whole-frame error reduction with the previous Auto treatment was 72.04% in Chrome and 72.05% in WebKit. As a separate check, three hand-traced cables in the bundled Tokyo photograph dropped from roughly 32, 38 and 46 levels of local contrast to 4, 4 and 4. There is no wire-free reference for that photograph.

### Thin wires across edges

The [thin-wire test](../tests/patch-wire.js) draws eight curved or sharply bent lines 1.45 pixels wide. It changes each RGB channel by up to 14 levels and offsets the trace by up to 0.48 pixels. The browser page runs four bundled photos. A separate run used 448 COCO photos excluded from the initial thin-wire trials. The table reports mean absolute channel error on the wire core against the clean photo. Ranges cover both browsers.

| Local contrast in the clean image | Before repair | Previous Auto | New Auto |
| --- | ---: | ---: | ---: |
| Smooth, under 6 levels | 10.95 | 4.39 | 3.26–3.27 |
| Textured, 6 to 35 levels | 11.36 | 12.47 | 7.48–7.49 |
| Edge, over 35 levels | 11.29 | 26.72 | 16.05 |

Contrast here is the average absolute RGB difference between pixels three rows above and below the wire. Sharp edges remain difficult. On those pixels, Auto still introduced more error on average than leaving the faint wire in place.

### Native zoom and output

Run the [optional Patch stress test](http://127.0.0.1:4173/tests/patch-stress.html) in an active tab. It starts with Tokyo and accepts a local JPEG or RAF. It times 8 and 16 overlapping strokes, including paths at the 128-point limit. Each measurement includes a synchronous pixel read to wait for the GPU. These times exclude pointer input and UI work. The page then checks native samples against PNG16, packs the project in memory, decodes its original again and compares the two exports byte for byte.

With 16 paths of 128 points and a 48 px brush on the 4416 × 2944 JPEG, the fit preview took a median 11.8 ms in Chrome and 11 ms in WebKit on an M4 Pro. The p95 times were 13.2 and 13 ms over 25 samples. The same test on the X-T4 RAF reached 16.7 and 15 ms at p95. These are local measurements.

The fractional-width case reproduces a GPU rounding issue on a 2560 × 1707 preview. At certain radii, a pixel outside every segment could still start a full repair search. The renderer now requires an actual segment hit. In each browser, previews stayed byte-identical across this optimization for 24 and 48 px brushes, 0% and 24% feather, and both generations of Auto.

In both browsers, all 18 sampled points in two PNG exports agreed with the full preview, including a rotated, mirrored crop with lens corrections. A three-tile Display P3 PNG16 test retained 1,576 distinct red values in a repaired scene-linear ramp. On the [X-T4 RAF](fuji.md), eleven samples across a native 1840 × 296 crop matched the 16-bit P3 export within half an 8-bit level with noise reduction and sharpening active.

A local stress test applied 12 long curves and four straight lines, then adjusted perspective, distortion, fringe correction, straightening, rotation and mirroring. It compared the native Display P3 preview with full-resolution 16-bit P3 PNG output at 956 points on Tokyo (2560 × 1707), 1,745 on a Fujifilm JPEG (4416 × 2944) and 2,458 on the X-T4 RAF (6246 × 4170). Of those, 2,507 points lay within two pixels of a tile boundary. The maximum discrepancy was 0.65 of an 8-bit level. Restoring the project reproduced the exact PNG bytes within each browser.
