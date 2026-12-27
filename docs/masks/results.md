# How often does a sky replacement change the foreground?

The scene model reduced visible spill on snow. The most difficult group was open sky with small subjects. Check aircraft, birds and kites before accepting a replacement. For these photographs a small number of wrong pixels can cover a large fraction of the subject.

The [reproducible local benchmark](README.md) uses disjoint COCO validation images, with 260 sky photos and 60 negative controls for evaluation. The same number of different frames was available during development. Scores below use the evaluation set. Measurements are from an M4 Pro with Chrome 159 and WebKit 26. Median time for a sky selection, including worker startup and refinement, was 753–756 ms in Chrome and 878–881 ms in WebKit on positive groups. Machine load varied. The studio does not run these models when opening a photo.

| Evaluation set | Renderer | Accepted | Mean sky IoU | Boundary accuracy | Foreground changed | Sky changed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| General | Chrome · earlier sky model | 93/100 | 81.12% | 70.88% | 4.75% | 95.77% |
| General | Chrome · combined | 96/100 | 85.15% | 68.91% | 3.23% | 96.23% |
| General | WebKit · combined | 96/100 | 85.27% | 69.36% | 3.31% | 96.23% |
| Horizons | Chrome · earlier sky model | 149/160 | 82.89% | 69.03% | 7.61% | 95.87% |
| Horizons | Chrome · combined | 157/160 | 89.36% | 68.05% | 4.15% | 96.70% |
| Horizons | WebKit · combined | 159/160 | 89.79% | 68.21% | 3.99% | 96.49% |

**IoU** is the overlap of the selection and human annotation divided by their union, averaged over photographs. A rejected photo scores zero. **Boundary accuracy** uses pixels within two horizontal or vertical pixels of a transition. These averages expose a trade-off. More usable area can coexist with less accurate fine detail.

**Changed** means that any RGB channel moved by more than eight levels on an 8-bit scale. The test alternates two real replacement skies in a single browser with identical rendering for both images. No foreground matching or manual refinements were applied. It pools annotated pixels from accepted positive photos. This measures visible impact, which depends on the replacement's color and brightness.

| Horizons group | Photos | Foreground changed before · Chrome | Combined · Chrome | Combined · WebKit |
| --- | ---: | ---: | ---: | ---: |
| Snow | 30 | 27.33% | 4.04% | 4.11% |
| Water | 45 | 3.53% | 4.08% | 3.63% |
| Mountain or rock | 25 | 2.21% | 3.08% | 3.22% |
| Trees | 20 | 1.86% | 2.04% | 2.16% |
| Buildings | 20 | 2.33% | 2.86% | 2.51% |
| Open sky | 20 | 13.65% | 19.89% | 19.70% |

The sets of accepted photos differ. For example, on snow Chrome accepted 29 of 30 instead of 26. The fraction of labeled sky that visibly changed fell from 95.39% to 91.90% for this group. On controls without a sky annotation, both browsers returned one selection out of 40 general scenes and three out of 20 winter and sea scenes. Zero and three respectively covered more than 1% of labeled pixels. The earlier model in Chrome crossed that threshold on two and nine.

A separate check on [60 sky photographs from USP](https://vision.ime.usp.br/~pmiranda/downloads/sky/SkyDataset.html) in Chrome yielded 97.81% mean overlap, 81.98% boundary accuracy and 2.39% foreground change. This collection was used during model development and mostly depicts planes. It is a regression check.

## Other scenery

The two landscape shortcuts are intended as starting selections. They do not identify individual species or distinguish drinking water from a reflection. The first column of results uses 50 positive photos per class. Both use the same 30 additional photos without these labels.

| Region | Mean IoU · Chrome / WebKit | Boundary · Chrome / WebKit | Coverage above 1% on controls · Chrome / WebKit |
| --- | ---: | ---: | ---: |
| Water | 71.33% / 70.30% | 54.22% / 54.07% | 2 / 3 |
| Vegetation | 60.74% / 60.59% | 54.50% / 54.22% | 9 / 9 |

Grass playing fields and plant parts in food can count as other categories in COCO. We also saw real errors, including a green tennis court identified as vegetation. Review the overlay and narrow the region with the brush or a color range.
