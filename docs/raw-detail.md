# Noise reduction and sharpening

Open **Detail → Adaptive** on a scene-linear RAW. Click **Auto**, then **100%**. Find a smooth shadow and an area with fine texture. The Fit preview averages many pixels together, which can hide both noise and over-smoothing.

![Fujifilm X-T4 RAF with Auto detail, P3 preview and the Adaptive controls](images/raw-detail.jpg)

## Adjust by eye

1. Increase **Color** until colored specks fade in the shadow. Check a fine color boundary as you work. Monochrome camera files omit this control.
2. Increase **Luminance** to soften brightness grain. Raise **Preserve detail** if pores, fabric or foliage start to smear.
3. Use **Multiscale** for larger patches of color or brightness noise. Toggle **Protect skin** while looking at cheek texture. The [high ISO guide](high-iso.md) covers trade-offs and measured examples.
4. Set **Amount** above zero. Use a small **Radius** for fine texture and watch for halos as you increase it.
5. Turn on **Mask**. Increase **Edge masking** until smooth areas go dark and the edges you want to sharpen remain bright. Turn it off to judge the result. The overlay leaves the histogram, inspector and export in color.

On a noisy color RAW above ISO 800, **Auto** can smooth flat areas and retain directional texture separately. It uses the existing luminance and multiscale controls. Older edits keep their original response. See the [matched ISO comparisons](iso-check/README.md) for results on 16 pairs and a way to check your own files.

![Sharpening mask at 100 percent on the same RAF. The edges of the patches are bright and their surfaces are mostly black.](images/raw-detail-mask.jpg)

New RAWs start in Adaptive with both noise amounts and sharpening at zero. The image bypasses filtering until you apply an adjustment. Edits from before version 5 keep Classic. Version 5 edits retain their original filtering. Reset restores the original mode. See [project compatibility](project.md#recovery-and-compatibility) for presets and history.

**Auto** in Detail waits for full-quality [RAF development](fuji.md), sets the sliders once and leaves them editable. If you change detail settings while it waits, your changes take precedence. The Auto button at the top of Edit sets exposure separately.

## AI denoise

Open **Detail → Adaptive**, click **Auto** or raise **Luminance**, then switch on **AI denoise**. At **100%**, compare quiet areas and textured edges. The model can soften fine weave. Raise **Preserve detail** for less smoothing. At 100, the model is bypassed. **Color** still controls chroma separately. The switch starts off and Auto leaves it as you set it.

The model runs locally on scene-linear RAW data before profile conversion. It reuses the 25 samples of Adaptive and the Blood noise estimate. A four-input neural network with eight hidden ReLU units estimates a fraction of the difference between the center pixel and the neighborhood mean. The shader limits the additional smoothing to the remaining difference after Adaptive, with less influence near coherent transitions and protected skin. The clipping guard still applies. Inference adds no texture reads and uses the weights bundled with the editor.

### Training and checks

Run `python3 docs/train-raw-noise.py` from the repository root to regenerate [the shader weights](../render/raw-noise-network.js). Training used Python 3.12 and NumPy 2.6 on CPU, with 768,000 synthetic 5 × 5 patches of flat tones, ramps, edges, strands and periodic textures plus white and spatially correlated noise. The 49 parameters minimize squared error at the clean center. The inputs measure variance relative to noise, directional energy, the inner ring’s share of total energy and the center’s deviation from the local mean. No photos are used for training.

On 16,384 separately seeded synthetic patches the network alone gave RMS error of 0.749 noise standard deviations, compared with 1.006 for the noisy center and 0.956 for the best constant smoothing fraction on that set. The final shader also scales the correction by luminance amount and detail preservation. Chrome and WebKit passed [the GPU checks](http://127.0.0.1:4173/tests/multiscale.html), including PNG8 and PNG16 tile boundaries and native zoom. On those patches AI denoise reduced flat brightness RMS error by 3.7% versus the high ISO filter while retaining 98.2% of strand contrast and 97.7% of fabric and first skin patch contrast.

### Matched exposures

Use [the ISO comparison](http://127.0.0.1:4173/tests/iso-check.html) with the [source pairs and registration method](iso-check/README.md#independent-scenes). Compare **Auto** and **Auto + AI denoise** with sharpening enabled. The table shows local RMS error in display levels and response to reference texture relative to Detail off. Lower error indicates a closer match to the lower-ISO exposure. Reduced response can indicate lost contrast.

| Camera | Aligned crops | Flat brightness error | Texture error | Texture response |
| --- | ---: | ---: | ---: | ---: |
| Canon EOS 7D | 11 | 3.403 → 3.127 | 4.098 → 3.785 | 73.1% → 71.0% |
| Nikon Z 6 | 7 | 3.028 → 2.897 | 3.458 → 3.361 | 79.3% → 78.5% |
| Fujifilm X-T1 | 11 | 2.231 → 2.081 | 3.373 → 3.333 | 81.3% → 80.5% |
| Canon EOS 500D | 10 | 3.659 → 3.588 | 3.936 → 3.861 | 84.9% → 83.7% |
| Canon EOS 6D | 9 | 2.306 → 2.088 | 3.575 → 3.299 | 77.6% → 76.7% |
| Panasonic DMC-GH1 | 7 | 2.880 → 2.618 | 3.560 → 3.318 | 77.3% → 75.7% |
| Sony ILCE-7C | 12 | 1.844 → 1.753 | 2.725 → 2.653 | 83.5% → 82.7% |

The first three scenes informed the shader’s noise scaling and edge protection. Across the remaining four, equally weighted relative changes averaged −6.36% flat brightness error, −4.77% texture error, −1.43% texture response and −0.27% edge response. These seven comparisons ran in Chrome 159. WebKit also reproduced the X-T1 result. Lower-ISO exposures still contain noise and registration is imperfect.

On an X-T10 ISO 4000 RAF (raw.pixls.us sample 1192), Chrome 159 median / 95th percentile draw times with histogram readback went from 10.5 / 12.1 to 11.1 / 12.8 ms at Fit and from 5.3 / 6.4 to 5.3 / 6.8 ms at native zoom. The run alternated both settings over 40 exposure changes each after 10 warm-ups, with a 2560 px proxy and a 1280 × 800 native viewport. Timing varies with hardware and concurrent workloads.

## How it works

- [Blood](../engine/src/noise.blood) measures up to 1,024 native 8 × 8 patches from white-balanced, demosaiced camera RGB. It rejects clipping, strong directional texture and isolated outliers. Two-pixel second differences suppress smooth gradients. The estimator uses a lower-middle percentile of measurable patch variance in each band.
- [Auto](../lib/raw-detail.js) uses the number of usable patches to weight the estimate against a conservative fallback. The reading is cached per camera buffer and renewed after refinement. It measures this image. It cannot identify the sensor's physical noise curve from a single exposure.
- The [GPU](../render/raw-detail.js) filters brightness `Y = (R + 2G + B) / 4` and color differences `R − Y` and `B − Y` with separate weights in a 5 × 5 neighborhood before profile conversion. Filtering fades near camera clipping to preserve evidence for channel reconstruction.
- On recognized X-Trans files, the sharpener checks that gradients agree at two radii. This reduces sharpening of alternating speckles. The mask displays the edge weight and clipping protection. It does not measure the final change in contrast.

## Camera checks

On an Apple M4 Pro, Chrome 159 and WebKit 26 produced the following Auto settings. The two photographs have different subjects and cameras. They are workflow checks, so drawing an ISO response curve from them would be misleading.

| RAW from raw.pixls.us | Luminance | Color | Preserve detail | Amount | Radius | Edge masking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [X-T4, ISO 160, sample 3914](fuji.md#browser-measurements) | 13 | 14 | 62 | 41 | 1.2 | 33 |
| [X-H1, ISO 800, sample 2538](https://raw.pixls.us/getfile.php/2538/nice/Fujifilm%20-%20X-H1%20-%2014bit%2014bit%20uncompressed%20%283%3A2%29.RAF) | 26 | 25 | 59 | 38 | 1.2 | 42 |

The screenshots show the X-T4 with a locally loaded Adobe Standard profile and HueSatMap. Auto returned the same values during refinement and after completion. In each browser, a 2048-pixel Display P3 PNG16 exported while viewing Mask matched the file exported after reopening the project with the overlay off, byte for byte.

### Editing speed

Choose **Scene linear · full** on the [RAW performance page](http://127.0.0.1:4173/tests/raw-performance.html) with the X-T4 file. These are median / 95th percentile milliseconds across 60 exposure changes after 10 warm-ups, including histogram readback. Both rows use the same light, color, texture and clarity edits. The Classic run uses sharpening at 20. Adaptive uses the Auto settings above with Multiscale and Protect skin off.

| Detail | Chrome Fit | WebKit Fit | Chrome 100% | WebKit 100% |
| --- | ---: | ---: | ---: | ---: |
| Classic | 3.7 / 4.5 | 4 / 5 | 2.3 / 2.5 | 2 / 3 |
| Adaptive | 6.2 / 7.4 | 7 / 8 | 3.8 / 4.4 | 4 / 5 |

Fit draws 2560 × 1709. Native zoom renders a window around a 1280 × 800 viewport. These measurements exclude decoding, input handling and browser presentation. Direct full decoding in this run took 2.29 s in Chrome and 2.47 s in WebKit. See the [serial comparison](fuji.md#browser-measurements) for repeated measurements.

### Controlled checks

Open the [GPU tests](http://127.0.0.1:4173/tests/raw-detail.html) for seeded synthetic patches. They measure the rendered 8-bit sRGB samples after inverting the display transfer. Results matched across both browsers.

| Test | Observed result |
| --- | --- |
| Auto on mixed noise and a soft slanted edge | Brightness RMS noise fell 48.8% and color RMS noise fell 63.9%. The edge retained at least 95% of its gradient. |
| Separate noise controls at 90 | Brightness RMS noise fell 65.8% on gray and color RMS noise fell 67.2% on the color patch. The equal-brightness red/blue edge retained 100% of its contrast. |
| Luminance 90, Preserve detail 100 | The fine stripe pattern retained 90.1% of its contrast. |
| X-Trans Amount 85, Radius 1.5 | The slanted-edge gradient rose 54.7%. Alternating-pixel contrast was 5.1% lower than with generic RAW sharpening. |

The [synthetic timing run](http://127.0.0.1:4173/tests/raw-detail.html?bench=1) rotates three modes over 42 measured draws each at 2560 × 1707. With one pixel readback, the Chrome / WebKit medians were 1.10 / 1.00 ms with filtering off, 2.30 / 2.00 ms for Classic and 4.20 / 4.00 ms for X-Trans Adaptive. These patch measurements cannot predict the result on every photograph.
