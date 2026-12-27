# How Auto handles noise and texture

On noisy color RAW files above ISO 800, **Detail → Adaptive → Auto** can now smooth a flat area while retaining a nearby thread or printed line. Check at **100%**. If a smooth shadow still looks busy, try lowering **Preserve detail**. If fabric looks too soft, raise it. [Portrait measurements](../portrait-raw.md#six-real-exposures) cover the separate **Recover texture** control.

Across seven independent scenes, the new Auto lowered flat-area brightness error by **5.37%** and texture error by **3.46%** on average. Response to reference texture increased by **3.10%**. One plant photograph had a slight increase in flat-area error. The test measures how closely details match the quieter exposure. Even the lower ISO images contain noise.

## Reproduce a comparison

1. Start the studio and open the [matched RAW check](http://127.0.0.1:4173/tests/iso-check.html).
2. Choose two RAW exposures from a fixed camera. Use the same still subject, aperture, focus and framing. Enter the lower ISO file first. Any exposure adjustment applies to the higher ISO file.
3. Press **Compare**. The browser develops one file at a time without importing them into the library. Compare the two Auto rows, then the two rows with sharpening off. **Off** provides a reference for the amount of contrast before filtering.
4. Check the exposure correction and number of aligned crops. Large variations across the image can indicate a lighting change. The table leaves a dash when too few pixels support a measurement.

The test used 30 RAW files from Benoit Brummer and Christophe De Vleeschouwer, [Raw Natural Image Noise Dataset](https://doi.org/10.14428/DVN/DEQCIM), Open Data @ UCLouvain, 2025, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The tables give the archive file IDs. No photographs are included here.

## Results

Sixteen comparisons cover 14 scenes and eight camera models. Nine pairs informed the filter. Seven more scenes, including four additional camera models, were measured after fixing its behavior. Chrome 159 and WebKit 26 produced identical registrations, pixel counts and measurements. They accepted 162 of 192 native crops. Each value below averages the percentage change for each pair, giving a small image and a large image equal weight.

| Set | Sharpen | Flat Y error | Flat color error | Texture error | Texture response | Y edges | Color edges |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, 9 pairs | Auto | −5.08% | −0.29% | −2.85% | +3.34% | +1.64% | −0.10% |
| Independent, 7 pairs | Auto | −5.37% | −0.22% | −3.46% | +3.10% | +1.55% | −0.16% |
| Independent, 7 pairs | Off | −5.29% | −0.21% | −3.41% | +3.11% | +1.53% | −0.18% |
| All 16 | Auto | −5.20% | −0.26% | −3.12% | +3.24% | +1.60% | −0.13% |
| All 16 | Off | −5.16% | −0.25% | −3.09% | +3.25% | +1.59% | −0.13% |

The following arrows show previous → current Auto with sharpening. Error is local RMS in 8-bit sRGB display levels. Lower is better. Texture response is a percentage of the unfiltered image's response to the same reference. Values near 100% keep similar contrast. Crops are out of 12.

### Independent scenes

| Scene | Camera | File IDs | ISO | EV | Crops | Flat Y error | Texture error | Texture % |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 7D-2 | Canon EOS 7D | 30549 / 30043 | 100 / 6400 | -0.29 | 11 | 3.499 → 3.403 | 4.21 → 4.10 | 71.0 → 73.1 |
| museum | Canon EOS 500D | 30031 / 29518 | 100 / 3200 | +0.03 | 10 | 3.790 → 3.659 | 4.06 → 3.94 | 84.7 → 84.9 |
| plant | Canon EOS 6D | 30145 / 30851 | 100 / 12800 | -0.02 | 9 | 2.302 → 2.306 | 3.65 → 3.58 | 75.5 → 77.6 |
| pens | Panasonic DMC-GH1 | 29815 / 30458 | 100 / 3200 | +0.13 | 7 | 3.002 → 2.880 | 3.68 → 3.56 | 72.2 → 77.3 |
| sewing | Nikon Z 6 | 30593 / 30340 | 50 / 6400 | +1.03 | 7 | 3.206 → 3.028 | 3.65 → 3.46 | 76.6 → 79.3 |
| rug | Sony ILCE-7C | 28579 / 28851 | 50 / 4000 | +1.02 | 12 | 2.094 → 1.844 | 2.84 → 2.72 | 81.3 → 83.5 |
| heads | Fujifilm X-T1 | 30620 / 29683 | 200 / 6400 | +1.58 | 11 | 2.478 → 2.231 | 3.52 → 3.37 | 79.5 → 81.3 |

### Development scenes

| Scene | Camera | File IDs | ISO | EV | Crops | Flat Y error | Texture error | Texture % |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| clothes | Sony ILCE-7C | 28554 / 29137 | 50 / 2500 | +1.02 | 9 | 2.558 → 2.372 | 3.06 → 2.96 | 89.7 → 89.6 |
| keyboard | Sony ILCE-7C | 28454 / 28900 | 50 / 8000 | +1.03 | 12 | 3.041 → 2.890 | 3.77 → 3.63 | 66.7 → 66.9 |
| suitcase | Nikon D40 | 28770 / 29069 | 200 / 3200 | -0.16 | 12 | 2.713 → 2.694 | 4.32 → 4.30 | 58.3 → 60.6 |
| chart | Canon EOS 6D | 30240 / 30960 | 100 / 1600 | -0.02 | 9 | 1.579 → 1.569 | 2.07 → 2.07 | 88.8 → 88.8 |
| chart | Canon EOS 6D | 30240 / 29924 | 100 / 6400 | -0.05 | 9 | 2.367 → 2.263 | 3.17 → 3.05 | 62.4 → 66.8 |
| books | Fujifilm X-T1 | 29512 / 30226 | 200 / 1600 | -0.05 | 12 | 1.481 → 1.454 | 1.86 → 1.86 | 90.2 → 90.3 |
| books | Fujifilm X-T1 | 29512 / 31090 | 200 / 6400 | +1.57 | 12 | 1.838 → 1.726 | 2.73 → 2.61 | 64.5 → 68.8 |
| cup | Fujifilm X-T1 | 30897 / 29408 | 200 / 6400 | +1.50 | 8 | 1.731 → 1.601 | 2.64 → 2.55 | 60.7 → 65.8 |
| clay | Fujifilm X-T1 | 29822 / 30428 | 200 / 4000 | +0.89 | 12 | 2.125 → 1.864 | 2.78 → 2.62 | 78.8 → 81.7 |

## What changed

[Auto](../../lib/raw-detail.js) still uses the [Blood measurements](../../engine/src/noise.blood) for luminance, color and multiscale strength. The new adjustment needs a positive ISO contribution, measured noise, a color sensor and active luminance and multiscale filters. Existing edits keep the previous response. Applying Auto again opts in on eligible files. Luminance or Multiscale at zero, or Preserve detail at 100, bypass the adjustment.

The [shader](../../render/raw-detail.js) reuses sums from the 3 × 3 and 5 × 5 neighborhoods. In flat areas it moves the remaining luminance residual toward the inner average. At an edge it returns only lost contrast supported by both the direction of the gradient and the difference between the two averages. Isolated specks receive less recovery. This adds no texture reads. The chroma pass stays unchanged. Subsequent color conversion and 8-bit rounding still affect the measured color values.

We also tested raising **Color** by 20 points, capped at 95, on the first nine pairs. This lowered flat color error by 22.13% but also reduced color edge response by 9.90%. Keeping the existing color strengths preserves more fine color separation.

## Measurement limits

- The [exposure match](../../tests/iso-check.js) uses the median log ratio from up to 3,072 local 8 × 8 camera-space brightness averages on the scene proxies. It skips near-black and clipped values. Changes greater than five stops and fewer than 64 usable averages stop the comparison.
- Each exposure contributes a regular 4 × 3 grid of native 320 × 320 sRGB crops. [Registration](../../tests/iso-check-align.js) compares the unfiltered pair using a difference of 5 × 5 and 17 × 17 means. It searches ±12 pixels, refines the peak in two dimensions and requires three interior peaks scoring at least 0.75. A crop needs a score of at least 0.55 and a shift within two pixels of the reliable median. Only the lower ISO reference is resampled, using Catmull–Rom interpolation.
- [Metrics](../../tests/iso-check-metrics.js) use the central 272 × 272 pixels with reference brightness between 12 and 242. Y is (R + 2G + B) / 4. The color channels are R − Y and B − Y. Local errors use differences from a 7 × 7 mean. Gradients compare opposite 3 × 3 averages two pixels from the center.
- The reference alone defines flat, textured and edge groups. Flat pixels have brightness and color gradient magnitudes below 2 and local residuals below 1.5. Textures use Y residual magnitudes from 2 to below 12 and a Y gradient below 8. Y and color edge thresholds are 12 and 6. Response compares projection onto reference texture or gradient with the projection from Detail off. It requires a positive baseline and at least 1,000 pixels.
- A low-ISO exposure may differ in light, focus and residual grain. Misregistration, interpolation and the display curve affect scores. Each pair measures one scene. The two chart pairs and two book pairs reuse their respective lower ISO references.
- In the [synthetic test](http://127.0.0.1:4173/tests/multiscale.html), forcing the adjustment on correlated block grain increased linear gray RMS error from 0.00398 to 0.00451. Adaptive alone measured 0.00574 and unfiltered input 0.00943. The adjusted filter retained 85.5% of clean strand contrast and 86.0% of fabric contrast. That fixture has no camera ISO, so its ordinary Auto path omits the adjustment.
