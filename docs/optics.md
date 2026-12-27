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

Auto compares strips on opposite sides of the stroke along nine directions. It looks for a continuation of local edges and transfers fine texture from nearby pixels. A tap searches around the spot. Dense foliage, lettering, crossings and features wider than the stroke can leave visible remnants. Inspect the result and use a manual source where needed. Svelo samples the original photo for every repair and composites overlaps in creation order.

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
| Chrome 159 | 84.05% | 72.04% | 489 / 489 |
| WebKit 26 | 83.31% | 72.05% | 489 / 489 |

These figures describe synthetic marks on real photos. The weakest whole-frame improvement was 8.75%. As a separate check, three hand-traced cables in the bundled Tokyo photograph dropped from roughly 32, 38 and 46 levels of local contrast to 4, 4 and 4. There is no wire-free reference for that photograph. Inspect lettering and other fine details at native size.

In both browsers, all 18 sampled points in two PNG exports agreed with the full preview, including a rotated, mirrored crop with lens corrections. A three-tile Display P3 PNG16 test retained 1,576 distinct red values in a repaired scene-linear ramp. On the [X-T4 RAF](fuji.md), eleven samples across a native 1840 × 296 crop matched the 16-bit P3 export within half an 8-bit level with noise reduction and sharpening active.
