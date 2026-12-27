# Fujifilm RAW workloads and memory

The X-Trans worker now carries camera metadata with the measured sensor sites. Refinement can start without reopening the file or loading another copy of its compressed bytes. A single RAW worker can run the same tiles locally if the browser cannot sustain a pool. Two narrower changes speed up portrait rotation and the area filter used for the Fit view.

## Local test conditions

An Apple M4 Pro with 12 logical CPUs and 24 GiB ran Chrome 159 and WebKit 26. Each condition used a fresh headless browser with one active test page on a local HTTP server. Chrome reported 12 CPUs and 16 GiB to the page. WebKit reported eight CPUs and no memory estimate. The previous implementation was the RAW code at `42f36f0`. Timings include worker creation, file reading, sensor processing, orientation, Fit filtering, transfers and a thumbnail canvas. They exclude file selection, library storage and frame presentation.

We used four camera files. Original files and derived photographs stay outside this repository.

| Camera | Source | Upright dimensions |
| --- | --- | ---: |
| X-T1 | [Raw Natural Image Noise Dataset](https://doi.org/10.14428/DVN/DEQCIM), file 29408, mugshot ISO 6400 | 4934 × 3296 |
| X-T4 | [raw.pixls.us 3914](fuji.md#browser-measurements) | 6246 × 4170 |
| X-H1 | [Stage lighting, XH1F4774.RAF](https://discuss.pixls.us/t/stage-lighting-at-local-concert/39828), portrait | 4028 × 6032 |
| X-T5 | [raw.pixls.us 6122](fuji.md#other-cameras) | 7752 × 5178 |

RawNIND is by Benoit Brummer and Christophe De Vleeschouwer, Open Data @ UCLouvain, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The peak is the macOS physical footprint high-water mark of the browser's content process. CPU seconds sum user and system time for that same process, including its workers. A separate GPU process, browser services and system memory are outside those figures. The measurements give no battery or power readings.

## Opening a file

The table shows medians of three runs per browser, file and version. Preview measures time until the frame is usable by the renderer. Full is cumulative from starting the interactive decode through the final three-pass frame. Both versions use six tile workers.

| Browser | File | Preview, previous → current | Full, previous → current | CPU seconds | Peak MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| Chrome | X-T4 | 1.529 → 1.509 s | 2.973 → 2.908 s | 6.157 → 6.078 | 892 → 784 |
| WebKit | X-T4 | 1.168 → 1.128 s | 2.675 → 2.585 s | 6.285 → 6.181 | 1120 → 951 |
| Chrome | X-H1 | 1.566 → 1.448 s | 3.106 → 2.909 s | 6.084 → 5.902 | 825 → 740 |
| WebKit | X-H1 | 1.211 → 1.099 s | 2.755 → 2.551 s | 6.181 → 5.946 | 1030 → 906 |

The largest latency gains were on the rotated X-H1. Portrait transposition writes a strip of 16 destination rows at a time. The camera filter precomputes source-column coverage and keeps each pixel's accumulation order and precision unchanged. 16-bit PNG and TIFF files and images with alpha stay on the general filter.

## Drawing and responsiveness

A 16 ms timer tracked main-thread gaps. It does not measure touch latency or display refresh. Across the twelve current decode-only X-T4 and X-H1 openings, the largest gap was 26 ms. Drawing the Fit frame and reading the histogram synchronously can block for longer. Each condition below started in a fresh tab. Renderer creation completed before the timed interval.

| Browser | File | Decode | First Fit + histogram, cumulative | Full + histogram | Longest timer gap |
| --- | --- | ---: | ---: | ---: | ---: |
| Chrome | X-T4 | 1.495 s | 1.904 s | 3.309 s | 415 ms |
| WebKit | X-T4 | 1.133 s | 1.549 s | 3.012 s | 432 ms |
| Chrome | X-T5 + 192 MiB | 2.241 s | 2.263 s | 4.203 s | 26 ms |
| WebKit | X-T5 + 192 MiB | 1.655 s | 1.677 s | 3.645 s | 27 ms |

The X-T4 ran first. In a later run of the same file on the local workload page with 64 MiB held, the source upload, draw and synchronous histogram together took 19.8 ms in Chrome and 20 ms in WebKit. The first-run delay was outside the decoder. Shader and driver caches were uncontrolled, so these results cannot isolate a cause or predict first-use latency.

## Retaining another frame

A test page touched and held a separate 192 MiB buffer throughout each run. That approximates keeping one extra 25 MP RGBA16 array alive. The buffer is included in the peak. This exercise limits available headroom in the tab. It cannot establish how a phone handles memory pressure.

With the X-T5, a single run per worker count included that buffer and both interactive stages. The test controlled the worker count by overriding the memory estimate visible to the test worker. The one-worker case used an experimental 2 GiB threshold that was subsequently removed. No system memory settings changed.

| Browser | Workers | Preview | Full | CPU seconds | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome | 6 | 2.254 s | 4.195 s | 9.427 | 1327 |
| Chrome | 2 | 2.235 s | 5.902 s | 9.098 | 1310 |
| Chrome | 1 | 2.227 s | 8.901 s | 8.988 | 1331 |
| WebKit | 6 | 1.660 s | 3.614 s | 9.452 | 1619 |
| WebKit | 2 | 1.693 s | 5.583 s | 9.152 | 1440 |
| WebKit | 1 | 1.659 s | 8.850 s | 8.994 | 1441 |

The previous six-worker versions peaked at 1492 and 1641 MiB respectively. Two workers reduced the current peak by 179 MiB in WebKit and 17 MiB in Chrome. A single local decoder still needs its own Wasm heap while the final frame is copied. Reducing the limit from two to one saved no memory in this test and cost about three seconds. We kept the two-worker cap when the browser reports little memory. A single worker is useful on dual-core devices and when browsers restrict child workers.

## Full-quality batches

Each run processed X-T1, X-T4, X-H1 and X-T5 in order twice, with the same 192 MiB allocation. Files ran sequentially with direct full development. Each row is one eight-file run. ZIP encoding, rendering and disk writes are outside this measurement. The X-T1 has enough tiles for at most five workers.

**GC** left each completed frame to garbage collection. **Explicit** used the current [cleanup](../lib/raw.js) immediately after the last sample read. Both groups use the revised decoder. The [real batch exporter](../lib/project-batch.js) waits for the encoder before releasing temporary developments, including on failure or cancellation. It never releases the active editor's borrowed frame. Selected photos and cached previews were checked separately with [browser tests](../tests/raw-batch.js).

| Browser | Worker cap | Cleanup | Batch | Slowest file | CPU seconds | Peak MiB | Longest gap |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Chrome | 6 | GC | 18.022 s | 3.261 s | 44.780 | 1532 | 18 ms |
| Chrome | 2 | GC | 27.646 s | 5.348 s | 45.287 | 1515 | 19 ms |
| Chrome | 1 | GC | 42.449 s | 8.044 s | 42.834 | 1533 | 19 ms |
| Chrome | 6 | explicit | 18.197 s | 3.339 s | 45.049 | 1080 | 20 ms |
| Chrome | 2 | explicit | 26.820 s | 5.192 s | 43.868 | 1063 | 19 ms |
| WebKit | 6 | GC | 18.601 s | 3.582 s | 49.712 | 2841 | 90 ms |
| WebKit | 2 | GC | 27.300 s | 5.143 s | 46.206 | 2194 | 64 ms |
| WebKit | 1 | GC | 44.681 s | 8.586 s | 45.613 | 2408 | 80 ms |
| WebKit | 6 | explicit | 18.105 s | 3.279 s | 48.774 | 1062 | 24 ms |
| WebKit | 2 | explicit | 27.401 s | 5.183 s | 46.347 | 969 | 24 ms |

At the automatic cap, explicit release cut peak footprint by 452 MiB in Chrome and 1779 MiB in WebKit. The WebKit run with explicit cleanup had no timer gap of 50 ms or more. Releasing buffers early requires `ArrayBuffer.transfer`. On older browsers, lifetime still depends on garbage collection. The one-worker control ran only with garbage collection. These single-run timings are especially sensitive to other activity and allocation policy.

## Equivalence and recovery

We compared all native RGBA16 samples, Fit RGBA16 samples, thumbnail pixels, scene metadata and camera metadata on all four files in each browser. The interactive frame matched the previous bilinear decoder. Refinement matched a direct development. The direct result matched the original serial three-pass decoder. The reference also used the previous Fit filter. Each file ran with one worker limit in this check, one for X-T1, two for X-H1 and six for X-T4 and X-T5. The preview's exposed metadata was deliberately modified before refinement. It had no effect on the final frame. The accelerated preview and refinement together read the file once.

We repeated direct full development on each camera in both browsers with one, two and the automatic number of workers. All 24 developments matched within their camera and browser comparisons, sample for sample.

On the X-T1, blocking the child worker module and independently failing the nineteenth tile dispatch both exercised single-worker recovery. In both browsers the recovered frame matched the serial reference, including its Fit array, thumbnail and metadata. Both scenarios still needed only one file read. The test server injected these failures. They model worker errors within a running tab. Recovery from an operating system terminating the tab remains untested.

## Repeat locally

1. Start `npm start` and open [RAW workloads](http://127.0.0.1:4173/tests/raf-pressure.html) in a fresh tab. Select one or more local camera files. Start without an extra allocation. Use **Interactive decode** for the first table, **Interactive + Fit render** for the histogram test and **Direct full quality** for batches.
2. Choose a worker limit or **Automatic** and press **Measure**. Keep the tab in front. The displayed frame size only counts the native and Fit arrays. Record the actual number of workers. Stop cancels a pending decode.
3. To compare every sample, open the [single-file page](http://127.0.0.1:4173/tests/raw-performance.html), choose **Verify X-Trans** and select a limit. It runs five developments and compares against the current stock decoder. Use a machine with enough memory for two full frames at once.
4. For a macOS process trace, identify the PID of the test page's renderer in the browser task manager or Activity Monitor. Start a fresh process for each condition because its lifetime peak includes earlier work. Compile the optional [sampler](../tests/raf-process.c) with the local command-line tools. Replace 12345 with that PID.

```sh
clang -O2 tests/raf-process.c -o /tmp/svelo-raf-process
/tmp/svelo-raf-process 12345 > /tmp/svelo-raf.csv
```

Start **Measure** after the sampler starts. Press Control-C in the terminal after completion. The CSV records epoch milliseconds, footprint, resident size, lifetime peak and cumulative CPU milliseconds at roughly 20 ms intervals. Match the epoch range shown in the page. Subtract the CPU values immediately before and after that interval and divide by 1000. Read the lifetime peak in MiB at completion. Repeat each condition with a new content process. A different decoder, camera, browser or memory policy may give different results.
