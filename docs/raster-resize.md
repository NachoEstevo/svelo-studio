# Resize and native detail

When a browser decodes an original, the size used by one canvas draw can affect later draws. In Chrome 159 a second export of a 2560 × 1707 JPEG at 1024 px varied by up to 39 levels on an 8-bit scale depending on the previous export size. This could make an unchanged project look different after a reset or reload.

For a reduced export Svelo draws and reads a single pixel at the original scale before drawing the resized tiles. This requests a full-resolution decode without allocating a second full-size canvas. Browser cache behavior can change. We test repeatability within each engine and allow different resampling filters between engines.

At native size Svelo asks for a read-optimized canvas when preparing sRGB tiles for export and zoom. In Chrome this brings the samples in line with direct WebGL upload. A one-level difference can otherwise change which nearby texture Patch selects. Display P3 already uses a read-optimized canvas. RAW and [16-bit raster originals](raster.md) have separate sample upload paths.

## Reproduce

Run `npm start` and open [Resize and native detail](../tests/resize.html). The [extended run](../tests/resize.html?stress) includes all eight bundled JPEGs.

1. Compare the decoded pixels of 1024 px PNG deliveries from a fresh source and after exports at 1536, 2560 and 512 px.
2. Compare a native JPEG export with both the direct preview and a zoom window over a small proxy. The maximum difference must be one code or less, with mean absolute error below 0.02.
3. Check eight color patches and three sinusoidal gratings on a generated PNG. The first two frequencies measure preserved detail and the last measures aliasing. Repeat the size sequence for WebP when the browser can encode it.

## Local checks

Chrome 159 and WebKit 26 passed the extended run on an Apple M4 Pro. The native comparison was exact in both. The grating amplitudes at 0.06, 0.15 and 0.37 cycles per source pixel were 96.0, 72.5 and 29.5 in Chrome and 102.2, 89.9 and 5.1 in WebKit. The input amplitude was 102 and the resized image's cutoff was 0.20 cycles per source pixel.

Separate checks in both engines covered WebP and AVIF decoding, tagged Display P3 JPEG and PNG inputs, and 16-bit Display P3 delivery. A project combining Patch, a custom sky, a linked mask, crop, rotation and a tagged LUT produced identical pixels when reopened from a project, sidecar or shoot. The first photo in the full and interrupted ZIPs matched the single delivery.

### Cost on this machine

Medians of five warm JPEG exports per size, in milliseconds, at quality 0.94 and +0.35 EV.

| Browser | Source | 1024 px before → after | Full size before → after |
| --- | --- | ---: | ---: |
| Chrome 159 | 2560 × 1707 | 9 → 9 | 42 → 50 |
| Chrome 159 | 4416 × 2944 | 7 → 8 | 115 → 138 |
| WebKit 26 | 2560 × 1707 | 15 → 15 | 72 → 69 |
| WebKit 26 | 4416 × 2944 | 13 → 14 | 193 → 194 |

At native zoom, a 1060 × 696 window over the larger JPEG sustained about 60 frames per second before and after the change. Each test used 180 frames after warm-up at each pan speed, 17 and 61 source pixels per frame. In Chrome the 95th percentile draw time rose from 2.8 to 8.3 ms at the slower speed and from 0.9 to 3.5 ms at the faster one. There were no frame intervals above 22 ms in either engine. Slower devices and higher refresh rates can show a larger effect.
