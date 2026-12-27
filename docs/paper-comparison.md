# Comparing print profiles on synthetic colors

A blue patch with sRGB values **30, 90, 230** returned **44, 84, 204** through Bay Photo Lustre and **78, 117, 208** through Bay Photo Deep Matte. Both used the same settings. If a photograph relies on separation between saturated blues, check those colors against the exact finish before ordering. [Preparing a print in Svelo](lab-workflows.md) covers the handoff and physical test print.

The table reports direct ICC simulations from Pillow and Little CMS. Svelo’s [soft proof](proof.md) runs Little CMS locally and samples a lookup table for interactive previews. No photographs or physical prints were measured. To try this comparison on your own photo, open **Soft proofing** from the filename menu. Compare Lustre and Deep Matte using **Perceptual**, with **Black point compensation** on and **Simulate paper white** off. Turn **Gamut warning** off to judge the color itself.

## Results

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

The editor’s direct WebAssembly transform reproduced the three reference patches in all six combinations of profile and intent, including the Bay Photo Rag control. A second check compared that transform with the corresponding entries in Svelo’s 65³ preview table. All 4,913 grid nodes matched for each combination. Between nodes, WebGL interpolates the table, so a sampled preview pixel can differ from a direct transform.
