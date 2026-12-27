# Reconstructing saturated RAW channels

Use the RAW highlight guide and reduce exposure first. Amber regions can retain measured detail above display white. Red marks likely camera clipping. At 100% zoom, increase channel reconstruction gently while checking bright edges and reflections. Keep an eye on colored lighting. If colors bleed at an edge, back off the amount. Highlight color blend is a separate control for remaining color casts.

Reconstruction is optional and starts at zero. A camera file with usable channel limits is required. The guide and meter continue to describe the measured input, so a red warning can remain after a successful correction. Before, masks based on the original image and the source file keep the measured values.

## Estimation

The [shader](../render/reconstruct.js) reads [linear camera samples](scene-input.md) after demosaicing. Each plane has its own estimated saturation level, including the scale LibRaw applied for the recorded white balance. Dividing by those levels makes the test independent of the photographer’s chosen white balance, profile and exposure. The correction reaches the camera matrix before conversion to the working space.

1. A channel above 99.7% of its estimated limit is a candidate. Its weight reaches one at 99.9%. Dark, noisy channels and channels close to clipping have less influence as guides. A completely saturated center has no guide and receives no correction.
2. For a candidate, the renderer checks eight directions at four distances, up to 8–24 pixels along each axis depending on the image size. It fits a brightness ratio between the surviving channels and each neighboring sample by least squares. The center supplies the fine detail. A neighbor only contributes a color relationship.
3. Highly dissimilar color directions, extreme brightness jumps and saturated donor channels lose weight. Variance between estimates and weak support reduce confidence. Two clipped channels leave only one useful guide, making edges between different colors particularly ambiguous.
4. Renderer 13 also includes predictions down to 70% of saturation when assessing disagreement. Their correction stays zero below the measured value. Nearby donors can contribute up to 99.7% of saturation. If the eight immediate neighbors show a shallow transition into clipping and the remaining signal is weak, the renderer attenuates the estimate by up to 70%. This reduces bright fringes on hair and colored lights without extra texture reads. Earlier projects keep the previous thresholds.
5. The slider scales the estimated extra signal. The correction cannot lower a measurement or add more than one camera saturation level per channel. The later highlight blend and tone controls can still change all three output components.

The operation skips the neighborhood search for ordinary pixels. The [native zoom window](../render/window.js) and [export tiles](../render/export.js) include margins for the entire sampling footprint. Repair spots sample their own neighborhood. Lens color shifts apply to donor planes as well.

## Limits and checks

Lost detail cannot be verified from a clipped channel. A broad clipped region without a usable neighbor stays unchanged. Demosaicing and resizing can average away isolated clipped samples. Fit and reduced exports work on resampled linear buffers, so use native zoom to judge a full-resolution export.

Run `npm start` and open [the reconstruction checks](http://127.0.0.1:4173/tests/reconstruct.html). Tests cover gradients through clipping, one or two lost channels, conflicting neighbors, fully saturated centers, profile ordering, repair spots, native zoom and both 8-bit and 16-bit export seams.

A local check on an Apple M4 Pro alternated 24 draws per setting after warm-up. Each draw included a synchronous one-pixel readback. The [three reference files](scene-input.md#reproduction-and-observations) used their 2560 px fit buffers, −2 EV, default highlight blend and sRGB display. In both browsers every change larger than one 8-bit code occurred at a pixel with a channel above 99.6% of its estimated limit. These timings describe scenes with relatively few clipped pixels. A large area of partial clipping costs more.

| Camera | Pixels changed at 100% | Chrome 159, off / full | WebKit 26, off / full |
| --- | ---: | ---: | ---: |
| Canon EOS 5D Mark III | 150 | 0.9 / 1.0 ms | 1 / 1 ms |
| Sony ILCE-7M3 | 13,840 | 1.4 / 1.6 ms | 1 / 1 ms |
| Nikon D750 | 2,216 | 0.9 / 1.0 ms | 1 / 1 ms |

Values are the upper median at each browser’s timer precision. The pixel counts describe where the filter acted.

## Reference exposures

The [recovery measurements](recovery-check/README.md) compare five adjacent pairs from a six-frame Canon bracket with 28 other native crops from 22 RAW photographs under controlled simulated clipping. At full strength, mean absolute channel error fell 3.04% on the physical pairs, 21.31% on the main simulations and 17.25% on eight additional photographs. Errors increased at some moving cloud boundaries. Broad plateaus remained unrecoverable.

Open the [interactive comparison](http://127.0.0.1:4173/tests/recovery-check.html) to isolate one or two clipped channels and inspect boundaries separately. On red stage light or blue LEDs, check both 50% and 100% at native scale. Lower the amount if a bright outline appears.
