# High-ISO RAW portraits

Open the [portrait comparison](http://127.0.0.1:4173/tests/portrait.html) with the studio running, or choose **Settings → About → Compare skin texture**. Drop a camera RAW and click a cheek. Use the arrow keys to move one pixel, or Shift and an arrow to move ten. The file stays in this tab, outside the photo library. The URL remembers coordinates and exposure only.

[![Svelo portrait comparison with a daylight portrait from the studio samples](images/portrait-comparison.jpg)](http://127.0.0.1:4173/tests/portrait.html)

## What to look for

Each crop covers 80 × 80 native pixels. Set **View** to 100% for actual pixels or 200% and 300% to inspect the pattern. Use **EV** to make a shadow easier to see. Exposure stays the same across all crops.

1. Compare **Detail off** and **Protection off**. Look for colored specks and uneven patches on the face. The second crop uses Auto noise reduction with sharpening off.
2. Compare **Protect skin v6** with **Protect skin v7**. Look at fine, continuous lines such as eyelashes. In an even patch of skin, look for isolated bright and dark specks.
3. Compare **v7 + Skin color** with **Protect skin v7**. This last step samples the center of the crop using the studio's 5 × 5 picker. It applies the default Skin correction globally, with hue uniformity 45, chroma uniformity 24 and lightness uniformity zero. Pick a different area if the sample is neutral.

In the editor, start with **Detail → Adaptive → Auto**. If strands start merging, raise **Preserve detail** or lower **Luminance**. For color, open **Point Color → Skin**, sample a representative midtone and turn on **Show range**. Restrict the point to a mask if a wall or another person shares the same color. The RAW noise filter and the sampled color adjustment are independent. The mask limits the color adjustment.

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

**Next check.** Capture fixed-framing ISO sequences with a low-noise reference, including mixed light, deeper shadows, different complexions and warm backgrounds. The current color gate can respond to objects and miss strongly lit skin. A smaller chromatic distance to a chosen sample alone cannot establish a better portrait.
