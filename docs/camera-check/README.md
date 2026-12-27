# Camera color on real RAW charts

**HueSatMap reduced median CIEDE2000 error in all nine mapped photo/profile pairs.** It improved 14–21 of 23 scored patches per pair. The two captures with measured chart reflectances went from **5.58 to 2.42** under tungsten and **4.35 to 1.21** under simulated daylight. On the latter the largest remaining error was the dark-skin patch at 4.13.

Run `npm start` and [compare the 116 renders](http://127.0.0.1:4173/tests/camera-check.html). The page reads [saved measurements](measurements.js) locally. Select a source and two variants to see patch errors, neutral drift and the direction of change. The last source is a numerical mix. All other sources are photographs.

## Calibration

The four error columns give median ΔE00 to the target. White balance, exposure and both matrices stay fixed **within a row**. The warm and cool columns force just one of the profile's two maps. Weight is the contribution of the cooler table in normal operation. K is the white point estimated from the chart. A, D55 and D65 identify the source's nominal lighting.

| Photograph | DCP | K | Weight | Matrix | Warm | Cool | Normal map | Patches improved |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Canon 5D II · A | RT | 2,991 | 10.52% | 5.58 | 2.43 | 4.33 | **2.42** | 20 |
| Canon 5D II · D55 | RT | 4,933 | 98.11% | 4.35 | 4.50 | 1.21 | **1.21** | 21 |
| Sony α7 II · A | RT | 2,654 | 0% | 6.31 | 2.31 | 4.13 | **2.31** | 19 |
| Sony α7 II · A | Adobe | 2,654 | 0% | 10.68 | 2.16 | 3.63 | **2.16** | 19 |
| Sony α7 II · D65 | RT | 4,762 | 71.36% | 6.04 | 2.87 | 2.49 | **2.37** | 17 |
| Sony α7 II · D65 | Adobe | 4,762 | 71.36% | 9.92 | 2.73 | 2.32 | **1.81** | 19 |
| Pentax K-3 II | Adobe | 5,565 | 86.79% | 9.93 | 3.03 | 1.47 | **1.39** | 18 |
| Olympus E-M1 II | RT | 2,885 | 1.79% | 6.18 | 4.00 | 4.59 | **4.04** | 14 |
| Olympus E-M1 II | Adobe | 2,885 | 1.79% | 8.47 | 4.23 | 5.25 | **4.23** | 16 |

The intermediate Sony white benefits from interpolation with both DCPs. The Olympus RT warm endpoint edges out interpolation by 0.04, below the observed sampling sensitivity. Repeating with 21 × 21 and 61 × 61 samples instead of 41 × 41 moved mapped medians by at most 0.23, or 0.09 on the measured Canon pair. These are sensitivity checks on the same frames.

**Simulated intermediate white.** Take the two flat-corrected 5D II patch sets, undo the stored channel gains, scale each so neutral 5 green equals its reference Y, average the sensor vectors and allow one stop of common headroom. Compute the matching reference with equal photopic contributions from A and D55 before chromatic adaptation. Svelo resolves 3,720 K, tint −5.4, 54.12% cool. The matrix scores 4.46, warm 3.52, cool 2.45 and interpolated **1.62**. This is a numerical interpolation check. Physical verification at a metered intermediate white and both exact DCP endpoints remains open.

## Independent development

Apple [CIRAWFilter](https://developer.apple.com/documentation/coreimage/cirawfilter) reads the original files separately from Svelo's LibRaw path. The [Swift check](../../tests/camera-check-core.swift) requests full-resolution extended linear Display P3 floats, sets [neutral location](https://developer.apple.com/documentation/coreimage/cirawfilter/neutrallocation) to the same gray center, zeros exposure, baseline, shadow and boost, and disables supported local tone mapping, sharpening, lens correction, gamut mapping, recovery and denoising. Apple derives its own white balance and flat-field values. Both paths normalize exposure to the same gray Y.

Use the public RT map where available, then Adobe's map, then Svelo's built-in matrix. This keeps the comparison rule independent of the score. Median, 95th percentile and maximum are ΔE00 against the target. Gap is median pairwise ΔE00 between corresponding renders. Gray drift is the largest a*b* distance to target among the five scored grays.

| Photograph | Svelo | Median | P95 | Max | Worst patch | Gray drift | Apple median | Apple P95 | Gap | Clipped patches |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Canon 5D II · A | RT | 2.42 | 3.74 | 4.04 | Bluish green | 0.59 | 2.46 | 4.98 | 2.38 | 0 |
| Canon 5D II · D55 | RT | 1.21 | 2.62 | 4.13 | Dark skin | 1.65 | 1.83 | 3.71 | 1.60 | 0 |
| Sony α7 II · A | RT | 2.31 | 4.86 | 5.68 | Purple | 2.04 | 2.68 | 6.08 | 1.82 | 0 |
| Sony α7 II · D65 | RT | 2.37 | 4.24 | 5.62 | Light skin | 1.93 | 1.88 | 3.90 | 1.56 | 0 |
| Canon 5D | Base | 2.46 | 4.43 | 5.74 | Red | 1.47 | 1.91 | 3.68 | 1.70 | 0 |
| Pentax K-3 II | Adobe | 1.39 | 2.93 | 3.29 | White | 2.67 | 1.60 | 3.85 | 1.61 | 0 |
| Olympus E-M1 II | RT | 4.04 | 7.92 | 9.15 | Moderate red | 3.08 | 4.57 | 10.35 | 2.12 | 0 |
| Nikon Coolpix A | Base | 2.74 | 5.97 | 6.68 | Blue sky | 2.36 | 2.93 | 6.36 | 0.28 | 0 |

These gaps include demosaicing, slightly different active areas, white sampling, profiles and any private decoder processing. The comparison cannot isolate demosaicing accuracy. No selected patch mean exceeded 1 in either pipeline here. These evenly exposed charts provide little evidence about highlight reconstruction.

## Separate controls

- A named light is a starting point. With the RT map, forcing 2,856 K / tint 0 on Sony A gave 8.45 versus 2.31 with sampled gray. Forcing 6,504 K / +16 on Sony D65 gave 7.45 versus 2.37. Apple also estimated a lower 5,045 K there. The two daylight presets in the check use Svelo tint +16, an explicit test setting.
- The matched flat fields matter. Omitting the test rig's illumination correction raised the Canon RT medians to 3.85 and 4.29 respectively. The fixed 5,503 K / +16 D55 test with the field gave 3.71.
- Creative stages apply independently to the calibrated image, keeping exposure and white balance fixed. On Sony D65 the Camera Standard look moved the output by a median 6.30 ΔE00, the tone curve by 18.10 and the −0.35 EV offset by 5.39. These are output shifts. The corresponding chart errors were 3.56, 19.93 and 7.64. A creative rendering can intentionally depart from the scene. See [profile rendering](../profile-look.md) for the rendering order.

## Inputs and limits

- **Measured chart.** The [Lumariver tutorial](https://www.lumariver.com/lrpd-manual/) supplies two 5D II DNGs, two matching flat fields and that chart's spectral reference. The author used halogen for A and voltage-adjusted Solux for D55. The check assumes standard illuminant spectra. The actual lamp spectra and uncertainty are unavailable. The tutorial files stay local and are outside the CC0 subset.
- **Six CC0 originals.** [raw.pixls.us](https://raw.pixls.us/#repo) entries 968 and 967 show a Sony under nominal A and D65. Use [BabelColor's 30-chart average](https://babelcolor.com/colorchecker-2.htm) for their pre-2014 card. Entries 1346, 1376, 1993 and 2238 show Canon 5D, Pentax, Olympus and Nikon under unmeasured lighting. Use [catalog D50 values](https://colour.readthedocs.io/en/latest/generated/colour.CCS_COLOURCHECKERS.html), choosing the [pre- or post-November 2014 set](https://babelcolor.com/colorchecker.htm) from the apparent MMYY suffix printed on the card. These four scores include unknown lighting, chart aging and possible edition errors. All shots are ISO 100 except the original 5D and Olympus at ISO 400.
- **Profiles.** RT identifies [RawTherapee 5.12](https://rawtherapee.com/downloads/5.12/) DCP files applied in Svelo. Adobe identifies Adobe Standard. Camera identifies Camera Standard, or Camera Natural on Pentax and Olympus. The latter two families are optional local files. Embedded uses the primary DNG profile and Base uses the camera transform supplied by LibRaw. All mapped profiles here have two 90 × 30 × 1 tables at A/D65 except RT Canon at A/D50. [Published discussions of chart-based profiling](https://discuss.pixls.us/t/dedicated-dcp-vs-studio-scene-dcp/7883) leave potential overlap with profile training shots. The checks support regression testing of Svelo, without establishing a general ranking of profiles.
- [Input manifest](inputs.json) records direct public links, SHA-256 digests, preview dimensions and corner patch centers. No photographs, commercial DCPs, reference spectra or camera pixel arrays are bundled here.

## Measurement method

1. Interpolate centers bilinearly from patches 1, 6, 19 and 24 in normalized top-left coordinates. Average each native 41 × 41 square. Count a Svelo sample if any demosaiced channel reaches 99.9% of its own clip level. Exclude a patch from both scores at 1% clipped samples. Reject any clipping on the anchor or flat fields. Verify neutral lightness decreases from white to black.
2. For matched fields only, multiply each patch by the ratio of field green at neutral 5 to field green at that patch. This is test-rig compensation. The [Svelo check](../../tests/camera-check.mjs) reverses recorded gains on neutral 5, solves white balance, and rounds to one kelvin and 0.1 tint. Match the matrix output Y of that gray to the target before applying the map. Omit this anchor, patch 22, from every statistic. The other 23 patches do not participate in the solve.
3. Use the shipped RAW decoder and Blood scene and profile samplers on the means before the display shoulder, user curves, detail and local effects. Convert linear P3 to XYZ, Bradford-adapt to D50, and convert to Lab. Use [CIEDE2000](https://colour.readthedocs.io/en/latest/generated/colour.difference.delta_E_CIE2000.html) with unit weights. The [Python reference](../../tests/camera-check.py) integrates reflectance × illuminant × CIE 1931 2° observer at 1 nm from 380 through 730 nm with trapezoidal endpoint weights. Normalize perfect white to Y = 1 and adapt to D50. The measured 106-band file reproduces its own D50 Lab values within 0.03 ΔE00.
4. In the report, `errors` stores 24 values in chart order and `excluded` uses one-based indices. `clip` stores per-patch camera clipping fractions. `above` counts scored patch means with a linear P3 channel over 1. `core` is the pairwise gap and `shift` is the median change from the preceding calibration, matrix for a map and calibrated output for a creative stage.

## Reproduce

Use Node and curl plus an isolated Python environment for the spectral reference. The recorded run used Node 26, Python 3.12, Colour 0.4.7, NumPy 2.5.5, SciPy 1.18.1, macOS 27.3.1 and Apple Swift 6.4.4. Apple decoder versions 8.dng, 8 and 7 appear in the report. The optional native check needs an Apple SDK with the recovery switch.

```sh
scratch="$(mktemp -d)"
python3.12 -m venv "$scratch/venv"
py="$scratch/venv/bin/python"
"$py" -m pip install colour-science==0.4.7 numpy==2.5.5 scipy==1.18.1

# Six CC0 photographs, public DCP files and the built-in camera transforms.
"$py" tests/camera-check.py "$scratch" --cc0-only --fetch --check --out "$scratch/cc0.json"

# Add tutorial targets, their flat fields and measured reflectances.
"$py" tests/camera-check.py "$scratch" --fetch --check --out "$scratch/public.json"

# Optional local profiles and independent Apple development.
"$py" tests/camera-check.py "$scratch" --apple --check \
  --profiles "/Library/Application Support/Adobe/CameraRaw/CameraProfiles" \
  --out "$scratch/full.json"
```

Only `--fetch` retrieves missing public fixtures. Every original and external DCP must match its digest. Omit `--profiles` if installed versions differ. `--check` validates Svelo dimensions, clipping, stage presence and patch errors within 0.001 ΔE00 of the saved run. Apple results are recorded separately because they depend on the system decoder. To repeat the sensitivity checks, replace `--check` with `--radius 10` or `--radius 30`. Use a separate output path for each. A `.js` output produces the ES module used by the viewer.
