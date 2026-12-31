# Local background reconstruction

Enter from **Develop → Retouch → Remove in Compose** or **Compose → Retouch → Remove**. [Quick brush](brush.md) fits a single stroke to a small object and runs Auto fill on release. For a manual preview, select a distraction with Object or Lasso, include its shadow, then choose **Preview → Generate**. Compare against **Smooth** for flat areas and **Texture** for dense detail. The Misty Forest [example](https://svelo.nachoestevo.com/?example=remove) starts with Generate. **Apply** stores an independent 16-bit repair layer. Switching fills reuses the draft, and refining the selection discards the cached results.

See the [440-photo comparison](refinement.md), the [300-photo comparison](texture.md) and the [initial perspective checks](geometry.md). The model predicts a plausible continuation. It has no knowledge of the hidden scene. Inspect faces, lettering, railings, brickwork and intersecting objects at full resolution. A box may miss a limb, a bag or a shadow. Add or erase mask pixels before applying. For fine wires, start with Patch.

## What runs on the device

- For upright Remove boxes, the detector starts above the center and keeps extra context to either side. This helps separate shoulders when people overlap. **Try another selection** still uses a square crop and a central point. General cutouts and point selections keep their usual behavior.
- A short-lived worker reads a bounded square around the mask. Generate loads the existing local TensorFlow Lite SIMD runtime and a 681,948-byte FP16 generator on demand, alongside source decoding. The optional offline installation also caches them. No photo, mask or prompt leaves the device.
- On small selections, **Natural** first checks [repeated patterns at native precision](patterns.md). If visible repetitions agree on both sides, Blood fills each gap from these neighbors and skips inference. **Detail** and **Soft** always use the model.
- Blood WebAssembly builds a 64 × 64 input from 8-bit or 16-bit pixels. A single masked tap invalidates that sample. The model receives visibility and three color channels standardized using only visible context. The original 18-convolution encoder and decoder use skip connections to predict the missing structure.
- A [three-layer branch](context.py) reads two feature maps in that same pass. It estimates open surfaces, architecture, foreground objects and foliage on a 16 × 16 grid, including the hidden area. It adds 16,752 bytes to the model and shares the RGB network. It predicts no object identities.
- Blood projects the prediction back into the native crop. At native resolution, Generate compares seven-line profiles on opposite sides of the missing area and continues matching edges along their estimated slope. When colors disagree it relies more on the neural estimate. Three intact pixels between runs are enough to stop the bridge.
- [Blood scores candidate patches](../../engine/src/match.blood) against the prediction, the visible boundary and previously filled overlaps. The search favors aligned patches and compares up to 48 additional stratified samples per cell, down from 165. A donor from an unlikely class pays a penalty proportional to the difference from the most likely target class. A donor with less than 40% confidence or a lead under five percentage points keeps its visual score. A lower bound on the remaining error rejects weak matches early. Only intact donors can supply color and grain. The worker copies the crop once for random access in WASM, up to 22.9 MiB for a 1,732 × 1,732 16-bit RGBA crop. The worker releases its heaps after the repair.
- [Blood blends each donor](../../engine/src/blend.blood) with the prediction and tracks overlaps in the same crop. The [perspective pass](../../engine/src/geometry.blood) checks upright and horizontal structures independently. A family of compatible edges can guide a converging pattern. A strong isolated edge supports a narrower correction. A gap between separate runs suppresses projection on that scanline.
- [At each boundary](../../engine/src/surfaces.blood), opposing colors have more influence when they agree and the prediction favors a manufactured surface. This fades between 12 and 24 pixels inside each run. Interior texture comes from the earlier pass. Separate runs use their own visible boundaries. A change along a projected edge weakens its continuation. One row of luminance keeps the original high-frequency residual from the donor patches. A bounded fraction returns equally to all three channels inside the selection.
- The padded region must fit 1,200 pixels on each axis and leave three clean pixels beyond the nonzero feather. The selection with feather may cover up to 500,000 pixels or 20% of the source, whichever is smaller. Use an opaque, unlocked photo layer. High-resolution sources still incur decode and encoding costs.
- The model is trained for local inpainting. It cannot follow text prompts, recognize a particular building or guarantee the geometry of a missing object.

## Training

The RGB network was trained from scratch with 12,288 procedurally drawn scenes and 8,192 masks. Structures include road markings, walls and windows. Training begins with a reconstruction objective and finishes with an adversarial patch discriminator. Only the generator and its context branch ship. No camera originals, COCO validation photos or external weights were used for training.

The added branch learns from [procedurally labeled streets](streets.py) with the RGB weights frozen. It uses 15,872 synthetic scenes and 7,680 masks for training and holds out 512 of each. On fully hidden 4 × 4 cells in those synthetic holdouts, the pre-export MLX classifier agreed with the majority label in 52.3% of cells. Always choosing the largest class gives 37.5%. These are synthetic checks. They do not measure real-world object recognition.

[Joint refinement](refine.py) then updates both branches for 3,000 steps with 24 examples per batch, using the same synthetic training split. It penalizes masked color error and signed gradient errors at one and three pixels, with extra weight on classification of hidden cells. On the same 512 synthetic checks before FP16 conversion, mean absolute standardized color error dropped from 0.42483 to 0.39283 and hidden-cell accuracy rose to 56.96%. These checks were observed during training. The network dimensions and file size are unchanged.

The scripts below are optional development tools for Apple silicon. The static site build uses the checked-in model. With Python 3.12.13 in an isolated environment, from the repository root, run the following.

```sh
python -m pip install mlx==0.33.0 mlx-metal==0.33.0 numpy==2.6.0 pillow==13.0.0 flatbuffers==26.12.11 tflite==2.18.0
work=$(mktemp -d)
python docs/reconstruct/scenes.py "$work"
python docs/reconstruct/train.py "$work" 8000 24
python docs/reconstruct/texture.py "$work" 4000 20
python docs/reconstruct/streets.py "$work"
python docs/reconstruct/context.py "$work" "$work/gan4000.npz"
python docs/reconstruct/refine.py "$work" "$work/gan4000.npz" "$work/context.npz"
python docs/reconstruct/export.py "$work/color3000.npz" "$work/reconstruct.tflite" "$work/classes3000.npz"
```

The generator checksum is in [NOTICE](../../assets/subject/NOTICE). GPU training can vary across hardware and runtime versions.

## Testing on urban photographs

[The shared sample list](../../tests/compose-street-samples.mjs) specifies image IDs, masks and offsets from COCO val2017. Twenty photographs were used for tuning. Sixty different photos were reserved for evaluation. We repeated the evaluation after reviewing uncertainty in the donor classifier. The 60 evaluation scenes have been used across revisions, so the results are regression measurements on a fixed set. The real person is removed using the annotated mask, with a 3 px margin. A second pass shifts the same silhouette to a region without annotated people and occludes it with magenta. Only that second pass has a known underlying image for scoring. These tests isolate fill quality from object detection.

Run a local server with `npm start`. Set `REPAIR_COCO` to a val2017 image folder with `instances_val2017.json` in its parent directory. Set `PLAYWRIGHT` to the installed Playwright module if needed.

```sh
export STREET_PAIRED=1
STREET_OUTPUT=/tmp/svelo-dev node tests/compose-remove-street.mjs dev chrome
STREET_OUTPUT=/tmp/svelo-test node tests/compose-remove-street.mjs test chrome
STREET_OUTPUT=/tmp/svelo-webkit node tests/compose-remove-street.mjs test webkit
STREET_OUTPUT=/tmp/svelo-boxes node tests/compose-remove-boxes.mjs all chrome
STREET_NEUTRAL=1 STREET_OUTPUT=/tmp/svelo-neutral node tests/compose-remove-street.mjs test chrome
node tests/compose-compare-street.mjs /tmp/svelo-neutral/neutral-test-chrome.json /tmp/svelo-test/test-chrome.json
```

The sections below report the earlier **semantic** revision. See [geometry and perspective](geometry.md) for the subsequent run on exactly these photographs, including the new directional measurement.

### Fill with a fixed selection

[The fill benchmark](../../tests/compose-remove-street.mjs) saves original, Smooth, Texture and Generate crops side by side. Set `STREET_PAIRED=1` for additional crops of the known backgrounds. To compare revisions, run the same test files against each server in turn with separate output directories.

We compared [e06aee1](https://github.com/NachoEstevo/svelo-studio/commit/e06aee1) with [08ca419](https://github.com/NachoEstevo/svelo-studio/commit/08ca419) on an M4 Pro in Chrome 159 and WebKit 26.0. Timings cover 59 warm calls with the actual person masks after one initial call. Each call runs from decoded pixels to an unencoded overlay. Median annotated area was about 2,836 pixels. Initial calls with local assets and runtime glue present took 38.8 → 41.1 ms in Chrome and 55 → 52 ms in WebKit.

| Generate | Chrome median / p95 (ms) | WebKit median / p95 (ms) | RGB error | 1 px gradient error | 4 px gradient error | 4 px contrast gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous | 6.6 / 9.5 | 8 / 12 | 33.16 | 18.95 | 30.16 | 10.05 |
| Current | 6.3 / 9.4 | 7 / 10 | 32.42 | 18.51 | 29.46 | 10.50 |

Quality columns average 60 known-background trials in Chrome in 8-bit units. Lower is better. Gradient error compares signed differences. Contrast gap compares mean absolute differences regardless of edge position. Local contrast is still a tradeoff. For dense texture, compare the Texture preview before applying.

We [labeled the clean crops](../../tests/compose-street-labels.mjs) before looking at new fills. Each group scores the entire shifted hole. A crop can have both a visible building edge and part of a vehicle. Eighteen evaluation photos belong to both groups.

| Known-background group | Photos | Lower RGB error | Previous RGB | Current RGB |
| --- | ---: | ---: | ---: | ---: |
| Architecture | 26 | 18 | 33.82 | 33.30 |
| Partial objects | 41 | 29 | 34.52 | 33.40 |
| Evaluation | 60 | 39 | 33.16 | 32.42 |
| All, including tuning | 80 | 54 | 32.57 | 31.82 |

The neutral control keeps the same network, search budget, edge processing and blending but replaces the four class scores with zeros. On the 60 evaluation photos, neutral vs learned RGB errors were 32.425 vs 32.418 overall, 33.340 vs 33.299 on architecture, and 33.393 vs 33.404 on partial objects. The 4 px contrast gap was 10.61 vs 10.50. The class branch made little difference to average color error in isolation. The combined changes reduced collateral color error outside the hole on 58 of 60 photos, from 14.54 to 13.35 on average. This measure sums absolute errors over the margin and feather, normalized by the target area.

A lower error does not imply a geometrically complete reconstruction. In the shifted test on image 309391, Generate follows the bus body more closely but still smears the tail lights. In 413689, the crossing stripes do not line up and color error increased by 5.41 levels.

### Automatic removal in Compose

[The UI benchmark](../../tests/compose-remove-boxes.mjs) opens each JPEG in a fresh Chrome session, drags its annotated box, records the automatic mask, previews Smooth and switches to Generate with the default 3 px margin. No manual refinements are used. All 80 masks were identical between revisions. Both produced 80 previews.

| Measurement | Previous | Current |
| --- | ---: | ---: |
| Mean mask intersection over union | 75.57% | 75.57% |
| Other people changed / target area, 36 overlaps | 12.36% | 12.22% |
| Detection median / p95 | 197.4 / 199.3 ms | 197.4 / 199.2 ms |
| Generate click to preview median / p95 | 98.4 / 115.3 ms | 98.4 / 115.2 ms |

A case counts as overlapping when other people occupy an area inside the box at least 1% as large as the visible target. We exclude shared pixels and skip crowd annotations without individual polygons. Each ratio uses the visible target area as its denominator. A pixel counts as changed if any displayed RGB channel moves more than three levels out of 255. The preview includes margin and feather. Check hands and shadows with **Add**, protect bystanders with **Erase**, and reduce **Margin** near faces. See the [previous selection comparison](https://github.com/NachoEstevo/svelo-studio/blob/e06aee1/docs/reconstruct/README.md#automatic-removal-in-compose) for the earlier detector changes.

### Larger selections

[The scaling test](../../tests/compose-remove-scale.mjs) draws a synthetic silhouette across a window grid and pavement in 8-bit and 16-bit buffers. Serve the previous and current revisions on two local ports, then run the following from the current checkout.

```sh
REFERENCE_PORT=4174 PORT=4173 node tests/compose-remove-scale.mjs
```

The table gives median warm milliseconds before → after over nine alternating trials per configuration. Each includes the crop, mask, reconstruction and overlay. Source decoding, PNG compression and UI rendering are excluded. These are controlled inputs, so full-resolution RAW latency may differ.

| Height | Chrome 8-bit | Chrome 16-bit | WebKit 8-bit | WebKit 16-bit |
| --- | ---: | ---: | ---: | ---: |
| 300 px | 11.4 → 11.5 | 13.9 → 14.1 | 14 → 14 | 33 → 30 |
| 600 px | 31.4 → 31.1 | 35.6 → 35.2 | 98 → 87 | 103 → 88 |
| 1,000 px | 68.5 → 66.8 | 77.9 → 76.7 | 248 → 221 | 261 → 224 |
