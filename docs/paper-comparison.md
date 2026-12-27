# Comparing print profiles on synthetic colors

A blue patch with sRGB values **30, 90, 230** returned **44, 84, 204** through Bay Photo Lustre and **78, 117, 208** through Bay Photo Deep Matte. Both used the same settings. If a photograph relies on separation between saturated blues, check those colors against the exact finish before ordering. [Preparing a print in Svelo](lab-workflows.md) covers the handoff and physical test print.

The table reports direct ICC simulations from Pillow and Little CMS. Svelo’s [soft proof](proof.md) runs Little CMS locally and samples a lookup table for interactive previews. No photographs or physical prints were measured. To try this comparison on your own photo, open **Soft proofing** from the filename menu. Compare Lustre and Deep Matte using **Perceptual**, with **Black point compensation** on and **Simulate paper white** off. Turn **Gamut warning** off to judge the color itself.

## 8-bit sRGB reference

Each patch gets one score, the largest absolute change among its three 8-bit sRGB channels. The median and 95th percentile use nearest ranks across a regular 17 × 17 × 17 grid of 4,913 colors. The last three columns show proof RGB values for individual source colors, scored separately from the grid.

| Lab and ICC download | Median | P95 | Gray 128,128,128 | Blue 30,90,230 | Red 220,70,40 |
| --- | ---: | ---: | --- | --- | --- |
| [Bay Photo Lustre](https://dl.bayphoto.com/profiles/BayPhoto_Photographic_Lustre.icc) | 8 | 70 | 131,131,131 | 44,84,204 | 207,64,38 |
| [Bay Photo Glossy](https://dl.bayphoto.com/profiles/BayPhoto_Photographic_Glossy.icc) | 11 | 80 | 134,133,133 | 43,87,201 | 206,69,43 |
| [Bay Photo Deep Matte](https://dl.bayphoto.com/profiles/BayPhoto_Photographic_DeepMatte.icc) | 38 | 76 | 144,144,144 | 78,117,208 | 217,92,79 |
| [Bay Photo Hahnemühle Photo Rag 308](https://dl.bayphoto.com/profiles/BayPhoto_FineArt_HahnemuhlePhotoRag308.icc) | 29 | 81 | 135,135,135 | 72,103,203 | 221,85,65 |
| [WhiteWall Hahnemühle Photo Rag 308](https://static.whitewall.com/ICC/WhiteWall_ICC_Inkjet_Hahnemuehle_Photo_Rag.icc) | 21 | 74 | 132,132,132 | 48,100,201 | 221,80,55 |

[Bay Photo recommends perceptual rendering](https://support.bayphoto.com/hc/en-us/articles/40340776767763-Bay-Photo-Lab-s-ICC-Profiles-and-Soft-Proofing) and [WhiteWall recommends relative colorimetric](https://service.whitewall.com/hc/en-us/articles/4411253031441-How-does-soft-proofing-work). Black point compensation was on throughout. Paper tint and ink simulation were off. For a control, switching only Bay Photo Rag to relative colorimetric returned **69, 104, 205** for blue, a small change compared with the gap between the labs. The paper name alone cannot identify the right profile. Select the lab and product from the [WhiteWall catalog](https://service.whitewall.com/hc/en-us/articles/213813645-Does-WhiteWall-offer-ICC-color-profiles) or Bay Photo list above. Keep the proof profile out of the delivered file.

These channel changes include mapping, rounding and clipping in the return to sRGB. They cannot quantify perceptual error, the fraction of colors outside the printer gamut or print quality. The grid gives saturated extremes more weight than many photographs. The test excludes monitor calibration, texture, viewing light and lab adjustments.

## Reproduce offline

Save the five ICC files linked in the table in a separate local directory with their original names. The [script](../tests/paper-comparison.py) checks SHA-256 hashes against the measured revisions. It reads only those files and generates the patches in memory. With Pillow 13.0.0 cached in uv, run from the project root.

```sh
uv run --offline --with pillow==13.0.0 python tests/paper-comparison.py /path/to/profiles
```

The reference run used Pillow 13.0.0 and LittleCMS 2.19. Grid levels are rounded multiples of 255/16 from 0 to 255. [Pillow ImageCms](https://pillow.readthedocs.io/en/stable/reference/ImageCms.html) uses the same built-in sRGB profile as source and destination. In [LittleCMS’s proof transform](https://github.com/mm2/Little-CMS/blob/master/src/cmsxform.c), the lab intent goes in `renderingIntent` and the return to sRGB uses relative colorimetric `proofRenderingIntent`. Other color engines or profile revisions may yield different numbers.

## Check the editor against the reference

Run the [Svelo comparison](../tests/proof-labs.mjs) with the same files after verifying their hashes above.

```sh
node tests/proof-labs.mjs /path/to/profiles
```

The editor’s 8-bit WebAssembly compatibility path reproduced the three reference patches in all six combinations of profile and intent, including the Bay Photo Rag control. A second check compared that transform with the corresponding entries in a 65³ byte table. All 4,913 grid nodes matched for each combination.

## 16-bit Display P3 reference

The interactive proof uses 16-bit input and output samples. These direct results use the same [Display P3 ICC](../lib/output-profile.js) as exported files, with black point compensation enabled and simulated paper white off. The green and red patches extend beyond sRGB. Values are encoded RGB in Display P3, from 0 to 65,535 per channel.

| Lab and finish | Intent | Green 22886,59396,22882 | Red 65535,1402,593 |
| --- | --- | --- | --- |
| Bay Photo Lustre | Perceptual | 34911,50914,29974 | 49140,17664,11924 |
| Bay Photo Glossy | Perceptual | 37187,51709,32159 | 48604,18811,13834 |
| Bay Photo Deep Matte | Perceptual | 24105,44483,23233 | 50149,21072,18293 |
| Bay Photo Photo Rag 308 | Perceptual | 32553,52378,24022 | 58938,22387,17239 |
| Bay Photo Photo Rag 308 | Relative | 31845,52218,24925 | 58244,21510,17625 |
| WhiteWall Photo Rag 308 | Relative | 33106,51773,23787 | 58870,22469,15098 |

For a native cross-check, set `LCMS_PATH` to the [pinned Little CMS source](https://github.com/mm2/Little-CMS/tree/21c582a594fe5279f90c0b93437c398f93bf62b0). Build the [standalone reference](../tests/proof-reference.c) and pass its executable to the script.

```sh
clang -O2 -I"$LCMS_PATH/include" tests/proof-reference.c "$LCMS_PATH"/src/*.c -lm -o /tmp/svelo-proof-reference
node tests/proof-labs.mjs /path/to/profiles /tmp/svelo-proof-reference
```

Each of the six profile and intent combinations was tested with sRGB and Display P3, each with paper white both on and off. All 354,024 output channels matched between native and WebAssembly builds over 24 runs of 4,917 colors. Each run covered the 17³ grid and four additional colors. This checks the integration against the same color engine. Physical print accuracy requires measured prints.

## Measure the WebGL preview

Serve the app, open [the proof test](../tests/proof.html), expand the optional comparison and select the five local ICC files. For each of the two inputs, the [GPU test](../tests/proof-gpu.js) uses both intents for all five profiles. The reference is the direct 16-bit transform rounded to screen codes. Each patch is scored by the largest absolute error among the three 8-bit channels in a WebGL readback. Browser and operating system display management happen after this readback.

In Chrome 159 and WebKit 26 on the test machine, all 4,913 exact knots per case matched with normalized 16-bit textures. For 4,913 other reproducible colors per case, the worst 99th percentile was one code and the largest individual error was two. With `EXT_texture_norm16` and `OES_texture_float_linear` withheld to exercise half-float fallback, the largest error at a knot was one code and the other results held. These are observations on the tested profiles and GPUs. The test skips P3 readback on browsers without a verified P3 canvas.
