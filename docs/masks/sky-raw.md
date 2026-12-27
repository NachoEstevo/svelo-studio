# Sky selection under strong RAW clipping

The sky between two hills can disappear into an overexposed sunset. A tree crown can become part of the selection when the sky around it clips. The studio now prepares a separate, temporary rendering for the sky models on some RAW files. Changing this rendering never moves the exposure slider. Existing masks reopen exactly as saved.

## How to inspect a photo

1. Start Svelo and open the [RAW comparison](http://127.0.0.1:4173/tests/sky-raw.html). Choose supported local camera files. The test develops them one at a time and leaves the library untouched.
2. Compare the neutral view, the original detector and the new guide. White indicates selected sky. A percentage counts pixels with at least 128 out of 255 coverage. The downloaded JSON also records changes that stay below that threshold.
3. For the named probes, use the [published originals](../recovery-check/README.md#sources-and-licenses) and their exact filenames. The page verifies their hashes against the [input list](../recovery-check/inputs.js). It also recognizes [16 snow and foliage photographs](sky-raw-samples.md) with samples of clear sky, birds, snow and tree branches. An unrelated file gets a whole-frame count only.

## Camera results

Chrome 159 and WebKit 26 on an M4 Pro completed the 28 reference files. Three photos triggered a separate rendering. On the remaining 25 the masks matched at every 8-bit value, including empty detections. The results below measure specific regions rather than whole-image accuracy.

| File and region | Chrome, neutral → guide | WebKit, neutral → guide |
| --- | ---: | ---: |
| Fujifilm X-E3 DSCF3861 · sky between hills | 24.90% → 100.00% | 26.70% → 99.70% |
| Same sunset · all sampled sky | 98.28% → 99.88% | 98.32% → 99.87% |
| Canon EOS 5D Mark II IMG_7221 · tree crown selected by mistake | 95.90% → 0.69% | 77.49% → 0.22% |
| Same Canon frame · bright sky | 99.46% → 98.10% | 99.40% → 98.28% |

The valley probe covers 15,266 pixels. Neither method selected a pixel in the sampled ridge or water at the threshold. Some faint coverage along the ridge changed. The Canon crown probe contains 10,532 green pixels in the same region of the neutral image for both passes. Protecting those leaves cost a little coverage in bright sky. The third file, IMG_7220, has no labeled regions. The [test code](../../tests/sky-raw.js) defines the skylines, exclusion margins and pixel tests.

## Selection time

Before silhouette protection, median milliseconds over five alternating measurements per method after warm-up, starting with a fully developed RAW proxy and ending with a PNG mask. This excludes opening the file, adding a replacement sky and saving the edit.

| Photo | Guide | Chrome | WebKit |
| --- | --- | ---: | ---: |
| DSCF3861 | +0.92 EV | 821 → 826 | 988 → 978 |
| IMG_7221 | −1.50 EV | 827 → 890 | 977 → 1,075 |
| IMG_7223 | Neutral | 845 → 844 | 981 → 986 |

The [guide](../../lib/selection-source.js) reads the Blood scene meter only for a camera sky with known channel limits. It needs at least 1% clipped samples, a suggested change of half a stop or more and enough measured headroom above reference white for the change. It caps the shift at 1.5 stops and applies contrast and highlight reconstruction only to the analysis image. For a negative shift, the landscape model also receives an independent, neutral rendering. Both passes follow the same 1,536-pixel path as ordinary selections. This second rendering accounts for most of the extra time in the Canon example.

## How far the result generalizes

We also ran 960 simulated camera inputs in Chrome on 320 held-out [COCO photographs](README.md), including 260 sky images and 60 negative controls. We linearized the JPEG samples, applied −1, +0.5, +1.5 or +2.25 EV in rotation within each group, inverted a camera transform, clipped each channel at its sensor limit and quantized to 16 bits. Each image used the X-E3 and 5D II transforms and one of four others from Olympus, Nikon, Sony or Panasonic. The three variants share an exposure. This tests color transforms and clipping. It cannot reproduce sensor noise, optics or a mosaic.

The guide activated in 214 of 960 cases. Mean sky intersection over union was essentially flat at 84.54% → 84.50%. The 95% paired bootstrap interval for the change spans −0.325 to +0.225 percentage points across 10,000 resamples by photo. Boundary accuracy rose from 67.12% to 67.46%. The share of the selection that was incorrect fell from 7.82% to 7.55%, while recall fell from 93.96% to 93.45%. Empty sky results rose from 17 to 18 of 780. Accepted negative controls fell from 33 to 32 of 180.

There is no demonstrated overall gain in overlap. Look closely at snow, bright signs, narrow gaps and small subjects. Overlap fell from 76.74% to 75.84% on snow and from 65.58% to 60.49% on the small subset of 17 brightened simulations. The tree and water groups gained 0.36 and 0.24 percentage points. Always check an important edge with **O** or **Shift O** before a strong replacement.
