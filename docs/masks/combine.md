# Combine masks

![Bow Lake with the water selection intersected by a linear gradient](../images/mask-combine.jpg)

Try it on **Bow Lake**. Open **Masks** with **M**, expand the arrow next to **Sky** and choose **Water**. Add a **Linear** mask and drag it over the most distant part of the lake. Select **Water** again. Under **Combine masks**, choose **Intersect** and then **Linear 2**. The overlay shows where the two selections overlap. Lower **Highlights** to tame bright reflections behind the darker water. Drag the gradient again at any time to move the adjustment.

| Operation | Result |
| --- | --- |
| Add | Include a second area. Where the two overlap, the same adjustment still applies at most once. |
| Subtract | Cut the second shape out of the first. Try removing a person from a background effect. |
| Intersect | Keep the common area. Try limiting a skin selection to a radial mask around one face. |

## Refine a selection

- **O** toggles the preview. Click the swatch beside **Show overlay** or press **Shift O** to change it. Choose **Aqua overlay** over a red shirt or sunset. Use **White on black** to see missed areas and edge spill. White means full coverage, gray means partial coverage. The same menu beside **Show range** in Point Color includes an isolated color view. The preview stays out of exports, history and saved edits.
- Zoom to 100% to check hair, trees and wires. Hold Space and drag to pan. In a brush mask, hold Alt to erase. **Intersect** in the brush controls affects the current stroke. **Combine masks** keeps a live link to a separate layer.
- Press **[** or **]** to resize a [pressure-sensitive brush](painting.md). **Size (%)** runs from 0.2% to 100% of the original short side. A stroke has a minimum diameter of two mask pixels on the 1,536-pixel grid. Use a narrow, firm brush at native zoom beside fine edges.
- Choose **Limit by light & color → Pick hue** to sample a 5 × 5 patch. Use **Hue width** to widen or narrow the selection. Use **Pick light** to set both brightness limits around a sample. Both pickers use the original image in its own primaries. A grade or sky replacement cannot move the sampled range. **Clear range** leaves the underlying shape intact.
- **Mask density** fades the selection, including its contribution to another mask. Local adjustments include exposure, contrast, highlights, shadows, temperature, tint and saturation. RAW adjustments act before tone rendering. Point Color and sky replacement use the same combined selection.
- Click a linked shape’s name to edit it. Change a row’s operation to compare combinations, or click its **×** to remove the link. The source layer’s own adjustment remains separate. Hiding that adjustment keeps its shape available to other layers. Deleting a layer hides all dependent adjustments until reviewed. Undo restores the former links and visibility.
- Up to six layers are available per photograph. Cycles and repeated links are excluded from the picker. The layer list applies links from left to right, then inverts the result if requested, then limits it by range and density. Links, brush strokes and local settings travel inside projects. Global presets and sync leave them in place.

## Rendering check

The [local GPU check](http://127.0.0.1:4173/tests/mask-links.html) exercises every possible link on six layers, nesting, hidden and deleted helpers, local RAW light, Point Color, sky edge shifts and a tile seam. A layered mask on a 2,320 × 546 test image matched the PNG export at all 11 probes in Chrome and WebKit. The [project tests](../../tests/mask-links.test.js) cover malformed links and history round trips.
