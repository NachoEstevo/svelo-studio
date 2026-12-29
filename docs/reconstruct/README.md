# Local background reconstruction

In **Compose → Retouch → Remove**, select a distraction, include its shadow, then choose **Preview → Generate**. Compare against **Smooth** for flat areas and **Texture** for dense detail. The Misty Forest [example](https://svelo.nachoestevo.com/?example=remove) starts with Generate. **Apply** stores an independent 16-bit repair layer. Switching fills reuses the draft, and refining the selection discards the cached results.

The model predicts a plausible continuation. It has no knowledge of the hidden scene. Inspect faces, lettering, railings, brickwork and intersecting objects at full resolution. A box may miss a limb, a bag or a shadow. Add or erase mask pixels before applying. For fine wires, start with Patch.

## What runs on the device

- For upright Remove boxes, the detector starts above the center and keeps extra context to either side. This helps separate shoulders when people overlap. **Try another selection** still uses a square crop and a central point. General cutouts and point selections keep their usual behavior.
- A short-lived worker reads a bounded square around the mask. Generate loads the existing local TensorFlow Lite SIMD runtime and a 665,196-byte FP16 generator on demand, alongside source decoding. The optional offline installation also caches them. No photo, mask or prompt leaves the device.
- Blood WebAssembly builds a 64 × 64 input from 8-bit or 16-bit pixels. A single masked tap invalidates that sample. The model receives visibility and three color channels standardized using only visible context. The 18-convolution encoder and decoder use skip connections to predict the missing structure.
- Blood projects the prediction back into the native crop. At native resolution, Generate compares seven-line profiles on opposite sides of the missing area and continues matching edges along their estimated slope. When colors disagree it relies more on the neural estimate. Three intact pixels between runs are enough to stop the bridge.
- [Blood scores candidate patches](../../engine/src/match.blood) against the prediction, the visible boundary and previously filled overlaps. A lower bound on the remaining error rejects weak matches early. Only intact donors can supply color and grain. The worker copies the crop once for random access in WASM, up to 22.9 MiB for a 1,732 × 1,732 16-bit RGBA crop. The worker releases its heaps after the repair.
- The padded region must fit 1,200 pixels on each axis and leave three clean pixels beyond the nonzero feather. The selection with feather may cover up to 500,000 pixels or 20% of the source, whichever is smaller. Use an opaque, unlocked photo layer. High-resolution sources still incur decode and encoding costs.
- The model is trained for local inpainting. It cannot follow text prompts, recognize a particular building or guarantee the geometry of a missing object.

## Training

The shipped model was trained from scratch with 12,288 procedurally drawn scenes and 8,192 masks. Structures include road markings, walls and windows. Training begins with a reconstruction objective and finishes with an adversarial patch discriminator. Only the generator ships. No camera originals, COCO validation photos or external weights were used to train it.

The scripts below are optional development tools for Apple silicon. The static site build uses the checked-in model. With Python 3.12.13 in an isolated environment, from the repository root, run the following.

```sh
python -m pip install mlx==0.33.0 mlx-metal==0.33.0 numpy==2.6.0 pillow==13.0.0 flatbuffers==26.12.11 tflite==2.18.0
work=$(mktemp -d)
python docs/reconstruct/scenes.py "$work"
python docs/reconstruct/train.py "$work" 8000 24
python docs/reconstruct/texture.py "$work" 4000 20
python docs/reconstruct/export.py "$work/gan4000.npz" "$work/reconstruct.tflite"
```

A subsequent experiment continued training on synthetic street scenes with overlapping masks. Its 4,000-step checkpoint increased development RGB error from 31.69 to 32.02. The shipped weights are unchanged.

The generator checksum is in [NOTICE](../../assets/subject/NOTICE). GPU training can vary across hardware and runtime versions.

## Testing on urban photographs

[The shared sample list](../../tests/compose-street-samples.mjs) specifies image IDs, masks and offsets from COCO val2017. Twenty photographs were used for tuning. Sixty different photos were reserved for evaluation. After review we added a guard for separated selections and checked the projected edge colors, then repeated the evaluation on the same photos. The real person is removed using the annotated mask, with a 3 px margin. A second pass shifts the same silhouette to a region without annotated people and occludes it with magenta. Only that second pass has a known underlying image for scoring. These tests isolate fill quality from object detection.

Run a local server with `npm start`. Set `REPAIR_COCO` to a val2017 image folder with `instances_val2017.json` in its parent directory. Set `PLAYWRIGHT` to the installed Playwright module if needed.

```sh
export STREET_PAIRED=1
STREET_OUTPUT=/tmp/svelo-dev node tests/compose-remove-street.mjs dev chrome
STREET_OUTPUT=/tmp/svelo-test node tests/compose-remove-street.mjs test chrome
STREET_OUTPUT=/tmp/svelo-webkit node tests/compose-remove-street.mjs test webkit
STREET_OUTPUT=/tmp/svelo-boxes node tests/compose-remove-boxes.mjs all chrome
```

### Fill with a fixed selection

[The fill benchmark](../../tests/compose-remove-street.mjs) saves original, Smooth, Texture and Generate crops side by side. Set `STREET_PAIRED=1` for additional crops of the known backgrounds. To compare revisions, run the same test files against each server in turn with separate output directories.

We compared [875edd6](https://github.com/NachoEstevo/svelo-studio/commit/875edd6) with [52d4e42](https://github.com/NachoEstevo/svelo-studio/commit/52d4e42) on an M4 Pro using Chrome 159 and WebKit 26.0. Timings below cover the 59 warm calls on real masks in the evaluation set, from decoded pixels to an unencoded overlay. Median annotated area was about 2,836 pixels. Large RAW files can take considerably longer to decode and encode.

| Fill | Chrome median / p95 (ms) | WebKit median / p95 (ms) | RGB error | 1 px gradient error | 4 px gradient error | 4 px contrast gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Smooth | 6.5 / 9.0 | 5 / 7 | 33.26 | 20.60 | 30.46 | 10.86 |
| Texture | 11.1 / 15.7 | 11 / 17 | 36.42 | 21.18 | 33.63 | 7.40 |
| Generate, previous | 7.8 / 10.8 | 9 / 14 | 35.65 | 19.69 | 31.36 | 9.53 |
| Generate, current | 6.6 / 9.9 | 8 / 13 | 33.16 | 18.95 | 30.16 | 10.05 |

The four quality columns average the 60 known-background trials in Chrome, in 8-bit units. Lower is better. Gradient error compares signed differences. Contrast gap compares average absolute differences regardless of edge position. Generate placed edges more accurately on average but lost some local contrast. Texture remains useful when preserving grain matters most. The first Generate call with local assets and runtime glue already present changed from 40.3 to 37.2 ms in Chrome and 50 to 53 ms in WebKit.

RGB error decreased on 49 of 60 evaluation photos and 63 of 80 overall. To isolate more detailed backgrounds we ranked the clean occlusions by mean absolute luminance difference at four pixels (`paired.generate.g4.reference`). In the upper half of the evaluation set, RGB error decreased on 24 of 30 photos, from 44.79 to 42.88 on average. The hidden content behind an actual person remains unknown.

### Automatic removal in Compose

[The UI benchmark](../../tests/compose-remove-boxes.mjs) opens all 80 JPEGs individually in Chrome, drags the annotated box, records the automatic mask, previews Smooth and switches to Generate with a 3 px margin. No manual refinements are used. A case counts as overlapping when other people occupy an area inside the box at least 1% as large as the visible target. We exclude shared pixels and skip crowd annotations without individual polygons.

| Measurement | Previous | Current |
| --- | ---: | ---: |
| Completed previews | 78 / 80 | 80 / 80 |
| Mean mask intersection over union, all 80 | 72.32% | 75.57% |
| Mean mask coverage of target, all 80 | 84.00% | 84.68% |
| Mean mask coverage of target, 36 overlaps | 86.62% | 84.43% |
| Other people in mask / target area, 36 overlaps | 6.79% | 4.01% |
| Other people changed / target area, 35 shared successful overlaps | 16.39% | 12.64% |
| Detection median / p95 | 197.6 / 199.1 ms | 197.4 / 199.3 ms |
| Generate click to preview median / p95 | 98.4 / 115.6 ms | 98.4 / 115.3 ms |

Each ratio uses the visible area of the target person as its denominator, then averages across photos. A pixel counts as changed if any displayed RGB channel moves more than three levels out of 255. The preview includes margin and feather, so it can affect more of a neighbor than the red mask suggests. For comparable outputs the table excludes the one overlapping photo previously blocked at the border. With all 36 overlaps and the missing output counted as zero changes, those figures are 15.94% and 12.36%. Nine of the 80 photos have crowd annotations, so these figures can miss some bystanders.

The tighter selection reduced spill on average but missed more of the target in overlapping cases. Check hands, feet and shadows with **Add**. To protect nearby people, brush with **Erase** and reduce **Margin**. The UI timings include frame waits and use successful previews only. Initial downloads and full-resolution RAW edits are outside this measurement.
