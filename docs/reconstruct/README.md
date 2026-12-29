# Local background reconstruction

In **Compose → Retouch → Remove**, select a distraction, include its shadow, then choose **Preview → Generate**. Compare against **Smooth** for flat areas and **Texture** for dense detail. The Misty Forest [example](https://svelo.nachoestevo.com/?example=remove) starts with Generate. **Apply** stores an independent 16-bit repair layer. Switching fills reuses the draft, and refining the selection discards the cached results.

The model predicts a plausible continuation. It has no knowledge of the hidden scene. Inspect faces, lettering, railings, brickwork and intersecting objects at full resolution. A box may miss a limb, a bag or a shadow. Add or erase mask pixels before applying. For fine wires, start with Patch.

## What runs on the device

- A short-lived worker reads a bounded square around the mask. Generate loads the existing local TensorFlow Lite SIMD runtime and a 665,196-byte FP16 generator on demand. The optional offline installation also caches them. No photo, mask or prompt leaves the device.
- Blood WebAssembly builds a 64 × 64 input from 8-bit or 16-bit pixels. A single masked tap invalidates that sample. The model receives visibility and three color channels standardized using only visible context. The 18-convolution encoder and decoder use skip connections to predict the missing structure.
- Blood projects the prediction back into the native crop. A patch search scores only intact donors against the visible boundary and prediction. It favors aligned edges, reuses neighboring offsets, and transfers fine spatial variation with bounded color correction. The rest of the source is unchanged.
- The padded region must fit 1,200 pixels on each axis and have a clean border. The selection with feather may cover up to 500,000 pixels or 20% of the source, whichever is smaller. Use an opaque, unlocked photo layer. High-resolution sources still incur decode and encoding costs.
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

The generator checksum is in [NOTICE](../../assets/subject/NOTICE). GPU training can vary across hardware and runtime versions.

## Testing on urban photographs

[The benchmark](../../tests/compose-remove-street.mjs) specifies image IDs, masks and offsets from COCO val2017. Twenty photographs were used for tuning. Sixty different photos were reserved for the final comparison. The real person is removed using the annotated mask, with a 3 px margin. A second pass shifts the same silhouette to a region without annotated people and occludes it with magenta. Only that second pass has a known underlying image for scoring. These tests isolate fill quality from object detection.

Run a local server with `npm start`. Set `REPAIR_COCO` to a val2017 image folder with `instances_val2017.json` in its parent directory. Set `PLAYWRIGHT` to the installed Playwright module if needed.

```sh
STREET_OUTPUT=/tmp/svelo-dev node tests/compose-remove-street.mjs dev chrome
STREET_OUTPUT=/tmp/svelo-test node tests/compose-remove-street.mjs test chrome
node tests/compose-remove-street.mjs test webkit
```

Measured on an M4 Pro with Chrome 159 and WebKit 26.0. Median and p95 refer to 59 warm calls on real person masks after one initial call per fill. The measured step starts with decoded pixels and ends with an unencoded overlay. It excludes detection, worker startup, image codecs, layer rendering and display. The median annotated area was about 2,836 pixels. These are small subjects in JPEGs, not full-size RAW latency estimates.

| Fill | Chrome median / p95 (ms) | WebKit median / p95 (ms) | RGB error | 1 px gradient error | 4 px contrast gap |
| --- | ---: | ---: | ---: | ---: | ---: |
| Smooth | 5.8 / 7.6 | 5 / 7 | 33.26 | 20.60 | 10.86 |
| Texture | 10.1 / 14.4 | 11 / 17 | 36.42 | 21.18 | 7.40 |
| Generate | 7.8 / 10.6 | 9 / 14 | 35.65 | 19.69 | 9.53 |

The three error columns are Chrome averages over 60 paired occlusions in 8-bit units. Lower is better. Gradient error compares signed differences. Contrast gap compares average absolute differences regardless of edge position. Smooth predicted color most closely on average, Texture kept more contrast, and Generate gave the smallest one-pixel gradient error. The first Generate call took 37.8 ms in Chrome and 52 ms in WebKit with local assets and runtime glue already present.

A separate manual-flow automation used the actual box selector on 15 of these photos in Chrome. All 15 produced a preview. Median mask intersection over union was 0.809. In the hardest case it dropped to 0.464. Median Generate click-to-preview time was 98.7 ms including frame waits, after the detector and first Smooth preview. No estimate of first-download latency is implied. Review the red mask before judging the fill.
