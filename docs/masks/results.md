# How often does a sky replacement change the foreground?

The scene model reduced visible spill on snow. The most difficult group was open sky with small subjects. Check aircraft, birds and kites before accepting a replacement. For these photographs a small number of wrong pixels can cover a large fraction of the subject.

The [reproducible local benchmark](README.md) uses disjoint COCO validation images, with 260 sky photos and 60 negative controls for evaluation. The same number of different frames was available during development. Scores below use the evaluation set. Measurements are from an M4 Pro with Chrome 159 and WebKit 26. Median time for a sky selection, including worker startup and refinement, was 746–789 ms in Chrome and 856–900 ms in WebKit on positive groups. Machine load varied. The studio does not run these models when opening a photo.

| Evaluation set | Renderer | Accepted | Mean sky IoU | Boundary accuracy | Foreground changed | Sky changed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| General | Chrome · earlier sky model | 93/100 | 81.12% | 70.88% | 4.75% | 95.77% |
| General | Chrome · combined | 96/100 | 85.15% | 68.91% | 3.23% | 96.23% |
| General | Chrome · refined | 96/100 | 85.44% | 70.82% | 2.79% | 96.01% |
| General | WebKit · refined | 96/100 | 85.63% | 71.33% | 2.92% | 95.97% |
| General | Chrome · protected | 96/100 | 85.42% | 70.84% | 2.78% | 96.00% |
| General | WebKit · protected | 96/100 | 85.62% | 71.35% | 2.91% | 95.97% |
| Horizons | Chrome · earlier sky model | 149/160 | 82.89% | 69.03% | 7.61% | 95.87% |
| Horizons | Chrome · combined | 157/160 | 89.36% | 68.05% | 4.15% | 96.70% |
| Horizons | Chrome · refined | 157/160 | 89.54% | 69.61% | 3.63% | 96.40% |
| Horizons | WebKit · refined | 159/160 | 89.78% | 69.80% | 3.48% | 95.99% |
| Horizons | Chrome · protected | 157/160 | 89.54% | 69.64% | 3.60% | 96.38% |
| Horizons | WebKit · protected | 159/160 | 89.80% | 69.82% | 3.45% | 95.98% |

**Protected** is the current studio. The earlier model uses SkySeg alone. The combined model adds scene context. The refined pass keeps small holes where SkySeg sees a foreground object and interpolates the local Blood RGB fits at each output pixel. The protected pass preserves dark silhouettes against a brighter sky. See [birds and pine branches in RAW photos](sky-raw-samples.md) and the [edge tests](../../tests/sky-edge.test.js) for a one-pixel wire, night lights and a dark storm cloud.

The protected pass kept the same accepted and rejected photographs across all 320 inputs in each browser. Overall overlap changed little. On individual photos, the largest changes ranged from −1.67 to +3.75 percentage points in Chrome and −1.69 to +5.51 in WebKit. Both extremes occurred on water scenes.

**IoU** is the overlap of the selection and human annotation divided by their union, averaged over photographs. A rejected photo scores zero. **Boundary accuracy** uses pixels within two horizontal or vertical pixels of a transition. These averages expose a trade-off. More usable area can coexist with less accurate fine detail.

**Changed** means that any RGB channel moved by more than eight levels on an 8-bit scale. The test alternates two real replacement skies in a single browser with identical rendering for both images. No foreground matching or manual refinements were applied. It pools annotated pixels from accepted positive photos. This measures visible impact, which depends on the replacement's color and brightness.

| Horizons group | Photos | Foreground changed before · Chrome | Protected · Chrome | Protected · WebKit |
| --- | ---: | ---: | ---: | ---: |
| Snow | 30 | 27.33% | 3.69% | 3.77% |
| Water | 45 | 3.53% | 3.71% | 3.25% |
| Mountain or rock | 25 | 2.21% | 1.94% | 2.22% |
| Trees | 20 | 1.86% | 1.88% | 1.97% |
| Buildings | 20 | 2.33% | 2.54% | 2.18% |
| Open sky | 20 | 13.65% | 17.62% | 17.24% |

The sets of accepted photos differ. For example, on snow Chrome accepted 29 of 30 instead of 26. The fraction of labeled sky that visibly changed fell from 95.39% to 91.69% for this group. On open skies the newest pass recovered some detail lost by the combined model, but spill remains higher than with the earlier sky-only model. Pale aircraft, white snow and orange reflections can still be mistaken for sky. In a development photo with a warm reflection, the opposite happened. A large bright area of sky was missed, lowering overlap from 95% to 75%.

In the 40 general controls that lack a sky annotation, the current studio accepted two photos in Chrome and one in WebKit. None covered more than 1% of annotated pixels. On the separate 20 winter and sea controls, four in Chrome and three in WebKit crossed that threshold. The earlier model crossed it on two general controls and nine winter and sea controls in Chrome.

Before adding silhouette protection, a separate check on [60 sky photographs from USP](https://vision.ime.usp.br/~pmiranda/downloads/sky/SkyDataset.html) in Chrome yielded 98.16% mean overlap, 84.43% boundary accuracy and 1.52% foreground change. This collection was used during model development and mostly depicts planes. It is a regression check.

## Other scenery

The two landscape shortcuts are intended as starting selections. They do not identify individual species or distinguish drinking water from a reflection. The first column of results uses 50 positive photos per class. Both use the same 30 additional photos without these labels.

| Region | Mean IoU · Chrome / WebKit | Boundary · Chrome / WebKit | Coverage above 1% on controls · Chrome / WebKit |
| --- | ---: | ---: | ---: |
| Water | 71.33% / 70.30% | 54.22% / 54.07% | 2 / 3 |
| Vegetation | 60.74% / 60.59% | 54.50% / 54.22% | 9 / 9 |

Grass playing fields and plant parts in food can count as other categories in COCO. We also saw real errors, including a green tennis court identified as vegetation. Review the overlay and narrow the region with the brush or a color range.
