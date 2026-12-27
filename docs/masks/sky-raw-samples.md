# RAW sky checks in snow and foliage

These 16 public camera files complement the [28 original RAW checks](sky-raw.md). The [local test page](http://127.0.0.1:4173/tests/sky-raw.html) recognizes all 44 files. The 16 additional photos cover 53 hand-picked regions. A successful spot check gives limited information about the rest of the frame.

## Protecting dark silhouettes

We found three small birds and a stand of pines partly covered by a replacement sky. They informed the change, so treat these as regression checks. For measurements on different photos, see the [320-image evaluation](results.md).

The [sky pass](../../lib/landscape.js) reads the photo at mask resolution, up to 1,536 pixels along the longest side. It estimates sky brightness from pairs of neighboring pixels. A bright pixel on its own carries no weight. The estimate decays with distance and extends across small gaps in tree crowns. Nearby deep shadows let the pass protect lighter needles. It skips this correction on dark skies. The pass can reduce the existing selection, never expand it. It runs when creating a new mask. Reopening a project keeps the stored mask.

The table compares **earlier → protected** with the RAW exposure guide on in both versions. Both browsers use the same areas and neutral reference pixels described below.

| Region | Sample pixels | Chrome selected | WebKit selected |
| --- | ---: | ---: | ---: |
| D750 pine canopy, dark branches | 266,426 | 49,245 → 1,756 | 18,293 → 1,586 |
| D850, dark pixels on three birds | 266 | 102 → 0 | 84 → 0 |
| All eight dark canopy samples, including the D750 | 471,974 | 49,389 → 1,897 | 18,440 → 1,732 |
| Clear sky | 2,197,235 | 2,197,235 → 2,197,235 | 2,185,849 → 2,185,849 |
| Bright gaps in foliage | 110,573 | 109,031 → 109,031 | 109,067 → 109,067 |
| Snow | 679,820 | 0 → 0 | 0 → 0 |

The pine canopy fell from 18.48% to 0.66% in Chrome and from 6.87% to 0.60% in WebKit. Some spill remains. Between the branches WebKit retained sky over 2.84% of the image. Applying the 3% detection threshold after removing branches would have rejected the whole selection.

## Filling small gaps by hand

The backlit tree in `P1000485.RW2` needs a different correction. Automatic selection misses small, bright gaps. Increasing the selection globally dragged more foreground into the sky on unrelated test photos. A local mask gives the photographer control over that trade-off.

1. Select **Sky**, press **Shift O** to choose **White on black**, then add a **Radial** mask over the upper right canopy. For this photo its center was 84% across and 8.5% down, with radii of 19% and 20% of the frame and **Feather** at 25.
2. Under **Limit by light & color**, set **Dark limit** to 84, **Bright limit** to 100 and **Softness** to 25. Leave hue unrestricted. Keep this layer's exposure and other adjustments at zero.
3. Return to **Sky** and choose **Combine masks → Add** with the radial mask. Inspect at 100% and adjust the dark limit if the leaves start to change.

On a 2,560-pixel RAW preview, the rendered overlay selected 866 → 2,073 of 2,160 bright samples in Chrome and 847 → 2,069 in WebKit. The selection also grew from 74 to 137 out of 28,840 green samples in Chrome and 83 to 148 in WebKit. Both retained just one of 6,336 dark branch pixels. This measures the combined preview at the mapped pixel centers. Resampling makes it slightly different from reading the original PNG mask. The green sample uses the same boxes as the bright gaps with G above 96% of R, G below 190 and G more than 25 above B. Bright leaves can qualify as gaps.

## Baseline

At [be13d55](https://github.com/NachoEstevo/svelo-studio/commit/be13d55e787f9b3566b47478b531b45cee223df5), the RAW exposure guide changed the sky mask on one of 16 photographs. The other 15 gave identical mask values within each browser, including one empty selection. Chrome 159 and WebKit 26.0 ran the same detector twice per photo.

## Sky through leaves

The Panasonic GX9 metered 9.41% of sampled pixels with at least one clipped channel in `P1005231.RW2`. Its guide added 0.62 EV for detection. The photo and its edits stayed untouched. Counts below show **neutral → guided** at a mask threshold of 128 out of 255.

| Area | Pixels | Chrome selected | WebKit selected |
| --- | ---: | ---: | ---: |
| Bright gaps in canopy | 42,630 | 42,570 → 42,593 | 42,559 → 42,562 |
| Dark leaves and branches in the same boxes | 130,015 | 0 → 2 | 0 → 0 |
| Dense foliage | 143,325 | 0 → 0 | 0 → 0 |
| Roof | 31,602 | 0 → 0 | 0 → 0 |

## Missed sky and foreground spill

The Nikon D750 pine canopy accounts for most of the apparent branch spill. In `D75_7908.NEF`, Chrome selected 49,245 of 266,426 dark pixels (18.48%) and WebKit selected 18,293 (6.87%). Three tiny birds in `_CTW7329.NEF` also lost detail. In the backlit tree in `P1000485.RW2`, the detector selected only 879 of 2,160 bright pixels in Chrome and 864 in WebKit. Bright leaves can enter that sample.

| Spot checks | Photos | Pixels | Chrome selected, neutral → guided | WebKit selected, neutral → guided |
| --- | ---: | ---: | ---: | ---: |
| Clear sky | 15 | 2,197,235 | 2,197,235 → 2,197,235 | 2,185,849 → 2,185,849 |
| Snow | 6 | 679,820 | 0 → 0 | 0 → 0 |
| Ridges | 7 | 437,997 | 0 → 0 | 0 → 0 |
| Water | 4 | 380,196 | 0 → 0 | 0 → 0 |
| Snowy pines | 2 | 187,138 | 12 → 12 | 1 → 1 |
| Dark canopy pixels | 8 | 471,974 | 49,387 → 49,389 | 18,440 → 18,440 |
| Dark pixels on birds | 1 | 266 | 102 → 102 | 84 → 84 |

The sole no-clear-sky control, the skier in `20210214_FUJ6103.raf`, returned no selection in either mode or browser (0/1 false positives). A single control gives little information about other scenes. The snow count includes this empty mask. A zero at the threshold still permits faint mask values.

## Repeat the checks

With the studio running, open [the RAW comparison](http://127.0.0.1:4173/tests/sky-raw.html) and choose the originals linked below. The page verifies their names and SHA-256 values against the [sample counts and rectangles](sky-raw-samples.js). It compares today's detector with and without the exposure guide. It uses each browser's neutral pixels for both columns, so color-filtered sample counts can vary slightly by browser. The baseline used a common reference for both browsers.

1. Finish the scene-linear decode, then use the upright proxy at up to 2,560 px with default geometry. Call `selectionSource` with `plain` and `sky` separately. Send each bitmap and its optional context to `autoMask` in sky mode. Count a rejected selection as an all-zero mask.
2. Choose rectangles on the neutral Chrome thumbnail before viewing either mask. For each mask pixel, map its center into the recorded thumbnail `grid` by multiplying each coordinate by the grid size and dividing by the corresponding mask size. Use the union of each area's `[left, top, right, bottom]` rectangles. Exclude the right and bottom edges.
3. Use the same neutral Chrome sRGB pixels at mask resolution to define both browsers' color samples. For `darkBranches`, all three channels must be below 100. For `darkBirds`, all must be below 60. For `brightGaps`, all must exceed 190. These color checks approximate foreground and sky. Other samples use position alone.
4. Count values of 128 or higher in each region. In the baseline data, `chrome` and `webkit` give neutral and guided counts in that order. The `changed` pair counts any change in 8-bit mask value for Chrome and WebKit respectively. The `frame` row spans the whole bitmap.

## Originals and credit

The photographers shared the original files on PIXLS.US. Fourteen posts specify [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Two posts omit the version. This repository stores the measurements and sample coordinates only.

| Original and source | Photographer or handle | License |
| --- | --- | --- |
| [D75_7908.NEF](https://discuss.pixls.us/t/winter-pine-trees-a-bit-of-snow-a-bit-of-sun-light/55263) | nonophuran | BY-SA 4.0 |
| [DSC07541.ARW](https://discuss.pixls.us/t/snow-and-sunset/55869) | Sean Liu | BY-SA 4.0 |
| [DSC_1267.NEF](https://discuss.pixls.us/t/challenging-light-southern-alps/38285) | Raymond (MonkeyKing) | BY-SA 4.0 |
| [IMGP2701.DNG](https://discuss.pixls.us/t/playraw-first-snow-in-canadian-rockies/3549) | Andrius | CC BY, version unspecified |
| [DSZ_7522.NEF](https://discuss.pixls.us/t/play-raw-winter-textures/24239) | Glenn Butcher | BY-SA 4.0 |
| [IMGP9542.DNG](https://discuss.pixls.us/t/winter-photo-editing/47259) | Michael Hartl | BY-SA 4.0 |
| [20230813_0082.CR2](https://discuss.pixls.us/t/was-it-worth-trying-to-fix-this-blown-out-sky/39028) | Tony Barrett | BY-SA 4.0 |
| [20210214_FUJ6103.raf](https://discuss.pixls.us/t/snow-and-color-calibration/23523) | Alessandro Amato del Monte (aadm) | BY-SA 4.0 |
| [20250612_0001.CR2](https://discuss.pixls.us/t/eiger-mountain-and-bus/50691) | Colin Mckinney | BY-SA 4.0 |
| [20210704_0047.CR2](https://discuss.pixls.us/t/walk-through-the-forest/34182) | dqpcoxeas | BY-SA 4.0 |
| [IMG_5339.CR2](https://discuss.pixls.us/t/making-snow-in-the-shadows-stand-out/29991) | goflydeep | BY-SA 4.0 |
| [_MG_1104.CR2](https://discuss.pixls.us/t/mountain-tschigat/26080) | Murmele | BY-SA 4.0 |
| [_CTW7329.NEF](https://discuss.pixls.us/t/the-local-corbett-this-morning/33936) | Colin Walls | BY-SA 4.0 |
| [P1000485.RW2](https://discuss.pixls.us/t/play-raw-antrona-lake/13054) | age | CC BY-SA, version unspecified |
| [P1005231.RW2](https://discuss.pixls.us/t/play-raw-mask-and-darken-sky/43881) | Tamas K. Papp | BY-SA 4.0 |
| [IMG_4726.CR3](https://discuss.pixls.us/t/over-exposure-can-it-be-fixed/27613/3) | David Holland | BY-SA 4.0 |
