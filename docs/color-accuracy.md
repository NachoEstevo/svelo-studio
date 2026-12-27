# Exposure accuracy and neutral colors

**The adaptive image LUT reduced the largest channel error from 18 to 1 code value out of 255.** Over 501 exposure settings from 0 to +5 EV, the mean absolute error fell from 0.174846 to 0.009528. This test used every 8-bit gray and measured the effect of exposure alone.

## What changed

The first interval in a uniformly spaced 33³ table spans nearly eight input codes. A strong exposure boost can make even the difference between 2 and 3 important. At +4 EV the uniform table missed by up to 11 codes. Its largest color error was ΔE00 8.444 at input RGB (0, 4, 8). Storing that grid in float32 left the peak error unchanged.

[Blood](../engine/src/grid.blood) now places samples near black and at the input value that reaches white after a positive exposure boost. It preserves room above that value for later adjustments. The [shader](../render/shaders.js) uses the same coordinates for preview and image export. Nonpositive exposure retains the uniform grid. **Portable 33³ .cube files remain uniform**, so strong positive exposure can look different near black when a look is saved and reapplied.

## Exhaustive RGB test

The [audit](../tests/color-accuracy.mjs) evaluated all 16,777,216 RGB inputs at each of six exposures. “Clipped” means at least one reference channel exceeded 1 in linear light before clamping. An input of 255 at 0 EV is in range. Clipped colors can still show error in their other channels.

| EV | Reference group | RGB inputs | Mean absolute channel error | Peak channel error | Mean ΔE00 | Peak ΔE00 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| −2 | In range | 16,777,216 | 0 | 0 | 0 | 0 |
| −1 | In range | 16,777,216 | 0 | 0 | 0 | 0 |
| 0 | In range | 16,777,216 | 0 | 0 | 0 | 0 |
| +1 | In range | 6,644,672 | 0.031915 | 1 | 0.027601 | 0.97913 |
| +1 | Clipped | 10,132,544 | 0.017878 | 1 | 0.010355 | 0.39632 |
| +2 | In range | 2,571,353 | 0.014599 | 1 | 0.012771 | 0.93803 |
| +2 | Clipped | 14,205,863 | 0.006584 | 1 | 0.004491 | 0.77306 |
| +4 | In range | 357,911 | 0 | 0 | 0 | 0 |
| +4 | Clipped | 16,419,305 | 0 | 0 | 0 | 0 |

The three channels have identical error distributions under this symmetric exposure-only test. All zero values above mean exact agreement **after** 8-bit rounding in the CPU model. The +4 EV result depends on the alignment of samples and rounding. The broader 501-step sweep remains the regression check.

## Neutral ramps and GPU checks

Before the fix, a mixed eight-band HSL test changed 167 of 256 grays by at most one code. Protecting only the gray vertices left six colored corners contributing to interpolation between adjacent grays. The mixer now protects the entire cell and fades the protection over two grid steps when earlier edits preserve neutral gray. White balance and per-channel curves can still introduce an intentional cast.

The CPU model preserved all 256 grays under identity, the mixed HSL fixture, extreme RGB calibration and an imported red/blue permutation cube. A creative LUT that intentionally tints gray should retain its tint.

A separate WebGL readback on this Mac using WebKit 26.0 and Chromium 159 kept all channels within one code of the reference at −2, −1, 0, +1, +2, +4 and +5 EV. Both preserved the identity and HSL ramps exactly. At +4 EV both differed by one code on four grays. Driver interpolation and rounding can differ from ideal arithmetic.

## Reference and reproduction

The independent reference decodes sRGB, multiplies by 2 raised to EV, clips, encodes and rounds once to 8 bits. Both results use XYZ and CIELAB with a shared D65 reference white. See the [sRGB transfer function](https://www.w3.org/Graphics/Color/srgb) and [W3C conversion matrices](https://www.w3.org/TR/css-color-4/#color-conversion-code).

The audit computes [Luo, Cui and Rigg's CIEDE2000](https://doi.org/10.1002/col.1049) with all three parametric factors set to one. All 34 [Sharma, Wu and Dalal reference pairs](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/) passed in both directions within 0.00005. The offline test includes three spot checks.

The CPU model rounds lattice samples to binary16, then uses double-precision trilinear interpolation and 8-bit rounding. It verifies channel independence at every vertex before using separability to enumerate the RGB cube. Neutral tests evaluate all eight surrounding samples directly. Run with Node.js 26 from the project root.

```sh
node tests/color-accuracy.mjs
node tests/color-accuracy.mjs --uniform
node tests/color-accuracy.mjs --float32
```

To verify the complete published dataset separately, pipe its text into the test.

```sh
curl -fsSL https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt | node tests/color-accuracy.mjs --vectors
```

## Next accuracy checks

1. Compare mixed edits against a high-precision evaluator, especially white balance with strong exposure, highlight recovery, and hue shifts. The shared grid aligns to the global exposure threshold. Channel-specific gains can move actual clipping elsewhere.
2. Measure interpolation across adjacent exposure values with strong curves and abrupt imported LUT transitions. The allocation of grid intervals changes in discrete steps.
3. Extend readback tests to other GPUs and higher bit depths. This study addresses numerical rendering of browser-decoded sRGB. It does not measure capture accuracy, ICC conversion, display calibration or RAW development.
