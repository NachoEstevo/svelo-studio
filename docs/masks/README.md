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

## Build the sky model

Download the two original `skysegsmall_sim-opt-fp16` files from the [pinned MIT-licensed release tree](https://github.com/xiongzhu666/Sky-Segmentation-and-Post-processing/tree/1f7811b32b64ddc957269defff84bc87a3f0b74f) into a scratch directory. The converter checks their SHA-256 digests before reading the graph.

```sh
/tmp/svelo-masks/bin/pip install tflite==2.18.0 flatbuffers==26.12.11
/tmp/svelo-masks/bin/python docs/masks/sky.py /path/to/weights /tmp/sky.tflite
cmp /tmp/sky.tflite assets/subject/sky.tflite
```

The graph retains the FP16 coefficients, aligned interpolation and final sigmoid. With the optional third argument `384`, it matches the upstream model's input dimensions. On the Fitz Roy sample the converted 384-pixel graph and NCNN agreed on all 147,456 binary classifications with a maximum probability difference of 0.0000052. The shipped graph uses 256 pixels. In a separate test on [60 airplane scenes](https://vision.ime.usp.br/~pmiranda/downloads/sky/SkyDataset.html) the smaller graph used about 152 MiB of worker WASM memory versus 302 MiB at 384. These allocations exclude the editor, browser and GPU. The Python tools are only needed to rebuild the model and test data.
