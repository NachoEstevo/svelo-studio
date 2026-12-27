# RAW highlight recovery under clipping

Renderer 13 lowered mean absolute channel error in **32 of 33 native crops** compared with the previous renderer at full strength. The remaining scene was a broad clipped cloud with no usable donors. The [interactive report](http://127.0.0.1:4173/tests/recovery-check.html) separates physical exposures from controlled simulations. Start the local server with `npm start`. The page can display the [saved measurements](measurements.js) without downloading photographs.

The key change is at the clipping boundary. A weak surviving signal and a shallow transition into saturation used to create a bright outline on red-lit hair and blue lights. The [shader](../../render/reconstruct.js) now reuses the eight nearest samples to reduce confidence there. Predictions a little below saturation count toward disagreement, and reliable donors closer to the clipping threshold can contribute. The sensor limits, sampling radius, texture read count and correction ceiling stay the same. Earlier project histories retain the old calculation through `recoveryLegacy`.

## How much changed

Error uses the channel's own saturation level as one unit. Each sample is a clipped channel. Two lost channels count twice. The gain columns compare full strength to reconstruction off. Each group weights samples equally. The same files and crop locations were used for both versions.

| Group | Scored samples | Error off | v12 error | v13 error | v12 gain | v13 gain | Excess peaks v12 → v13 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Five adjacent physical pairs | 1,422,284 | 0.63059 | 0.61580 | 0.61140 | 2.34% | 3.04% | 1,013 → 993 |
| 20 controlled simulations | 2,203,427 | 0.41993 | 0.34595 | 0.33042 | 17.62% | 21.31% | 11,378 → 5,103 |
| Eight additional photographs | 710,680 | 0.33189 | 0.28767 | 0.27464 | 13.32% | 17.25% | 2,951 → 1,779 |

**One surviving channel is a difficult case.** On the physical bracket, one lost channel improved 20.61% over off. Two lost channels improved just 2.08%. The latter account for 1,235,230 of the scored samples, including an entire cloud-edge crop where the estimator correctly refused to extrapolate. Across all 33 crops, 755,578 fully clipped pixels stayed unchanged.

**Stress the boundary separately.** The boundary subset requires a direct neighbor below 99.5% in the channel being evaluated. Under simulated clipping, the following crops illustrate the trade-off between recovering a small highlight and introducing a fringe.

| Crop | Added EV | Boundary error off | v12 | v13 | Boundary peaks v12 → v13 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blonde hair · Nikon D810 | +4 | 0.12922 | 0.07825 | 0.08022 | 1,284 → 440 |
| Hair under red stage light · Fujifilm X-H1 | +5 | 0.05130 | 0.06288 | 0.03857 | 1,074 → 239 |
| Blue bridge LEDs · Fujifilm X-M1 | +2 | 0.09503 | 0.07902 | 0.06569 | 1,353 → 337 |
| Blue computer fans · Panasonic G8 | +2 | 0.02282 | 0.04413 | 0.01611 | 587 → 12 |

**What still fails.** The moving cloud boundary scored 0.02337 against 0.02325 with recovery off. Average boundary error increased from 0.08822 to 0.08927 on the real bracket and from 0.07106 to 0.07229 on the eight additional pictures, despite fewer peaks. The new rendering worsened 155,683 individual samples by more than 0.001 compared with off. One water glint worsened by 0.89. None of these checks establishes a perceptual threshold. Keep [reconstruction](../reconstruction.md) optional and inspect bright edges at native size.

**Sensitivity.** Repeating the 20 simulations at −0.5 and +0.5 EV relative to the test settings gave gains of 30.93% and 13.73% respectively, versus 26.20% and 10.96% with the earlier renderer. On the musician at the lower setting v13 increased mean error from 0.10977 to 0.11397. The eight additional files were first evaluated after selecting the candidate settings. They include different subjects, camera types, ISO settings and a separate set of charts.

## Sources and licenses

The [manifest](inputs.js) contains URLs, SHA-256 digests, native top-left crop coordinates, shifts and gains. Original files and decoded pixels remain on the tester's machine. The repository stores numerical comparisons only.

- **Bracket.** Ivo Ihrke, [Test data for RAW high dynamic range merging](https://doi.org/10.5281/zenodo.8169091), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [capture notes](https://www.cse.eti.uni-siegen.de/research-data-sets/raw-hdr-data/) describe a tripod-mounted Canon EOS 5D Mark II. Files IMG_7220 through IMG_7225 were exposed for 1, 1/5, 1/20, 1/80, 1/320 and 1/1250 seconds.
- **Portraits.** Alessandro Amato del Monte, [singers](https://discuss.pixls.us/t/singers-indoor-high-iso-how-to-remove-nasty-blue/20060), Michał (Leniwiec), [stage lighting](https://discuss.pixls.us/t/stage-lighting-at-local-concert/39828), and Tyler Smith, [Nizwa musicians](https://discuss.pixls.us/t/nizwa-musicians-noise-reduction/54192). All three contributors specify [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Colored light.** ggc, [Ponticino Bridge](https://discuss.pixls.us/t/ponticino-bridge-in-pavia-italy/27819), DanielLikesDT, [Funky lights and silky smoke](https://discuss.pixls.us/t/funky-lights-and-silky-smoke/48424), and ilia3101, [dog and computer](https://discuss.pixls.us/t/cute-dog-photo-with-cool-pc-in-the-background/26951), all CC BY-SA 4.0.
- **Outdoor Fujifilm files.** Bastian Bechtold released [three landscapes](https://discuss.pixls.us/t/blown-out-xtrans-raw-files-wanted/32550/4) and [a night scene](https://discuss.pixls.us/t/blown-out-xtrans-raw-files-wanted/32550/5) under CC BY-SA. These are the four DSCF files numbered 0034, 0610, 3861 and 6535.
- **Seven CC0 files.** [raw.pixls.us](https://raw.pixls.us/#repo) numbers 898, 1192, 2415 and 4144 supply specular metal, stained glass, trees and a leaf. Numbers 968, 1993 and 2238 also appear in the [camera chart checks](../camera-check/README.md).
- **Five additional RAWs.** Benoit Brummer, [Raw Natural Image Noise Dataset](https://doi.org/10.14428/DVN/DEQCIM), CC BY-SA 4.0. File IDs 28454, 29069, 30240, 29512 and 30428 cover a keyboard, open case, color target, books and clay figure. The fetcher follows the [author's public Dataverse instructions](https://github.com/trougnouf/rawnind_jddc/blob/main/src/rawnind/README.md).

## Reproduce locally

From the repository root, use Node, curl and unzip. The full set occupies about 736 MB plus a 150 MB temporary ZIP. Run any one of the following commands after choosing a scratch directory. Existing inputs must match the recorded digest.

```sh
scratch="$(mktemp -d)"
node tests/recovery-check.mjs "$scratch" cc0
node tests/recovery-check.mjs "$scratch" brackets
node tests/recovery-check.mjs "$scratch" main
node tests/recovery-check.mjs "$scratch" all
```

The subsets contain seven CC0 inputs, the six-file bracket, 20 primary photographs or all 28 respectively. Choose the corresponding files in the [report](http://127.0.0.1:4173/tests/recovery-check.html). A physical pair requires both files. The optional simulation selector applies an EV change only to new simulations. Save JSON to retain per-crop counts, half-strength error and the location of the largest increase in absolute error. Locations use zero-based crop coordinates followed by channel index R = 0, G = 1 or B = 2.

## Measurement details

1. The [worker](../../tests/recovery-check-worker.js) verifies the digest again and runs Svelo's full scene decoder with parallel acceleration disabled for repeatability. Extract 768 × 640 regions without resizing. Omit the 25-pixel border so every scored sample has the complete donor footprint. Use the full source dimensions to select the radius.
2. For physical pairs, remove the different recorded white-balance gains by dividing each exposure by its own channel limits. Estimate the scalar exposure ratio by the median across channels on a four-pixel grid. Use bright-frame levels between 0.09 and 0.80 and shorter-frame levels between 0.01 and 0.92. The resulting factors are 5.55026, 4.10195, 4.09136, 4.16709 and 3.93467. A straight EXIF ratio would miss the first by 11%.
3. Align each reference crop by integer translation on surviving channels. Search ±100 pixels at stride five, then ±3 at unit stride. Minimize absolute residuals capped at 0.1, sampling every tenth pixel inside a 120-pixel border. The last pair needs a cloud shift of (−51, −42). Require agreement on each usable guide within 0.05 plus 6% of its measured level. This rejects some movement and noise. Foliage, cloud motion, shutter variation and different demosaicing errors still limit the comparison.
4. For controlled loss, multiply the original camera signal by 2 raised to the test EV, retain that unclamped reference, then clamp the working copy at each channel limit. Both branches share the original noise, texture and registration. This isolates reconstruction after demosaicing. It cannot model changing photon noise or sensor clipping before interpolation. The additional eight use centered crops and an exposure placing approximately the 84th percentile of peak channel near saturation, rounded to a half stop and bounded at +6 EV.
5. Require an original reference below 94% in all channels, one or two measured channels above 99.7%, and at least one guide between 3% and 94%. Include hard cases even beyond the one-stop repair limit. The [GPU probe](../../tests/recovery-check.js) uses the production upload and reconstruction shader, reads the added camera signal into a 16-bit integer target and compares against the normalized reference. No display mapping, profile or local effect enters the score.
6. Count a bright peak only when recovered signal exceeds the maximum in the reference 3 × 3 area by over 0.05 **and** absolute error worsens by over 0.05 versus off. Counts represent candidate artifacts in individual channels. They cannot establish the number or visibility of halos in a finished photograph.

The saved native-crop measurements agreed in Chrome and WebKit on an Apple M4 Pro. The pre-change implementation and the compatibility flag also agreed across the 25 primary crops. For a GPU timing check, seven representative 768 × 640 windows alternated old and new draws after 12 warm-up blocks. Each of 60 timed blocks used four draws with a synchronous one-pixel readback per draw, reusing uploaded textures. The median of per-window medians was 0.90 → 0.95 ms in Chrome and 1.00 → 1.00 ms in WebKit. This isolates the shader and readback. Decoding, transfer, the rest of the grade and display presentation are excluded.
