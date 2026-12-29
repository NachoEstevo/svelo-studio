# Selections in Compose

Choose a visible, unlocked photo. The tools below create editable masks on that layer. [Remove](compose.md#remove-an-object) uses a temporary selection instead. The photo stays intact. Remove the mask to restore the entire image.

| Tool | How to use it |
| --- | --- |
| Object selection · W | Click near the center of an object. For a small subject or crowded scene, drag a box around it. |
| Face · W | Choose Face, then click a cheek or forehead. Use Select all for a group. |
| Other regions · W | Choose People, Skin, Hair, Body, Clothing, Accessories, Sky, Water or Vegetation, then click Select. Body targets exposed skin below the face. |
| Color selection · A | Click a color. Raise Tolerance to include more shades. Turn off Contiguous pixels to match isolated areas across the layer. |
| Shapes & gradients · L | Drag a rectangle or ellipse, or trace a freehand outline. Releasing closes the lasso. For a linear or radial fade, drag from visible to transparent. |
| Mask brush · B | Use Reveal or Hide. Hold Alt to temporarily swap sides. Adjust Size, Hardness and Opacity for fine work. |

## Use the mask

- **Select a person.** People recovers partial coverage along the silhouette. If a background warning appears, check the overlay or draw a tighter box with Object. See [portrait edges and warning limits](compose-matte.md).
- **Refine fine edges.** In Object selection (W), turn on High detail before selecting hair, wires or branches. It takes longer and uses more memory. The next selection follows your chosen combination mode. Use Add, Subtract or Intersect to keep earlier brush work. Turning on High detail alone leaves the current mask unchanged.
- **Combine regions.** Choose Add, Subtract or Intersect before making the next selection. The tool returns to Replace after saving a mask.
- **Check the edges.** Press O to inspect the selection over the original photo. Grow or Shrink moves the edge by the chosen Radius in mask pixels. Feather softens the transition. Start with 1–2 px on hair or branches.
- **Put type behind a ridge.** Choose Text behind foreground, then Landscape below the sky. Compose uses the inverse of the sky selection to separate the foreground. The title remains editable between two photo layers. For a custom foreground, first make a mask and choose Current mask.
- **Extract a subject.** Lift selection keeps a full copy below the cutout. Hide the lower photo to inspect transparency.

## Implementation notes

Selections use normalized coordinates on the original layer, independent of zoom, flips or rotation. The mask is a white PNG whose alpha stores coverage. Source transparency is applied when composing the layer. Inverting a mask takes the complement of its coverage, preserving soft edges.

The default longest side is capped at 1,536 px for model selections and 2,048 px for new manual selections. High detail uses the active layer’s original pixels up to 3,072 px and 8 megapixels. Compose can display a smaller preview. Brush, Grow, Shrink, Feather and Invert keep the saved resolution. A large export scales the mask with the layer. Inspect fine details at the target size.

High detail keeps the same preview input for cached scene and portrait predictions. The worker refines the mask with a fresh, higher resolution guide, including the local Blood matte fit for People and landscape selections. A boxed Object uses a crop of that guide. The tool cannot recover an object the model missed entirely.

Model inference and color sampling run locally in short-lived workers. The color tool compares each candidate with the original seed using a red-weighted RGB distance and follows four connected neighbors. Fully transparent pixels block the fill. Grow and Shrink use a square neighborhood. Feather approximates a Gaussian with three box passes and repeats edge pixels at the photo boundary.

Compose keeps a single prediction in memory for 30 seconds, at most 1.75 MiB including its input. A scene prediction replaces a portrait prediction and vice versa. A hit requires all input bytes to match, even for a reused canvas or image element. Each selection refines the edges against fresh image data. Clicking a face always runs the model so a weak detection can trigger a second, closer pass. Sky always runs its specialist model when available. Sky, Water and Vegetation can reuse the scene model's 32 KiB prediction.

## Verify locally

Run `node --test tests/{compose-selection,compose-selection-matte,subject,face-refine,subject-box,landscape,sky-edge}.test.js`. With `node server.js` running and Playwright available, run `node tests/compose-selection.mjs` in another shell. Set `PLAYWRIGHT` to the path of an external Playwright installation if needed. The browser test uses local Chrome and Playwright WebKit.

The test covers all nine bundled photos, 19 selections per browser and a negative sky control on Dunes. It checks foreground and background samples, partial coverage, the inverse and every pixel against Develop's grayscale mask within one 8-bit step. The High detail check adds a one-pixel wire, a transparent hole and a translucent pixel to a 3,072 px photo. It checks scene reuse and saved mask edits. The suite also exercises a changed canvas, a replaced image source, cache expiry, partial transparency, cancellation and manual tools. See [object benchmarks](masks/objects.md) and [sky evaluation](masks/results.md) for separate assessments of model accuracy.

Run `node tests/compose-masking.mjs` to test the full interface in isolated browser contexts. It checks layer order, restored masks, real pointer gestures, touch selection, brush cancellation, visible edges after flips and all four combination modes. Set `QA_MOBILE=1` to repeat at 390 × 844 with mobile emulation. Chrome also exercises a touch lasso through the browser's input protocol.

Run `node tests/controls.mjs` for button alignment, chevron spacing and picker navigation at 1,440, 390 and 320 px. On supported desktops, the test presses arrows and Enter, checks that the layer stayed in place and closes menus with Escape without leaving Crop or Object selection. Touch screens retain the operating system's picker.

## Local measurements

Local runs with the models already downloaded gave these timings. They cover the selection operation up to canvas creation, excluding PNG encoding, persistence and UI rendering. The uncached comparison runs the same model through Develop's grayscale path.

| Operation | Chrome | WebKit |
| --- | ---: | ---: |
| Hiker, click / box | 221 / 196 ms | 252 / 208 ms |
| Sky, three new scenes | 811–817 ms | 927–970 ms |
| Water after Sky or Vegetation | 116–134 ms | 135–166 ms |
| Same Water selections, uncached | 362–381 ms | 491–507 ms |
| Hair, People, Skin after a face selection | 83–107 ms | 100–138 ms |
| Same portrait regions, uncached | 282–307 ms | 293–333 ms |
| Contiguous color | 32 ms | 34 ms |

## A second point for sparse object selections

The center of a drawn box can land between limbs or on a small object in front of a person. If the first prediction covers less than 18% of the box, the worker tries another point 20% of the box height above the center. It skips this step for boxes covering fewer than 16 pixels on the model grid. Both predictions use the same crop and model. The second must cover at least 6% of the box and 1.5 times as much of it as the first. The number of selected pixels outside the box must be at most 10% of the number inside. A rejected retry preserves the original prediction. A direct click still uses only the exact point you chose.

The [instance benchmark](../tests/subject-quality.mjs) uses 400 COCO validation JPEGs, with one target covering 0.3–35% of each photo. We alternated tuning and evaluation photos within each group. The table shows mean intersection over union on the reserved half, using the same [loose, offset boxes](../tests/mask-quality.js) in both runs. Each score compares a mask at 50% coverage with the target polygons rasterized in that browser. An empty mask scores zero. The [earlier small-object benchmark](masks/objects.md) used panoptic labels, smaller subjects and a single center point.

| Target | Chrome 159, center only → retry enabled | WebKit 26, center only → retry enabled |
| --- | ---: | ---: |
| Animals | 75.20% → 75.20% | 75.19% → 75.19% |
| Vehicles | 64.88% → 65.64% | 64.77% → 65.52% |
| Other objects | 63.73% → 64.80% | 63.52% → 64.59% |
| People | 75.26% → 75.26% | 75.24% → 75.24% |
| All 200 | 69.77% → 70.23% | 69.68% → 70.13% |

In both browsers, four scores rose and 196 stayed the same. Two vehicles and two other objects improved, though one object still scored only 0.3%. The count below 20% overlap fell from 16 to 14 in Chrome and 15 to 13 in WebKit.

Each retry adds one inference on the existing runner. Across all 200 photos, median time went from 169 to 170 ms in Chrome and 172 to 171 ms in WebKit. The four improved selections took an extra 79–95 ms in Chrome and 73–103 ms in WebKit. Timing spans worker startup through mask canvas creation. These local tests shared the machine with other browser runs. They exclude image decoding, PNG encoding and persistence.

With the source server running, set `COCO_PHOTOS` to the validation JPEG folder and `COCO_INSTANCES` to `instances_val2017.json`. Run `node tests/subject-quality.mjs` to reproduce the evaluation or add `TUNE=1` for the other 200 photos. The benchmark uses fixed annotation IDs and reads both the [COCO data](https://cocodataset.org/#download) and the photos locally.

### Another selection for tiny objects

When a box in Remove picks up the wrong detail, choose **Try another selection** if available. The second attempt keeps the box and its center, changing the surrounding context shown to the model. The default window extends to 3.5 times each box dimension. The alternative uses a square of roughly the same area, which can preserve a tall or wide subject’s proportions on the square model grid. It keeps the 24 px minimum, expands for very long subjects and clips to the image boundary. A direct click is unchanged.

We tested 136 additional COCO photos. Half of each group was reserved for evaluation. Each half contains 16 vehicles, 20 people and 20 other subjects covering 0.03–0.4% of the photo, plus 12 controls covering 5–40%.

On the 56 tiny tuning subjects in Chrome, the default scored 62.29% mean overlap. Multipliers of 2, 5 and 7 scored 60.24%, 60.95% and 58.31%. A square based on the longer side scored 59.73%. Replacing the shorter side with the geometric mean of the sides scored 61.93%. An equal-area square scored 62.72%. We compared only this last alternative with the default on the reserved photos.

| Reserved photos | Chrome 159, default → square | WebKit 26, default → square |
| --- | ---: | ---: |
| 56 tiny subjects | 56.74% → 58.63% | 55.93% → 57.66% |
| 12 larger controls | 83.34% → 83.36% | 82.95% → 82.96% |
| Median time for tiny subjects | 152 → 148 ms | 153 → 150 ms |

The alternative is optional. In each browser it gained more than five percentage points on 17 tiny subjects but lost more than five on five others, with a worst loss of 36 points. Times are for one selection. Requesting both runs the model twice.

With the same local data and server, run `TINY_CONTEXT=default node tests/subject-quality.mjs` for the standard crop and `TINY_CONTEXT=square node tests/subject-quality.mjs` for the alternative. Add `TUNE=1` for the development photos.

## Face selection across photographs

For 70 additional JPEGs, follow the [COCO photo setup](face-check/README.md) and run `COCO_PHOTOS=/path/to/photos node tests/compose-selection-portraits.mjs`. Each JPEG is checked against its stored digest and drawn to one canvas before comparing the Compose and Develop paths. The test uses all 70 cheek clicks, including the monochrome photo. It does not require a skin color sample.

| Probe | Chrome 159 | WebKit 26 |
| --- | ---: | ---: |
| Click returned a face | 68 / 70 | 66 / 70 |
| Mean cheek coverage ≥ 50% | 67 / 68 | 66 / 66 |
| Control patch with mean coverage ≥ 50% | 0 / 68 | 0 / 66 |
| Second person patch with mean coverage ≥ 50% | 0 / 35 | 0 / 34 |
| Median time switching to Skin, cached / uncached | 31 / 228 ms | 38 / 242 ms |

These probes measure 7 × 7 patches. Edges elsewhere may still need a brush correction. All accepted face masks and subsequent Skin masks agreed with the uncached path within one 8-bit step. Direct reads from a newly decoded JPEG in WebKit produced differences of up to five steps on 13 pixels of the first photo. Repeating the comparison on a fixed canvas removed the difference.

## Remove a small object

For a full-photo preview, use [Retouch → Remove](compose.md#remove-an-object). If you want to start with a layer mask, choose a photo in Compose and press **L** to trace the unwanted detail with a lasso, rectangle or ellipse. You can also press **W** and select the object. Keep a small margin around it. Choose **Heal selection**. Svelo restores the full photo and puts the repair on its own layer. Hide **Repair** to compare, or undo once to return to the selection. Recheck the repair after changing the underlying photo or moving it.

**Heal selection** works locally. It searches nearby pixels for a texture that matches the selection boundary and corrects color differences at several scales. Where a line continues across the selection, it can interpolate along that direction instead. When neither a patch nor a single direction matches well, it compares the pixels on opposite sides of the hole along 16 directions. Short crossings with similar endpoint colors contribute more. It adds fine texture from nearby pixels while limiting the contrast of copied edges. It does not synthesize a new subject. Repeating details, corners, large missing regions or multiple unrelated objects may need separate passes. For thin cables, choose [Retouch → Patch](compose.md#retouch-a-photo) in Compose or [Develop](optics.md).

- Start with an unlocked photo at full opacity, using Normal blend, without a clipping pair or blur. Choose a PNG, JPEG or WebP layer or place a Develop edit. Leave opaque pixels around the object and space at the photo edges.
- One repair covers up to 500,000 source pixels or 20% of the photo, whichever is smaller. Its bounding box with feathering fits within 1,200 px per side. The local search area is capped at 3 MP. The original and mask must fit the [decoded source budget](compose-deep.md).
- The overlay is a transparent PNG16 with the source gamut. Only the small repaired region is stored. Saving a repair on an 8-bit original does not increase the source precision.

### Checks

The [browser test](../tests/compose-repair.mjs) selects a dark spot on a known P3 gradient. It restores the center value and unchanged samples on a separate row segment exactly after PNG16 export in Chrome and WebKit. It also checks visibility, undo and redo. [Geometry tests](../tests/compose-repair.test.js) cover an offset, flipped and rotated layer in a group, masks at another resolution, transparent pixels and rejected selections.

The script covers three positions per photo with a magenta shape. It measures the absolute RGB error against the clean photo, including any changes to nearby pixels. The table shows how many repairs reduced the error and how much the pooled error fell. Both versions used the same supplied masks. This checks reconstruction under synthetic occlusions, independently of object detection.

| Photos and occlusion | Previous result | Chrome | WebKit |
| --- | --- | --- | --- |
| 8 bundled thumbnails, 16 px disk | 23/24, 72.3% | 24/24, 77.6% | 24/24, 76.2% |
| 200 COCO validation photos, 16 px disk | 572/600, 64.7% | 578/600, 67.7% | 578/600, 67.7% |
| 100 other COCO photos, slanted stem with a wider head | 295/300, 64.7–64.8% | 296/300, 69.4% | 296/300, 69.4% |

Set `REPAIR_COCO` to a directory of numbered COCO JPEGs. The browser test uses the first 200 filenames in sorted order for disks and the next 100, when available, for irregular shapes. The [pattern tests](../tests/compose-heal.test.js) also check curved stripes, a curved edge, crossing waves, a sharp diagonal and exact 16-bit ramps.

### Compare Smooth and Texture

**Smooth** starts with the same reconstruction as Heal selection. All three Remove fills use a circular margin of 0–32 source pixels and a two-pixel outward feather. The margin is measured after projecting the selection onto the original image. Even thin tips stay fully covered.

**Texture** also looks for overlapping squares of intact photo nearby. It matches local color and contrast, blends overlaps, then restores some fine grain from the first repair. A summed-area mask excludes all covered and feathered pixels from the candidate pool. When a line or pattern matches exactly, the region is under 256 pixels or no suitable square fits, the two results can be identical. The worker retains native channel precision. The editor keeps inactive previews compressed until you refine, apply or cancel.

[**Generate**](reconstruct/README.md) is a separate option in the Remove preview. A neural model predicts background structure from visible pixels, then Svelo adds local texture. Compare the result with **Before** and check for invented edges or broken patterns. The measurements below cover Smooth and Texture only.

We covered four areas per photo on 40 reserved COCO images with slanted ellipses and compared the reconstructed pixels to the original. Each area carries equal weight. The table shows interior mean absolute RGB error and the absolute gap in mean luma contrast between pairs of pixels at two distances. Lower is better in all three columns.

| Browser and fill | RGB error | Contrast gap at 1 px | Contrast gap at 4 px |
| --- | ---: | ---: | ---: |
| Chrome · Smooth | 30.37 | 4.19 | 9.69 |
| Chrome · Texture | 31.49 | 2.95 | 7.03 |
| WebKit · Smooth | 30.37 | 4.19 | 9.69 |
| WebKit · Texture | 31.55 | 2.96 | 7.00 |

Texture better matched the local contrast on average. Smooth remains the default because its RGB error was lower on 108 of 160 areas in Chrome and 107 in WebKit. These measurements use known masks and synthetic occlusions. They do not score visual plausibility or object detection.

Run `node tests/compose-remove.mjs` for the real object workflow on Manatí. Run `node tests/compose-remove-texture.mjs` for the nine bundled photos. Add `REPAIR_COCO=/path/to/val2017` for the 40 reserved images listed in the test.
