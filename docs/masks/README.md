# Reproduce the selection checks

## Public annotations

Use an empty directory outside the repository. Get the [2017 panoptic annotations](https://cocodataset.org/#download) and extract just `panoptic_val2017.json` and `panoptic_val2017.zip` into it. Keep the inner ZIP compressed. You can use the [official annotation tools](https://github.com/cocodataset/panopticapi) to inspect the labels. Follow the [dataset terms](https://cocodataset.org/#termsofuse) and individual photo licenses. No COCO images or reference masks are included in this repository.

```sh
python3 -m venv /tmp/svelo-masks
/tmp/svelo-masks/bin/pip install numpy scipy Pillow
/tmp/svelo-masks/bin/python docs/masks/coco.py /path/to/checks
```

The script writes an index, one byte per reference pixel and 480 local photographs from the official validation set. It takes the first matching unused frames in ID order within each group and alternates assignments between two disjoint sets. Groups favor a range of skies over buildings, trees, water and mountains, plus negative and subject controls. A frame can contain more than one kind of scenery. The subjects include medium and large instances. These selection rules limit how far the results generalize.

Start the studio and select the directory in the [local benchmark](http://127.0.0.1:4173/tests/mask-corpus.html). Choose **Evaluation** for the held-out 240 photos. The other 240 were used to tune settings. An image without a usable mask still counts. The script skips pixels labeled void and ignores crowd regions for person tests. Foreground begins at 128 out of 255. Boundary accuracy pools classified pixels within two horizontal or vertical pixels of a reference transition, skipping the outer two pixels and unlabeled neighbors. The browser writes per-photo metrics to a downloadable JSON file. Timing varies with machine load.

## Test small subjects

Use another copy of the two annotation files in a fresh directory. The command below selects 400 additional photographs, including subjects with larger examples of the same class nearby. Choose **Evaluation** and leave **Replace skies** off. The page runs the three [small-object prompts](objects.md) on each of 200 reserved images.

```sh
/tmp/svelo-masks/bin/python docs/masks/coco.py /path/to/object-checks --details
```

With the studio running and Playwright available separately, run `node tests/subject-input.mjs` to check a tap, a forward drag, Escape, a reverse drag on a zoomed square crop, Space to pan and reloading the saved selections. Set `PLAYWRIGHT` to an absolute module path if needed.

## Build the sky model

Download the two original `skysegsmall_sim-opt-fp16` files from the [pinned MIT-licensed release tree](https://github.com/xiongzhu666/Sky-Segmentation-and-Post-processing/tree/1f7811b32b64ddc957269defff84bc87a3f0b74f) into a scratch directory. The converter checks their SHA-256 digests before reading the graph.

```sh
/tmp/svelo-masks/bin/pip install tflite==2.18.0 flatbuffers==26.12.11
/tmp/svelo-masks/bin/python docs/masks/sky.py /path/to/weights /tmp/sky.tflite
cmp /tmp/sky.tflite assets/subject/sky.tflite
```

The graph retains the FP16 coefficients, aligned interpolation and final sigmoid. With the optional third argument `384`, it matches the upstream model's input dimensions. On the Fitz Roy sample the converted 384-pixel graph and NCNN agreed on all 147,456 binary classifications with a maximum probability difference of 0.0000052. The shipped graph uses 256 pixels. In a separate test on [60 airplane scenes](https://vision.ime.usp.br/~pmiranda/downloads/sky/SkyDataset.html) the smaller graph used about 152 MiB of worker WASM memory versus 302 MiB at 384. These allocations exclude the editor, browser and GPU. The Python tools are only needed to rebuild the model and test data.

## Additional reference sets

For each additional run, use a fresh folder containing the same two panoptic annotation files. Select the matching folder in the benchmark. Each set alternates tuning and evaluation photos. IDs reserved for one group are excluded from later groups.

```sh
/tmp/svelo-masks/bin/python docs/masks/coco.py /path/to/horizon-checks --horizons
/tmp/svelo-masks/bin/python docs/masks/coco.py /path/to/landscape-checks --landscape
```

- **Horizons** uses 360 new photos. Each half includes 30 with snow, 45 with water, 25 with mountains or rocks, 20 with trees, 20 with buildings, 20 with at least 40% sky, and 20 with snow or sea and no labeled sky. Groups are assigned in that order. A scene can contain several of these elements.
- **Landscape** uses another 260 photos. Each half includes 50 water selections, 50 vegetation selections and 30 photos without either annotation. The benchmark tries both labels on the last 30. Water combines rivers, sea and other water. Vegetation combines grass, trees, flowers and potted plants. A playing field, even a grass field, can be annotated separately. Treat reference mismatches with care.
- Enable **Replace skies** for either sky set. The browser runs the actual studio renderer with Blue and Rose alternately, foreground lighting off, full opacity and no touch-ups. The [implementation](../../tests/sky-quality.js) computes both mask overlap and the visible effect of the composite. Rejected sky masks count as misses. Change percentages pool pixels from accepted photos and skip unlabeled pixels.

## Build the scene model

The second model is [Google DeepLab EdgeTPU S](https://www.kaggle.com/models/google/deeplab-edgetpu), TensorFlow Lite `default-argmax-s` version 1. Use the same Python environment as the sky model. Download and unpack the [original archive](https://www.kaggle.com/api/v1/models/google/deeplab-edgetpu/TfLite/default-argmax-s/1/download) into its own directory.

```sh
/tmp/svelo-masks/bin/python docs/masks/landscape.py /path/to/1.tflite /tmp/landscape.tflite
cmp /tmp/landscape.tflite assets/subject/landscape.tflite
```

The script checks the original and output digests and exposes the last 32-channel convolution before the resize and argmax. The worker uses [ADE20K label IDs](https://github.com/CSAILVision/semantic-segmentation-pytorch/blob/master/data/object150_info.csv) 2 for buildings, 3 for sky, 5, 10 and 18 for vegetation, 17 for mountains and 22 and 27 for water. Inputs are signed 8-bit RGB, 512 × 512. A common offset cancels in the softmax. The worker interpolates the 32 × 32 probability grid and uses the same Blood guide as the sky path. The original weights are unchanged.

We compared three models on 320 tuning images with cached specialist outputs. On the 260 positive frames, a simple spatial bound on a 256 × 256 grid yielded mean sky overlap of 84.37% for XS, 86.73% for S and 86.85% for M. Their median inference times in an already running Chrome worker were 123, 209 and 306 ms. These measurements exclude startup, the specialist and final edge refinement. We chose S for the studio.

## Select landscape regions in Develop and Compose

In Develop, press **M**, then open the arrow beside **Sky**. Choose **Buildings**, **Mountains**, **Vegetation** or **Water**. You can also search for “landscape masks” with Command/Ctrl + K. Each selection creates an editable mask. Use the brush to add or subtract small areas.

In Compose, select a photo layer and press **W** for **Object**. Open **Selection type**, choose a region under **Landscape**, then press **Select**. Use **High detail** to refine edges from the original photo. Press **O** to inspect the mask.

Buildings targets building exteriors and excludes the separate wall class. Mountains can also select dunes or cliffs. The 32 × 32 scene grid can miss isolated roofs and thin ridgelines. Both workspaces reuse the latest scene prediction for up to 30 seconds if every input byte matches. Each selection still fits its own edges to the photo. No additional model is needed.

With the development server running and Playwright available separately, run `node tests/landscape-input.mjs`. Set `PLAYWRIGHT` to an absolute module path if needed. This checks search, selection, cache reuse, switching photos and the saved masks after reload in Chrome and WebKit. It also checks both new Compose selections at desktop and mobile widths. Run `node tests/compose-selection.mjs` to compare Compose alpha and Develop grayscale, including scene reuse between Sky, Mountains and Water. The probes on Fitz Roy, Bow Lake and Tokyo check specific pixels. They provide no measure of whole-image accuracy.
