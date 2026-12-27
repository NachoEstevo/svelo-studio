# Editing a Fujifilm X-Trans RAF

While **Refining…** is visible, you can adjust exposure, color and crop at the final pixel dimensions. Wait for the indicator to clear before judging hair, foliage, fine fabric and sharpening at 100%. If you request an export during development, Svelo waits for the same full-quality result. **Preview only** means refinement failed. Export will retry and report an error if the full pass fails again.

## What runs in the browser

The [RAF reader](../lib/raf.js) checks the camera file signature and the 6 × 6 mosaic in the first metadata directory. This survives a library reload, which can restore an unnamed Blob. [LibRaw locates the directory](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/metadata/identify.cpp#L584-L591) and [identifies X-Trans from tag 0x0131](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/metadata/fuji.cpp#L1198-L1207). An absent or unrecognized layout, a Bayer RAF, a DNG and a legacy RAW edit all retain the usual single development.

For a recognized scene-linear RAF, the [first pass](../lib/raw-decode.js) uses bilinear interpolation. It keeps linear 16-bit camera RGB, recorded white balance, the camera transform, orientation, native zoom and an area-filtered 2560-pixel editing proxy. The embedded camera JPEG is never the editing source.

The [second pass](../lib/refine.js) uses the full three-pass X-Trans algorithm. The editor replaces the source under the current edits. Changing the selected photo cancels obsolete work. Batch export reuses the open photo’s full-quality development and requests full quality directly for other photos. Projects keep the original camera file and edit history.

### Parallel development

The [optional LibRaw build](../assets/raw/xtrans/README.md) unpacks the RAF once when you open the editor. During [bilinear interpolation](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/demosaic/misc_demosaic.cpp) each pixel keeps its one measured channel. Before returning the preview, the worker packs just those sites into a temporary 16-bit plane in the original sensor orientation. It also stores a private copy of the camera settings and metadata. Refinement restores the measured sites, computes green limits and runs all three passes without another file read. Changing profiles during refinement cannot modify the stored camera settings. The interpolated preview colors never feed the final demosaic. Direct development can skip the preview entirely.

The [scheduler](../lib/xtrans.js) assigns 512 × 512 tiles with 16 pixels of overlap and three extra input pixels on every side. Each tile preserves the 6 × 6 pattern phase. The [original algorithm](https://github.com/LibRaw/LibRaw/blob/0.22.2/src/demosaic/xtrans_demosaic.cpp) updates the image in place. A tile waits for its left neighbor and for the previous row through the upper-right neighbor. This preserves the samples a serial scan would see at the seams. LibRaw finishes the outer border before orientation and display conversion.

Svelo caps the pool at six workers. The scheduler limits concurrency to the useful number of tiles and reserves one logical CPU where possible. A browser reporting up to 4 GiB of memory gets at most two workers. The same cap applies when memory is unknown and the browser exposes four CPUs or fewer. On one or two logical CPUs the existing RAW worker processes the tiles itself. The single-worker path uses the same algorithm. Each tile decoder owns its Wasm heap. Sharing compiled code requires no shared memory or special server headers.

If the worker pool fails, the RAW worker completes unfinished tiles from the last consistent sensor state. If the accelerator is unavailable, Svelo can reread the file with the stock full-quality decoder. Cancelling terminates the job. A retry may need the file again because the packed mosaic is transferred once.

On the X-T4 each native RGBA16 frame occupies about 199 MiB and each Fit buffer about 33 MiB. A packed mosaic costs about 50 MiB until transferred. Each worker adds about 28 MiB of scratch and tile buffers. These sizes exclude decoder overhead, the original file, canvases and GPU textures. See [memory, CPU and latency measurements](fuji-pressure.md) for process peaks, controlled pressure runs and the local workload test.

## Browser measurements

These timings describe the original parallel release. The [follow-up tests](fuji-pressure.md) cover the revised refinement, rotation, filtering and single-worker paths.

We used the [Fujifilm X-T4 lossless 14-bit RAF, sample 3914](https://raw.pixls.us/getfile.php/3914/nice/Fujifilm%20-%20X-T4%20-%2014bit%2014bit%20lossless%20compressed%20%283%3A2%29.RAF) from raw.pixls.us on an Apple M4 Pro. Output was 6246 × 4170 with a 2560 × 1709 Fit proxy. Values below are medians of three runs per browser and path.

| Browser | Serial full | Parallel full | Speedup | Interactive | Refinement | Editor ready | Editor at full quality |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome 159 | 13.349 s | 2.296 s | 5.81× | 1.529 s | 1.441 s | 1.590 s | 3.070 s |
| WebKit 26 | 10.637 s | 2.288 s | 4.65× | 1.162 s | 1.484 s | 1.270 s | 2.988 s |

**Serial full** and **Parallel full** measure direct full-resolution development from the file. Both include a fresh worker, file reading, decode, Fit resampling, transfer and a thumbnail canvas. **Interactive** and **Refinement** measure the two stages separately. **Editor ready** and **Editor at full quality** are cumulative from the file input change event in separate runs of the editor at 1440 × 920. The observer waited two animation frames after **Refining…** and **Scene linear** appeared. These editor timings include the library and screen updates.

### Other cameras

One run per file per browser. Times show direct serial and accelerated full development. Each sample is a CC0 RAF from raw.pixls.us.

| Camera and archive ID | Native size | 14-bit format | Chrome 159 | WebKit 26 |
| --- | ---: | --- | ---: | ---: |
| [X-T1 · 2421](https://raw.pixls.us/getfile.php/2421/nice/Fujifilm%20-%20X-T1%20-%2014bit%2014bit%20uncompressed%20%283%3A2%29.RAF) | 4934 × 3296 | uncompressed | 7.992 s → 1.272 s | 6.130 s → 1.234 s |
| [X-T2 · 865](https://raw.pixls.us/getfile.php/865/nice/Fujifilm%20-%20X-T2%20-%2014bit%2014bit%20compressed%20%283%3A2%29.RAF) | 6032 × 4028 | compressed | 12.598 s → 2.163 s | 9.766 s → 2.153 s |
| [X-T5 · 6122](https://raw.pixls.us/getfile.php/6122/nice/Fujifilm%20-%20X-T5%20-%2014bit%2014bit%20compressed%20%283%3A2%29.RAF) | 7752 × 5178 | compressed | 20.401 s → 3.236 s | 15.826 s → 3.217 s |

### What matched

For all four files in both browsers, every native RGBA16 value, Fit RGBA16 value, thumbnail pixel and camera metadata field matched the serial reference. We compared the interactive preview to the original bilinear pass, then compared the refined frame to a direct parallel decode and the direct decode to the original three-pass result. For the X-T4 alone that covers 78,137,460 native RGB values per comparison. We also retested the X-T1 with EXIF rotation flags 6 and 8 in Chrome. These tests establish equivalence on the files checked. They cannot predict another camera or browser.

In the editor, we changed exposure, loaded the matching X-T4 DCP with HueSatMap enabled, set 5500 K and 63% reconstruction, and requested a Display P3 PNG16 during refinement. Repeating that export after completion produced the same 1080 × 721 bytes within each browser. Switching photos during a new development succeeded. Cancelling and resuming a batch while refining produced a ZIP in each browser.

To check a local file, run `npm start`, open the [RAW performance page](http://127.0.0.1:4173/tests/raw-performance.html), choose **Verify X-Trans** and press **Measure**. The [verifier](../tests/raf-verify.js) runs five decodes and reports any mismatch or fallback. It keeps the file out of the library. The other modes measure frame rendering and histogram readback separately.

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
