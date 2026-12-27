# High ISO in Svelo

Open a scene-linear RAW, choose **Detail → Adaptive → Auto** and inspect at **100%**. Auto waits for full development. It sets the controls in one undo step. New imports start with noise reduction and sharpening at zero.

![Svelo developing a Fujifilm X-T10 RAF at ISO 4000, with Multiscale and Protect skin active](images/high-iso.jpg)

- **Luminance** softens brightness grain. **Color** suppresses colored specks.
- Increase **Multiscale** if larger patches remain in a sky or a shadow. It follows the two noise amounts. With both at zero it has no effect. At zero Multiscale uses the original fine filter.
- Check **Protect skin** with Luminance active to keep more fine contrast in warm skin tones. [Compare your portrait or inspect six real RAW tests](portrait-raw.md). It can leave more grain. The filter uses local color and texture, so it also responds to some warm objects and can miss skin under strongly colored light. Monochrome camera files omit this option.
- Adjust **Preserve detail** while checking hair, eyelashes and textured fabric. For sharpening, use [Mask](raw-detail.md) to see where the edge filter works.

## Compare local RAW files

Open a crop link below with the studio running, choose the corresponding file and click **Measure**. Files stay in your browser. Each page shows the same 192 × 192 native patch with detail off, Auto with Multiscale and Protect skin off, and full Auto. The URL takes the top-left pixel as `?patch=x,y`. Use **Scene linear · full**.

| CC0 sample from raw.pixls.us | Smooth patch | Detail patch | Brightness change | Color change |
| --- | --- | --- | ---: | ---: |
| [Fujifilm X-T10, ISO 4000](https://raw.pixls.us/getfile.php/1192/nice/Fujifilm%20-%20X-T10%20-%2014bit%2014bit%20uncompressed%20%283%3A2%29.RAF) | [Wall](http://127.0.0.1:4173/tests/raw-performance.html?patch=1168,84) | [Stained glass](http://127.0.0.1:4173/tests/raw-performance.html?patch=2144,788) | −37.7% | −42.7% |
| [Fujifilm X70, ISO 6400](https://raw.pixls.us/getfile.php/1301/nice/Fujifilm%20-%20X70%20-%2014bit%2014bit%20uncompressed%20%283%3A2%29.RAF) | [Night sky](http://127.0.0.1:4173/tests/raw-performance.html?patch=4480,320) | [Clock](http://127.0.0.1:4173/tests/raw-performance.html?patch=3500,586) | −47.4% | −42.9% |
| [Sony α7C, ISO 2000](https://raw.pixls.us/getfile.php/4144/nice/Sony%20-%20ILCE-7C%20-%2014bit%2014bit%20compressed%20%283%3A2%29.ARW) | [Defocused foliage](http://127.0.0.1:4173/tests/raw-performance.html?patch=1104,1296) | [Leaf veins](http://127.0.0.1:4173/tests/raw-performance.html?patch=3250,1780) | −27.3% | −26.8% |

Changes compare Auto to detail off in each smooth patch. The [measurement](../tests/detail-crops.js) subtracts a local mean in each 16 × 16 block and reports RMS variation in 8-bit sRGB display levels. It uses `Y = (R + 2G + B) / 4` and chroma differences `R − Y` and `B − Y`. Real scene structure contributes to these numbers. The files have no matched noise-free exposure.

On an M4 Pro with these three photos, median Auto redraws including histogram took 6.8–7.1 ms in Chrome 159 and 7 ms in WebKit 26 at Fit. At native zoom around a 1280 × 800 viewport, the corresponding times were 3.7–4.1 ms and 4 ms. Each setting used 10 warm-ups and 60 exposure changes. These timings exclude initial decoding and browser presentation.

## How the filter works

[Blood](../engine/src/noise.blood) reads up to 1,024 fine patches and 256 larger 24 × 24 patches. It checks for clipping before averaging 3 × 3 groups, rejects directional edges and regular patterns, and estimates coarse and fine noise independently. [Auto](../lib/raw-detail.js) uses both measurements and their coverage. ISO above 800 can increase the reduction when the fine reading supports it. This is a heuristic, with its ISO contribution capped at 6400.

The [GPU filter](../render/raw-detail.js) uses the result of a fine 5 × 5 neighborhood to guide a second set of 24 bilinear taps across 13 × 13 sites. Local variance and gradient strength relative to the noise estimate limit smoothing across strands and weave. Skin protection adjusts only the brightness correction. In version 7 a weighted 3 × 3 average reuses the inner neighbors of the 5 × 5 patch. A pixel far from that average relative to the wider variance receives less protection. This reduces the chance of retaining an isolated speck while preserving coherent detail. Earlier [project edits](project.md) retain the original weighting. The same shader runs on preview, native zoom and tiled export. Each export tile includes a margin for the widest active filter.

## Texture checks

The [reference test](http://127.0.0.1:4173/tests/multiscale.html) uses deterministic noise over known clean patterns. With Luminance 76, Color 82, Preserve detail 50, Multiscale 85, Protect skin on and sharpening off, brightness error fell 30.7% and color error 46.3% compared with the previous Adaptive filter at the same fine amounts. Projecting the result onto the clean reference measures retained contrast without counting random grain as detail.

| Pattern | Fine filter alone | Multiscale with protection |
| --- | ---: | ---: |
| Narrow strands | 75.0% | 87.5% |
| Crossed fabric | 61.5% | 84.2% |
| Three skin-tone patterns | 49.5–51.0% | 79.5–83.2% |

On a constant warm patch with isolated bright and dark specks, v7 lowered RMS brightness error by 51.6% from v6. On the three texture patterns, retained contrast changed from 78.6–82.0% to 79.5–83.2%. These results describe controlled synthetic inputs.

A separate check used the [bundled portrait](../assets/photos/sources.md) decoded to linear RGB with four simulated noise fields. With Multiscale active in Chrome, the cheek retained 86.6% of fine contrast with protection off, 94.4% with v6 and 95.6% with v7. The forehead retained 72.8%, 89.7% and 89.1%, respectively. Compared with v6, v7 increased brightness error by 1.2% on the cheek and 1.6% on the forehead. A stronger response to coherent detail can also preserve correlated noise. [Real portrait tests](portrait-raw.md) measure local variation and contrast separately.
