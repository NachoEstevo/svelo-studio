# Select a subject, people or a landscape region

Start in **Masks**. Every automatic selection becomes a normal, editable brush mask.

- **Subject** selects a person, animal or object. Click a solid part away from outlines, such as the orange jacket in Torres del Paine. For a small subject or several objects close together, [drag a box](masks/objects.md) around just the one you want. Use **Invert** for everything outside it.
- **People → Pick one face** starts on a cheek or forehead. **All faces**, **All people**, **Hair**, **All skin**, **Body skin**, **Clothes** and **Accessories** work across the image. A face selection can include eyes, lips or a beard. For a skin adjustment, sample a color in **Point Color → Skin** and use **Limit to face**. Only pixels that pass both tests receive the adjustment.
- **Sky** estimates the sky across the frame. If the initial estimate covers less than 3% of the image, or less than 1.5% remains after protecting [dark foreground detail](masks/sky-raw-samples.md), the studio asks you to try skyline detection or paint. Skyline detection grows a region from the top edge using color, texture and continuity. It works best on a single open horizon. To [replace a sky](sky.md), keep the mask selected.
- **Sky → ▾** opens **Water** and **Vegetation**. Use these for a lake or a stand of trees. Check any reflections, sports fields, cut flowers and green objects before editing.

Press **O** to inspect the overlay at 100%. **Shift O** changes the preview style. Paint to add missing detail, erase spills or intersect with a smaller area. Refine with the hue and lightness range. Use **Cancel** or **Esc** while selecting. Check especially fine foliage, reflections and touching faces. Blank sky, very small faces, moving subjects and strong backlighting can all need a touch-up.

## Processing

[MagicTouch](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MagicTouch.pdf) uses a 512 × 512 image and a 3 × 3 click marker. [MediaPipe Selfie Multiclass](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter) estimates six classes at 256 × 256. Svelo normalizes the logits and combines probabilities before refining the edge. A click isolates the connected face region nearest that point with a narrow soft fringe. For a small, uncertain selection, the worker can [check the face again](face-check/README.md) at higher magnification. There is no face identity matching.

[SkySeg small](https://github.com/xiongzhu666/Sky-Segmentation-and-Post-processing/tree/1f7811b32b64ddc957269defff84bc87a3f0b74f) runs at 256 × 256. [DeepLab EdgeTPU S](https://www.kaggle.com/models/google/deeplab-edgetpu) adds scene context at 512 × 512. The studio limits the specialist’s estimate with a neighborhood of scene probabilities and recovers missed sky when the predictions disagree widely. The Blood engine fits a local color model to the matte to improve the transition along the skyline. The sky pass interpolates four local fits at each high-resolution pixel and limits spreading where contrast is weak. The other tools use a joint bilateral upsample. All selections respect transparency.

A short-lived worker loads the models for a selection from the local server. No photo or click is sent to a remote service. Each selection is saved as a grayscale PNG up to 1,536 pixels on the long edge. Reopening the photo does not require running the network again. See [model and runtime licenses](../assets/subject/NOTICE) and [reproduction instructions](masks/README.md).

## Validation

On an M4 Pro, macOS, 240 evaluation photos from [COCO panoptic 2017](https://cocodataset.org/#panoptic-2017) yielded 280 selections per browser. Scores are the mean of per-photo intersection over union against human annotations. Each click was placed at the deepest interior point of the largest labeled instance. This measures segmentation given a good click. It does not measure automatic object detection or the first click a photographer would make.

| Selection | Photos | Chrome 159 | WebKit 26 | Median time in Chrome / WebKit |
| --- | ---: | ---: | ---: | ---: |
| Sky | 100 | 85.42% | 85.62% | 746 / 856 ms |
| All people | 40 | 76.83% | 78.62% | 228 / 236 ms |
| One person, click | 40 | 82.06% | 82.10% | 163 / 172 ms |
| Animal, click | 20 | 87.52% | 87.63% | 163 / 170 ms |
| Vehicle, click | 20 | 68.67% | 68.74% | 169 / 171 ms |
| Other object, click | 20 | 68.01% | 68.03% | 165 / 171 ms |

No sky mask covered more than 1% of labeled pixels in the 40 general controls. In a separate set of 20 snow and water controls, four crossed that threshold in Chrome and three in WebKit. See [foreground changes, false detections and additional landscape tests](masks/results.md) before making large replacements. Timings are local observations with cached assets. They include worker startup, inference, refinement and PNG encoding. The subject and portrait tests also time mask decoding and readback.

On [six high-ISO RAW portraits](portrait-raw.md), a cheek click gave 98–100% coverage at the cheek probes. On the stage scene it reduced coverage of the other musician's probe from 72% to zero. One beard probe still measured 78%. These are small spot checks, separate from the segmentation scores above.

Run `node --test tests/subject.test.js`, then open the [local browser fixture](http://127.0.0.1:4173/tests/subject.html) to inspect two landscapes, a hiker, a face, hair and a full portrait.
