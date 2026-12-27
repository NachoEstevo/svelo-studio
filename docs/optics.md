# Perspective, lens corrections and spot repair

Open **Edit → Optics & repair**. All changes are reversible. A photo keeps these settings when another photo's color grade is pasted or synchronized.

## Align architecture

1. Use **Crop → Straighten** first if the whole camera was tilted. Open **Optics & repair** and adjust **Distortion** until bowed lines appear straight.
2. Choose **Vertical** and trace a vertical edge of the building near either side of the photo. Svelo estimates the correction as you release the pointer. Use **Horizontal** on a receding horizontal edge near the top or bottom. Longer lines away from the center give more reliable estimates.
3. Refine either slider as needed. The image automatically enlarges to keep the corrected frame covered. For a line through the image center, use the manual sliders.
4. Check a high-contrast edge near the outer frame at 100% and adjust **Red fringe** and **Blue fringe** separately. These sliders shift the matching channels radially. They target lateral chromatic aberration. Defocus and purple fringing can require different corrections.

The guide fits the slope and intercept of one line at a time. The [lens model](../lib/optics.js) uses a projective mapping, one radial distortion term and independent channel scales. Adjustments are manual and do not depend on a lens profile database.

## Remove a dust spot

1. Choose **Repair**. Click the defect to use a nearby source or drag from the defect to choose an exact source. A white ring marks the target. The dashed accent ring marks the donor.
2. Drag either center to reposition it. Choose a donor with the same texture and similar light. Adjust **Size** and **Feather** to stay inside the area to repair.
3. Raise **Match light** to compensate for differences in brightness. At zero the tool copies donor texture unchanged before global editing. **Opacity** blends the result into the target.
4. Use the spot menu to switch among up to 16 repairs. Toggle a spot off with its eye icon or remove it with the trash icon. **Done** or Escape hides the pins.

The [GPU pass](../render/optics.js) compares eight surrounding samples on each side to estimate a luminance offset. Every repair samples the underlying source. Overlapping spots composite in creation order. Pins stay attached to sensor coordinates after crops, quarter turns and flips. The artist still chooses the texture, and this method works best for small defects. A very distant donor increases a tile's memory footprint and can exceed the GPU texture limit. Choose a closer donor or a smaller export size if this occurs.

## Validation

Run `node --test tests/optics.test.js` for projection round trips, line correction and padded source bounds. With the development server active, open [GPU tests](http://127.0.0.1:4173/tests/optics.html). In Chrome 159 and WebKit 26 on macOS, a 3200 × 1200 fixture with a donor across a tile boundary gave a maximum discrepancy of one 8-bit level between full preview and exported PNG at the tested points. Native zoom matched corresponding exported pixels within the two-level test tolerance.
