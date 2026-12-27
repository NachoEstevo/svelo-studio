# High-ISO RAW portraits

Open the [portrait comparison](http://127.0.0.1:4173/tests/portrait.html) with the studio running, or choose **Settings → About → Compare skin texture**. Drop a camera RAW and click a cheek. Use the arrow keys to move one pixel, or Shift and an arrow to move ten. The file stays in this tab, outside the photo library. The URL remembers coordinates and exposure only.

[![Svelo portrait comparison with a daylight portrait from the studio samples](images/portrait-comparison.jpg)](http://127.0.0.1:4173/tests/portrait.html)

## What to look for

Each crop covers 80 × 80 native pixels. Set **View** to 100% for actual pixels or 200% and 300% to inspect the pattern. Use **EV** to make a shadow easier to see. Exposure stays the same across all crops.

1. Compare **Detail off** and **Protection off**. Look for colored specks and uneven patches on the face. The second crop uses Auto noise reduction with sharpening off.
2. Compare **Protect skin v6** with **Protect skin v7**. Look at fine, continuous lines such as eyelashes. In an even patch of skin, look for isolated bright and dark specks.
3. Compare **Recover texture** with v7 for the contribution from the sampled detail control alone.
4. Compare **v7 + Skin color** with **Protect skin v7**. This last step samples the center of the crop using the studio's 5 × 5 picker. It applies the default Skin correction globally, with hue uniformity 45, chroma uniformity 24 and lightness uniformity zero. Pick a different area if the sample is neutral.

In the editor, start with **Detail → Adaptive → Auto**. If strands start merging, raise **Preserve detail** or lower **Luminance**. For color, open **Point Color → Skin**, sample a representative midtone and turn on **Show range**. Restrict the point to a mask if a wall or another person shares the same color. The RAW noise filter and the sampled color adjustment are independent. The mask limits the color adjustment and optional **Recover texture**. The general **Protect skin** switch still applies to the entire image.

## Six camera files

Svelo developed the complete RAWs on an Apple M4 Pro. Each crop link below sets the location and EV. Choose the corresponding local file. Original photographs and derived crops are excluded from the repository. The cover uses the [bundled sample](../assets/photos/sources.md).

| Source and file | ISO | EV | Cheek | Detail check |
| --- | ---: | ---: | --- | --- |
| [Sony α7S III, daylight](https://www.photographyblog.com/reviews/sony_a7s_iii_review) · `sony_a7s_iii_04.arw` | 2500 | +1 | [1552,920](http://127.0.0.1:4173/tests/portrait.html?patch=1552,920&ev=1) | [Hair](http://127.0.0.1:4173/tests/portrait.html?patch=1490,475&ev=1) |
| [Sony α7S III, night](https://www.photographyblog.com/reviews/sony_a7s_iii_review) · `sony_a7s_iii_11.arw` | 12800 | +2 | [2410,1090](http://127.0.0.1:4173/tests/portrait.html?patch=2410,1090&ev=2) | [Beard](http://127.0.0.1:4173/tests/portrait.html?patch=2260,1290&ev=2) |
| [Fujifilm X-T4](https://www.photographyblog.com/reviews/fujifilm_x_t4_review) · `fujifilm_x_t4_40.raf` | 2500 | 0 | [1424,1192](http://127.0.0.1:4173/tests/portrait.html?patch=1424,1192&ev=0) | [Hair](http://127.0.0.1:4173/tests/portrait.html?patch=1464,472&ev=0) |
| [Nikon D810](https://discuss.pixls.us/t/singers-indoor-high-iso-how-to-remove-nasty-blue/20060) · `20191201_NIK1145.nef` | 6400 | 0 | [2275,2120](http://127.0.0.1:4173/tests/portrait.html?patch=2275,2120&ev=0) | [Eye](http://127.0.0.1:4173/tests/portrait.html?patch=2460,1840&ev=0) |
| [Fujifilm X-H1](https://discuss.pixls.us/t/stage-lighting-at-local-concert/39828) · `XH1F4774.RAF` | 2000 | 0 | [2040,995](http://127.0.0.1:4173/tests/portrait.html?patch=2040,995&ev=0) | [Eye](http://127.0.0.1:4173/tests/portrait.html?patch=2008,914&ev=0) |
| [Nikon Z 50](https://discuss.pixls.us/t/nizwa-musicians-noise-reduction/54192) · `TZ5_1506.NEF` | 6400 | +1 | [2548,2274](http://127.0.0.1:4173/tests/portrait.html?patch=2548,2274&ev=1) | [Beard](http://127.0.0.1:4173/tests/portrait.html?patch=1370,1840&ev=1) |

The first three files came from Tim Coleman's Photography Blog camera reviews, © Photo 360 Ltd. The three Play Raw contributors are Alessandro Amato del Monte, Michał (Leniwiec) and Tyler Smith, respectively. Their posts specify [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Measurements

Chrome 159 and WebKit 26 agreed at the precision shown. These are measurements of these particular regions. The files lack matched low-noise reference exposures. Grain, texture and real shading all affect the numbers. The Sony night crop includes part of the glasses. The X-H1 face occupies a small area under intense red stage light.

| Cheek | Flat Y, v6 → v7 | Change | Subtle gradient, v6 → v7 | Skin color distance change | Local L slope |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sony daylight | 1.516 → 1.437 | −5.20% | 3.244 → 3.261 | −31.75% | 98.87% |
| Sony night | 3.593 → 3.453 | −3.91% | 4.207 → 4.238 | −18.40% | 99.87% |
| X-T4 | 2.252 → 2.112 | −6.23% | 3.661 → 3.675 | −27.68% | 99.42% |
| D810 | 3.441 → 3.086 | −10.33% | 3.922 → 3.936 | −29.81% | 99.37% |
| X-H1 | 1.425 → 1.423 | −0.14% | 3.864 → 3.865 | −30.93% | 96.30% |
| Z 50 | 1.938 → 1.866 | −3.72% | 2.617 → 2.633 | −21.38% | 99.26% |

**Noise reduction.** The [measurement code](../tests/detail-crops.js) reads sRGB display levels and uses Y = (R + 2G + B) / 4. It computes a gradient from differences between 3 × 3 means two pixels either side of the center horizontally and vertically. Groups come from the unfiltered image and stay fixed. Flat Y measures RMS deviation from the 3 × 3 mean where the gradient is below 2. The subtle column averages gradients at sites originally between 2 and 8, excluding 8. Strong gradients at sites originally at least 12 changed by +0.04% to +1.12% across the six separate detail checks. The [synthetic comparison](high-iso.md#texture-checks) also checks texture against known clean patterns.

**Point Color.** The last two columns compare v7 before and after applying Skin. Color distance is the mean Euclidean distance to the Display P3 sample in the OKLab a,b plane. The slope regresses local OKLab lightness after the adjustment against the same measurement before it, with an intercept. Local lightness is the center minus the eight-neighbor mean. A slope near 100% indicates similar local contrast. It does not establish pore-level accuracy. RMS change in OKLab L across the six crops ranged from 0.000864 to 0.001049 on a 0–1 scale. On the X-H1, four pixels reached blue zero from levels 1–2 in the 8-bit display output.

**Responsiveness.** On the Sony night file, median redraw with Auto detail, sharpening and histogram at a 1280 × 800 native viewport was 3.9 ms in Chrome and 4 ms in WebKit for both filters. At Fit, Chrome went from 6.7 to 6.8 ms and WebKit stayed at 7 ms. Each mode used 10 warm-ups and 60 exposure changes, alternating order. These timings exclude decoding, initial shader compilation and presentation.

## Recover texture

On a color camera RAW, use **Detail → Adaptive → Auto**. Open **Point Color → Skin**, pick a midtone and turn on **Recover texture**. Check the effect at 100%. If the light turns the whole scene a similar color, add a spatial mask. Set all three uniformity sliders to zero to work on texture alone. Turning off the point or its mask also turns off recovery.

The filter examines the luminance removed by noise reduction. It retains the part supported by a local gradient and the difference between two neighborhood averages, bounded by the actual loss. It discounts isolated specks, deep shadows, channels close to clipping and areas already being sharpened. A small-signal estimate translates the residual into OKLab lightness. The Point Color matte and Amount apply it after the grade. Overlapping samples use the strongest weight. The unaltered base remains the reference for all samples.

On a [repeatable red-light chart](http://127.0.0.1:4173/tests/multiscale.html) the slope against the clean texture went from 92.17% to 96.18%. Flat-patch RMS error rose 0.12%. The same color on a second target responded until a spatial mask excluded it. The blue control stayed byte-identical.

### Six real exposures

The [landmarks and measurement function](../tests/portrait-range.js) use the files and EV above. Each row uses its own 5 × 5 P3 sample, native 80 × 80 crops and Auto with sharpening off. The first two changes isolate recovery with uniformity set to zero. The last column measures the fraction of pixels in a separate control patch that changed by at least one sRGB display level with default Skin color alone. These probes measure spill. They do not score face detection.

Each arrow compares the previous Auto to the [high ISO adjustment](iso-check/README.md). Pass `{signalDetail:false}` as the fifth argument of `measurePortrait` to reproduce the previous measurements. Both Chrome 159 and WebKit 26 reproduced all six previous reports exactly with that option. The Z 50 sample shifted from 73 to 72 in red. All other P3 sample values stayed the same.

| File | P3 sample | Flat Y change | Subtle gradient change | Control changed |
| --- | --- | ---: | ---: | ---: |
| Sony daylight | 130,104,97 | +0.02% → +0.02% | +0.08% → +0.13% | 0.5% → 0.5% |
| Sony night | 170,136,137 | +0.59% → +0.87% | +1.36% → +1.15% | 0.2% → 0.3% |
| X-T4 | 125,102,80 | +0.01% → 0.00% | +0.02% → +0.02% | 34.1% → 34.0% |
| D810 | 96,75,55 | +0.17% → +0.50% | +0.29% → +0.29% | 77.1% → 76.9% |
| X-H1 | 103,51,25 | +0.15% → +0.10% | +0.12% → +0.12% | 100% → 100% |
| Z 50 | 72,51,37 | +1.55% → +2.59% | +1.92% → +1.56% | 43.7% → 49.5% |

A radial mask centered on the cheek with a 140 px radius and 40% feather reduced the changed fraction to zero in every control, even with recovery enabled. A second musician in the Z 50 scene went from 77.5% changed to zero with current Auto. These results check the mask boundary. They cannot establish subject-detection accuracy.

On the X-H1 cheek and eye, the recovered signal peaked at just one display level. The strong eye gradient changed by +0.09%. Extreme red light leaves little channel headroom. The Z 50 was the most sensitive case, with a +2.68% change in strong cheek gradients compared with +3.53% previously. None of the six cheek patches acquired new 8-bit clipped pixels from recovery alone. The Zoom comparison, point reset, undo and redo were exercised in Chrome 159 and WebKit 26. The measured variation and missing clean skin references warrant keeping this adjustment optional.
