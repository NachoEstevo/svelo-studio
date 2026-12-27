# Editing a Fujifilm X-Trans RAF

While **Refining…** is visible, you can adjust exposure, color and crop at the final pixel dimensions. Wait for the indicator to clear before judging hair, foliage, fine fabric and sharpening at 100%. If you request an export during development, Luma waits for the same full-quality result. **Preview only** means refinement failed. Export will retry and report an error if the full pass fails again.

## What runs in the browser

The [RAF reader](../lib/raf.js) checks the camera file signature and the 6 × 6 mosaic in the first metadata directory. This survives a library reload, which can restore an unnamed Blob. [LibRaw locates the directory](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/metadata/identify.cpp#L584-L591) and [identifies X-Trans from tag 0x0131](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/metadata/fuji.cpp#L1198-L1207). An absent or unrecognized layout, a Bayer RAF, a DNG and a legacy RAW edit all retain the usual single development.

For a recognized scene-linear RAF, the [first pass](../lib/raw-decode.js) uses bilinear interpolation. It keeps linear 16-bit camera RGB, recorded white balance, the camera transform, orientation, native zoom and an area-filtered 2560-pixel editing proxy. The embedded camera JPEG is never the editing source.

The [second pass](../lib/refine.js) uses the original three-pass X-Trans algorithm in a new worker. The editor replaces the source under the current edits. Changing the selected photo cancels obsolete work. Batch export reuses the open photo’s full-quality development and requests full quality directly for other photos. Neither the temporary interpolation mode nor a second copy of the RAW is saved in the project.

This shortens the wait to start editing. Both passes unpack the file. Total CPU time and peak memory can increase. On this sample each native RGBA16 buffer takes about 199 MiB and each Fit buffer about 33 MiB, before decoder memory, canvases and GPU textures.

## Browser measurements

The test used the [Fujifilm X-T4 lossless 14-bit RAF, sample 3914](https://raw.pixls.us/getfile.php/3914/nice/Fujifilm%20-%20X-T4%20-%2014bit%2014bit%20lossless%20compressed%20%283%3A2%29.RAF) from raw.pixls.us on an Apple M4 Pro. The output was 6246 × 4170 with a 2560 × 1709 Fit proxy in both modes. Each row reports medians of three alternating pairs of fresh worker calls. Timings include file reading, decoding, buffer transfer and thumbnail canvas creation. They exclude library persistence, GPU drawing and export.

| Browser | Interactive pass | Full pass alone | Time saved before editing |
| --- | ---: | ---: | ---: |
| Chrome 159 | 1.887 s | 12.757 s | 85% |
| WebKit 26 | 1.433 s | 10.475 s | 86% |

In a separate editor check, the **Refining…** control appeared 2.30 s after file selection in Chrome and 1.80 s in WebKit. We changed exposure, loaded the matching DCP, set 5500 K and 63% reconstruction, then requested a Display P3 PNG during refinement and repeated the export after refinement. Both requests used the same full-quality pass. Within each browser, the two 1080 × 721 files matched byte for byte. The [PNG reader](../tests/read-png.js) verified the embedded profile and 16-bit row data. Reloading and switching photos during the next development also succeeded. Cancelling and resuming a batch while refining produced a valid ZIP in each browser, with two decoder workers total.

For a local comparison, run `npm start` and open the [RAW performance page](http://127.0.0.1:4173/tests/raw-performance.html). Measure **Scene linear · interactive** and **Scene linear · full** on the same file. This page isolates each pass and reports the first GPU render separately. Check for **X-Trans preview** in the first result to confirm that the shortcut applied.

## Interpolation trade-offs

Run the [mode comparison](../tests/raf-performance.mjs) with a local RAF. It requires no additional packages.

```sh
node tests/raf-performance.mjs /path/to/photo.RAF
```

These are single runs with Node 26 and the bundled Wasm decoder on the same machine, with source bytes in memory. The [LibRaw 0.22.2 dispatch](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/postprocessing/dcraw_process.cpp#L164-L178) maps both 3 and 4 to the same X-Trans algorithm. They produced identical native arrays. Timing varies between runs.

| LibRaw option | Interpolation | Native size | Development | Native PSNR | Fit mean error | Fit p99 error |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 0 | Bilinear | 6246 × 4170 | 1.66 s | 55.32 dB | 0.479 | 3 |
| 1 | VNG | 6246 × 4170 | 3.10 s | 58.35 dB | 0.418 | 3 |
| 2 | X-Trans, one pass | 6246 × 4170 | 5.38 s | 72.53 dB | 0.075 | 1 |
| 3 | X-Trans, three passes | 6246 × 4170 | 12.93 s | Reference | 0 | 0 |
| 4 | X-Trans, three passes | 6246 × 4170 | 9.69 s | Identical | 0 | 0 |
| Half size | Reduced | 3123 × 2085 | 1.09 s | — | 0.956 | 7 |

Native PSNR compares all 16-bit camera RGB samples against mode 3 with a peak of 65535. Fit errors are absolute differences in 8-bit sRGB channel codes after applying the same matrix and transfer curve to both proxies. For mode 0, 99% of the Fit channel differences were at most three codes. Errors can be much larger near individual edges. The measurements describe one scene before edits. They do not establish color accuracy or predict quality on another sensor.
